import sqlParser from 'node-sql-parser';
import { createHash } from 'node:crypto';

const parser = new sqlParser.Parser();

export function parseSelect(sql) {
  const ast = parser.astify(sql, { database: 'MySQL' });
  if (ast.type !== 'select' || ast.locking_read || ast.into?.position) {
    throw new Error('Expected a read-only SELECT');
  }
  return ast;
}

const literals = new Set([
  'number',
  'bigint',
  'single_quote_string',
  'double_quote_string',
  'bool',
  'null',
  'hex_string',
]);

// Retain only a digest of the query shape when recording diagnostics.
export function fingerprint(ast) {
  const shape = JSON.stringify(ast, (key, value) =>
    literals.has(value?.type) ? '?' : value
  );
  return createHash('sha256').update(shape).digest('hex');
}

export function extractStructure(ast, metadata) {
  const references = [];
  const predicates = [];
  const joinColumns = [];
  const orderColumns = [];
  const flags = {
    hasOrConditions: false,
    hasLeadingWildcardLike: false,
    hasFunctionsOnPredicates: false,
  };
  // Avoid inferring cross-scope indexes when a query uses derived tables or CTEs.
  const complex = Boolean(
    ast.with || ast._next || ast.from?.some((t) => !t.table)
  );
  if (!complex) {
    for (const t of ast.from ?? []) {
      references.push({
        schemaName: t.db,
        tableName: t.table,
        alias: t.as ?? t.table,
      });
    }
  }

  function resolve(expr) {
    if (expr?.type !== 'column_ref' || typeof expr.column !== 'string')
      return null;
    const matches = references.filter((ref) => {
      if (expr.table)
        return ref.alias.toLowerCase() === expr.table.toLowerCase();
      if (references.length === 1) return true;
      return metadata.some(
        (m) =>
          m.object_name === ref.tableName &&
          (!ref.schemaName || m.schema_name === ref.schemaName) &&
          m.metadata.columns?.some(
            (c) => c.columnName.toLowerCase() === expr.column.toLowerCase()
          )
      );
    });
    return matches.length === 1
      ? { alias: matches[0].alias, columnName: expr.column }
      : null;
  }

  function visit(node) {
    if (node?.type !== 'binary_expr') return;
    const { left, right, operator } = node;
    if (operator === 'OR') {
      flags.hasOrConditions = true;
      return;
    }
    if (operator === 'AND') {
      visit(left);
      visit(right);
      return;
    }
    if (['function', 'cast'].includes(left?.type))
      flags.hasFunctionsOnPredicates = true;
    const col = resolve(left);
    if (!col) return;
    if (right?.type === 'column_ref') {
      const other = resolve(right);
      if (other && operator === '=' && other.alias !== col.alias)
        joinColumns.push(col, other);
      return;
    }
    if (operator === 'LIKE' && /^[%_]/.test(right?.value)) {
      flags.hasLeadingWildcardLike = true;
      return;
    }
    const valueKnown = literals.has(right?.type);
    if (!valueKnown && operator !== 'IN') return;
    predicates.push({
      ...col,
      operator: right.type === 'null' ? operator + ' NULL' : operator,
      value: right.value,
      valueKnown,
    });
  }

  if (!complex) {
    visit(ast.where);
    for (const t of ast.from ?? []) visit(t.on);
    for (const item of ast.orderby ?? []) {
      const col = resolve(item.expr);
      if (col)
        orderColumns.push({
          ...col,
          direction: item.type === 'DESC' ? 'DESC' : 'ASC',
        });
    }
  }
  return {
    references,
    predicates,
    joinColumns,
    orderColumns,
    complex,
    ...flags,
  };
}
