import { parseSelect, fingerprint, extractStructure } from './mysql-select.js';

function unique(values) {
    return [...new Set(values.filter(Boolean))];
}

function getPredicateType(operator) {
    if (['=', 'IS NULL'].includes(operator)) {
        return 'equality';
    }

    if (['>', '<', '>=', '<=', 'LIKE', 'IN', 'IS NOT NULL'].includes(operator)) {
        return 'range';
    }

    return 'other';
}

function buildTableAnalysis(reference, metadata, allPredicates, orderColumns, joinColumns) {
    const table = metadata.find((item) =>
        item.object_name.toLowerCase() === reference.tableName.toLowerCase() &&
        (!reference.schemaName ||
            item.schema_name.toLowerCase() === reference.schemaName.toLowerCase())
    );

    if (!table) {
    return {
        tableName: reference.tableName,
        schemaName: reference.schemaName,
        alias: reference.alias,
        schemaFound: false,
        predicates: [],
        joins: [],
        ordering: [],
        columnsReferenced: [],
        existingIndexCount: 0,
        recommendations: [],
    };
    }

    const tableColumns = table.metadata?.columns ?? [];

    const predicates = allPredicates.filter((predicate) =>
        predicate.alias
            ? predicate.alias.toLowerCase() === reference.alias.toLowerCase()
            : reference.alias.toLowerCase() === reference.tableName.toLowerCase()
    );

    const orders = orderColumns.filter((column) =>
        column.alias
            ? column.alias.toLowerCase() === reference.alias.toLowerCase()
            : reference.alias.toLowerCase() === reference.tableName.toLowerCase()
    );
    const joins = joinColumns.filter(
        (column) =>
            column.alias.toLowerCase() === reference.alias.toLowerCase()
    );

    const knownColumns = new Set(
        tableColumns.map((column) => column.columnName.toLowerCase())
    );

    const validPredicates = predicates.filter((predicate) =>
        knownColumns.has(predicate.columnName.toLowerCase())
    );

    const validOrders = orders.filter((column) =>
        knownColumns.has(column.columnName.toLowerCase())
    );

    const validJoins = joins.filter((column) =>
        knownColumns.has(column.columnName.toLowerCase())
    );
    const indexes = table.metadata?.indexes ?? [];
    const recommendations = [];
    return {
        tableName: reference.tableName,
        schemaName: table.schema_name,
        alias: reference.alias,
        schemaFound: true,

        columnsReferenced: unique([
            ...validPredicates.map((item) => item.columnName),
            ...validOrders.map((item) => item.columnName),
            ...validJoins.map((item) => item.columnName),
        ]),

        predicates: validPredicates.map((predicate) => ({
            columnName: predicate.columnName,
            operator: predicate.operator,
            value: predicate.value,
            valueKnown: predicate.valueKnown === true,
            type: getPredicateType(predicate.operator),
        })),


        joins: validJoins.map((column) => ({
            columnName: column.columnName,
            type: 'join',
        })),

        ordering: validOrders,
        existingIndexCount: indexes.length,
        recommendations,
    };
}

/**
 * Analyze SQL structure against discovered MySQL schema metadata.
 * Index inference is limited to supported expressions.
 */
export function analyzeAdvancedQuery(sql, schemaMetadata) {
    if (typeof sql !== 'string' || !sql.trim()) {
        throw new TypeError('A valid SQL query is required.');
    }

    if (!Array.isArray(schemaMetadata)) {
        throw new TypeError('Schema metadata must be an array.');
    }

    const ast = parseSelect(sql);
    const normalizedSql = fingerprint(ast);
    const { references, predicates, joinColumns, orderColumns, complex,
        hasLeadingWildcardLike, hasOrConditions, hasFunctionsOnPredicates } = extractStructure(ast, schemaMetadata);
    const findings = [];
    const recommendations = [];
    const hasSelectStar = ast.columns.some(item => item.expr?.column === '*');
    const joinCount = ast.from?.filter(t => t.join).length ?? 0;
    if (complex) findings.push({ type: 'complex_query', severity: 'info',
        message: 'Index inference skipped for derived tables, unions or CTEs.' });

    if (hasSelectStar) {
        findings.push({
            type: 'select_star',
            severity: 'info',
            message: 'The query uses SELECT *.',
            recommendation:
                'Select only the columns required by the application to reduce unnecessary data retrieval and network transfer.',
        });
    }

    if (hasLeadingWildcardLike) {
        findings.push({
            type: 'leading_wildcard_like',
            severity: 'warning',
            message: 'A LIKE pattern begins with a wildcard.',
            recommendation:
                'A conventional B-tree index generally cannot efficiently seek into a leading-wildcard pattern. Consider full-text search or a different search strategy.',
        });
    }

    if (hasOrConditions) {
        findings.push({
            type: 'or_predicate',
            severity: 'info',
            message: 'The query contains OR predicates.',
            recommendation:
                'Review the execution plan to determine whether the optimizer can use indexes for each branch. Separate queries or UNION may help in some cases, but are not universally faster.',
        });
    }

    if (hasFunctionsOnPredicates) {
        findings.push({
            type: 'function_in_expression',
            severity: 'info',
            message: 'The query contains functions that may be applied to columns.',
            recommendation:
                'If a function wraps an indexed predicate column, consider a sargable range predicate or a suitable functional index.',
        });
    }

    if (joinCount > 0) {
        findings.push({
            type: 'join_analysis',
            severity: 'info',
            message: `The query contains ${joinCount} JOIN operation(s).`,
            recommendation:
                'Verify that join columns have compatible data types and suitable indexes on the relevant tables.',
        });
    }

    const tableAnalyses = references.map((reference) =>
        buildTableAnalysis(
            reference,
            schemaMetadata,
            predicates,
            orderColumns,
            joinColumns
        )
    );

    for (const table of tableAnalyses) {
        recommendations.push(...table.recommendations);
    }

    const unknownTables = tableAnalyses
        .filter((table) => !table.schemaFound)
        .map((table) => table.tableName);

    if (unknownTables.length > 0) {
        findings.push({
            type: 'schema_metadata_missing',
            severity: 'info',
            message: 'Some query tables were not found in discovered schema metadata.',
            recommendation:
                'Refresh schema discovery and verify table names and aliases.',
            evidence: {
                tables: unknownTables,
            },
        });
    }

    return {
        queryFingerprint: normalizedSql,
        queryComplexity: {
            tableCount: references.length,
            joinCount,
            joinColumnCount: joinColumns.length,
            predicateCount: predicates.length,
            orderByColumnCount: orderColumns.length,
            usesSelectStar: hasSelectStar,
            hasOrConditions,
            hasLeadingWildcardLike,
            hasFunctionsOnPredicates,
        },
        tables: tableAnalyses,
        findingCount: findings.length,
        findings,
        recommendationCount: recommendations.length,
        recommendations,
        limitations: [
            'SQL structure analysis is heuristic and does not implement the full MySQL grammar.',
            'Column and alias resolution may be incomplete for nested queries, CTEs, and complex expressions.',
            'Index recommendations are candidates, not guaranteed improvements.',
            'Composite index order must be verified against actual query workload and execution plans.',
            'No DDL is executed by this analyzer.',
        ],
    };
}

