import { estimateColumnSelectivity } from './column-selectivity.service.js';

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function quoteIdentifier(value) {
  return `\`${String(value).replaceAll('`', '``')}\``;
}

function getSchemaObject(schemaMetadata, tableAnalysis) {
  return (
    schemaMetadata.find(
      (item) =>
        item.object_type === 'table' &&
        item.object_name.toLowerCase() ===
          tableAnalysis.tableName.toLowerCase() &&
        (!tableAnalysis.schemaName ||
          item.schema_name.toLowerCase() ===
            tableAnalysis.schemaName.toLowerCase())
    ) ?? null
  );
}

function getColumnMetadata(table, columnName) {
  return (
    (table.metadata?.columns ?? []).find(
      (column) => column.columnName.toLowerCase() === columnName.toLowerCase()
    ) ?? null
  );
}

function getColumnStatistics(table, columnName) {
  return (
    (table.metadata?.columnStatistics ?? []).find(
      (statistics) =>
        statistics.columnName.toLowerCase() === columnName.toLowerCase()
    ) ?? null
  );
}

function getPredicateColumns(tableAnalysis, type) {
  return (tableAnalysis.predicates ?? [])
    .filter((predicate) => predicate.type === type)
    .map((predicate) => predicate.columnName);
}

function getJoinColumns(tableAnalysis) {
  return (tableAnalysis.joins ?? []).map((item) => item.columnName);
}

function getOrderColumns(tableAnalysis) {
  return (tableAnalysis.ordering ?? []).map((item) => item.columnName);
}

function getVisibleBtreeIndexes(table) {
  return (table.metadata?.indexes ?? []).filter(
    (index) =>
      index.isVisible !== false &&
      String(index.indexType ?? '').toUpperCase() === 'BTREE'
  );
}

function getIndexColumnNames(index) {
  return (index.columns ?? [])
    .slice()
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map((part) => part.columnName);
}

function inspectIndexCoverage(
  table,
  candidateColumns,
  ordering,
  equalityCount
) {
  const indexes = getVisibleBtreeIndexes(table);

  let fullCoverage = null;
  let partialCoverage = null;

  for (const index of indexes) {
    const indexColumns = getIndexColumnNames(index);

    if (indexColumns.length === 0) continue;

    // Trailing prefix parts do not invalidate full leading columns.
    const hasPrefixPart = (index.columns ?? []).some(
      (part) =>
        part.position <= candidateColumns.length && part.prefixLength != null
    );

    if (hasPrefixPart) continue;

    // A backward scan can reverse every ordering direction together.
    const directions = ordering.map((item) => {
      const position = candidateColumns.indexOf(item.columnName);
      const part = index.columns.find(
        (p) => Number(p.position) === position + 1
      );
      return (part?.sortDirection ?? 'ASC') === item.direction;
    });
    if (new Set(directions).size > 1) continue;

    // Constant equality filters can be permuted without losing the left prefix.
    const prefix = indexColumns
      .slice(0, equalityCount)
      .map((c) => c?.toLowerCase());
    const equalitiesMatch = candidateColumns
      .slice(0, equalityCount)
      .every((c) => prefix.includes(c.toLowerCase()));

    const matchesCandidatePrefix =
      equalitiesMatch &&
      candidateColumns.every(
        (column, position) =>
          position < equalityCount ||
          indexColumns[position]?.toLowerCase() === column.toLowerCase()
      );

    if (
      matchesCandidatePrefix &&
      indexColumns.length >= candidateColumns.length
    ) {
      fullCoverage = index;
      break;
    }

    const matchesExistingPrefix = indexColumns.every(
      (column, position) =>
        candidateColumns[position]?.toLowerCase() === column?.toLowerCase() &&
        column != null
    );

    if (
      matchesExistingPrefix &&
      indexColumns.length < candidateColumns.length
    ) {
      partialCoverage ??= index;
    }
  }

  if (fullCoverage) {
    return {
      status: 'fully_covered',
      indexName: fullCoverage.indexName,
    };
  }

  if (partialCoverage) {
    return {
      status: 'partially_covered',
      indexName: partialCoverage.indexName,
    };
  }

  return {
    status: 'not_covered',
    indexName: null,
  };
}

function getPredicateForColumn(tableAnalysis, columnName) {
  return (
    (tableAnalysis.predicates ?? []).find(
      (predicate) =>
        predicate.columnName.toLowerCase() === columnName.toLowerCase()
    ) ?? null
  );
}

function buildCandidateColumnDetails(
  table,
  tableAnalysis,
  columns,
  estimatedRows
) {
  return columns.map((columnName) => {
    const predicate = getPredicateForColumn(tableAnalysis, columnName);

    const columnMetadata = getColumnMetadata(table, columnName);
    const columnStatistics = getColumnStatistics(table, columnName);

    const selectivity = predicate
      ? estimateColumnSelectivity({
          predicate,
          column: columnMetadata,
          columnStatistics,
          estimatedTableRows: estimatedRows,
        })
      : null;

    const isJoinColumn = getJoinColumns(tableAnalysis).some(
      (item) => item.toLowerCase() === columnName.toLowerCase()
    );

    const isOrderColumn = getOrderColumns(tableAnalysis).some(
      (item) => item.toLowerCase() === columnName.toLowerCase()
    );

    return {
      columnName,
      predicateType:
        predicate?.type ??
        (isJoinColumn ? 'join' : isOrderColumn ? 'ordering' : 'other'),
      operator: predicate?.operator ?? null,
      selectivity,
      isJoinColumn,
      isOrderColumn,
    };
  });
}

function orderCandidateColumns(tableAnalysis) {
  const equalityColumns = getPredicateColumns(tableAnalysis, 'equality');

  const joinColumns = getJoinColumns(tableAnalysis);

  const rangeColumns = getPredicateColumns(tableAnalysis, 'range');

  const orderColumns = getOrderColumns(tableAnalysis);

  return unique([
    ...equalityColumns,
    ...joinColumns,
    ...rangeColumns,
    ...orderColumns,
  ]);
}

function makeIndexName(tableName, columns) {
  const safeTable = tableName.replace(/[^a-zA-Z0-9_]/g, '_');
  const safeColumns = columns
    .map((column) => column.replace(/[^a-zA-Z0-9_]/g, '_'))
    .join('_');

  return `idx_adb_${safeTable}_${safeColumns}`.slice(0, 60);
}

function buildAdvisorySql(table, indexName, columns, directions) {
  const databaseName = table.schema_name;
  const tableName = table.object_name;

  return (
    `CREATE INDEX ${quoteIdentifier(indexName)} ` +
    `ON ${quoteIdentifier(databaseName)}.${quoteIdentifier(tableName)} ` +
    `(${columns.map((c, i) => quoteIdentifier(c) + (directions[i] === 'DESC' ? ' DESC' : '')).join(', ')});`
  );
}

/**
 * Generate index candidates using advanced query analysis and saved metadata.
 *
 * This function does not execute DDL.
 */
export function generateIndexCandidates({
  advancedAnalysis,
  schemaMetadata,
  executionPlan,
}) {
  if (!advancedAnalysis || !Array.isArray(advancedAnalysis.tables)) {
    throw new TypeError('Advanced query analysis is required.');
  }

  if (!Array.isArray(schemaMetadata)) {
    throw new TypeError('Schema metadata must be an array.');
  }

  const candidates = [];

  for (const tableAnalysis of advancedAnalysis.tables) {
    if (!tableAnalysis.schemaFound) continue;

    const table = getSchemaObject(schemaMetadata, tableAnalysis);

    if (!table) continue;

    const candidateColumns = orderCandidateColumns(tableAnalysis);

    if (candidateColumns.length === 0) continue;

    const canonical = (name) => getColumnMetadata(table, name)?.columnName;
    const validColumns = unique(candidateColumns.map(canonical));
    if (!validColumns.length || validColumns.length > 16) continue;
    if (
      validColumns.some((name) =>
        /text|blob|json|geometry/i.test(getColumnMetadata(table, name).dataType)
      )
    )
      continue;
    const ordering = tableAnalysis.ordering
      .map((item) => ({
        ...item,
        columnName: canonical(item.columnName),
      }))
      .filter(
        (item) =>
          !getPredicateColumns(tableAnalysis, 'equality')
            .map(canonical)
            .includes(item.columnName)
      );
    const directions = validColumns.map(
      (c) => ordering.find((o) => o.columnName === c)?.direction ?? 'ASC'
    );
    const rawRows = table.metadata?.tableDetails?.estimatedRows;
    const estimatedRows =
      rawRows != null && Number.isFinite(Number(rawRows))
        ? Number(rawRows)
        : null;

    const columnDetails = buildCandidateColumnDetails(
      table,
      tableAnalysis,
      validColumns,
      estimatedRows
    );

    const equalityCount = unique(
      getPredicateColumns(tableAnalysis, 'equality').map(canonical)
    ).length;
    const coverage = inspectIndexCoverage(
      table,
      validColumns,
      ordering,
      equalityCount
    );
    const accesses = executionPlan?.tableAccesses ?? [];
    const tableAccess =
      accesses.find(
        (access) =>
          access.tableName?.toLowerCase() === tableAnalysis.alias.toLowerCase()
      ) ?? null;

    const baseName = makeIndexName(table.object_name, validColumns);
    const taken = new Set(
      (table.metadata.indexes ?? []).map((i) => i.indexName?.toLowerCase())
    );
    let indexName = baseName;
    for (let n = 2; taken.has(indexName.toLowerCase()); n++)
      indexName = baseName.slice(0, 54) + '_' + n;

    candidates.push({
      tableName: table.object_name,
      schemaName: table.schema_name,
      indexName,
      columns: validColumns,
      directions,
      orderingReason:
        'Equality filters first, then join keys, ranges and remaining sort columns.',
      sortMayRequireFilesort:
        (ordering.length > 0 &&
          !ordering.every(
            (item, i) =>
              validColumns[validColumns.length - ordering.length + i] ===
              item.columnName
          )) ||
        (ordering.length > 0 &&
          columnDetails.some(
            (c) => c.predicateType === 'range' && !c.isOrderColumn
          )),
      columnDetails,
      estimatedTableRows: estimatedRows,
      existingIndexCount: (table.metadata?.indexes ?? []).length,
      existingIndexCoverage: coverage,
      optimizerEvidence: tableAccess
        ? {
            accessType: tableAccess.accessType,
            possibleKeys: tableAccess.possibleKeys ?? [],
            chosenKey: tableAccess.chosenKey ?? null,
            estimatedRows: tableAccess.estimatedRows,
            filteredPercentage: tableAccess.filteredPercentage,
          }
        : null,
      suggestedSql: buildAdvisorySql(
        table,
        indexName,
        validColumns,
        directions
      ),
      advisoryOnly: true,
    });
  }

  return candidates;
}
