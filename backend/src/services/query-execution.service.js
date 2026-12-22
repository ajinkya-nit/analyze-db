import { performance } from 'node:perf_hooks';
import { parseSelect } from './mysql-select.js';
import { ownedCustomer, connectSavedCustomer } from './customer-operation.service.js';
import { validateQueryPerformanceRequest } from '../validators/query-performance.validator.js';
import ApiError from '../utils/ApiError.js';
import logger from '../config/logger.js';

export const MAX_RESULT_ROWS = 500;
const MAX_RESULT_BYTES = 1_000_000;
const MAX_CELL_LENGTH = 4000;
const QUERY_TIMEOUT_MS = 7000;
// Limit execution to documented, side-effect-free built-in functions. Stored
// procedures, schema-qualified functions and administrative functions are excluded.
const SAFE_FUNCTIONS = new Set([
  'ABS', 'AVG', 'CEIL', 'CEILING', 'FLOOR', 'ROUND', 'SUM', 'COUNT', 'MIN', 'MAX',
  'POWER', 'MOD', 'SQRT', 'TRUNCATE', 'LOWER', 'UPPER', 'LENGTH', 'CHAR_LENGTH',
  'CONCAT', 'CONCAT_WS', 'SUBSTRING', 'SUBSTR', 'TRIM', 'LTRIM', 'RTRIM',
  'REPLACE', 'COALESCE', 'IFNULL', 'NULLIF', 'IF', 'GREATEST', 'LEAST',
  'DATE', 'YEAR', 'MONTH', 'DAY', 'DAYOFMONTH', 'DATE_FORMAT', 'DATE_ADD',
  'DATE_SUB', 'DATEDIFF', 'TIMESTAMPDIFF', 'CURRENT_DATE', 'CURRENT_TIMESTAMP',
  'NOW', 'EXTRACT', 'STR_TO_DATE', 'CAST', 'CONVERT', 'GROUP_CONCAT',
  'ROW_NUMBER', 'RANK', 'DENSE_RANK', 'LAG', 'LEAD', 'FIRST_VALUE', 'LAST_VALUE',
  'STDDEV', 'VARIANCE', 'JSON_EXTRACT', 'JSON_UNQUOTE', 'JSON_LENGTH',
]);

export function validateExecutableSelect(sql, schemaName) {
  const errors = validateQueryPerformanceRequest({ body: { sql } });
  if (errors.length) throw new ApiError(400, 'Only a supported read-only SELECT can be executed.', errors);
  const ast = parseSelect(sql);
  function visit(value) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (value.type === 'select') {
      if (value.locking_read || value.into?.position) throw new ApiError(400, 'Locking reads and SELECT INTO cannot be executed.');
      for (const table of value.from ?? []) {
        if (table.db && table.db !== schemaName) throw new ApiError(400, 'Query execution is limited to the selected database schema.');
        if (!table.table && !table.expr?.ast) throw new ApiError(400, 'This table expression is not supported for execution.');
      }
    }
    if (['function', 'aggr_func', 'window_func'].includes(value.type)) {
      const parts = value.name?.name;
      const name = typeof value.name === 'string' ? value.name : parts?.length === 1 && parts[0].type === 'default' ? parts[0].value : null;
      if (value.name?.schema || !name || !SAFE_FUNCTIONS.has(name.toUpperCase())) {
        throw new ApiError(400, 'Query execution supports standard analytical built-in functions only.');
      }
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(ast);
}

function cellValue(value) {
  if (value == null) return null;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Buffer.isBuffer(value)) return `[binary: ${value.length} bytes]`;
  if (value instanceof Date) return value.toISOString();
  const string = typeof value === 'object' ? JSON.stringify(value) : String(value);
  return string.length > MAX_CELL_LENGTH ? string.slice(0, MAX_CELL_LENGTH) + '…' : string;
}

function resultCollector() {
  const rows = [];
  let bytes = 0;
  let truncated = false;
  return {
    add(row) {
      const cells = row.map(cellValue);
      const size = Buffer.byteLength(JSON.stringify(cells));
      if (rows.length >= MAX_RESULT_ROWS || bytes + size > MAX_RESULT_BYTES) {
        truncated = true;
        return false;
      }
      bytes += size;
      rows.push(cells);
      return true;
    },
    output(columns, durationMs) {
      return { columns, rows, returnedRows: rows.length, truncated, maxRows: MAX_RESULT_ROWS, durationMs, cellPreviewLimit: MAX_CELL_LENGTH };
    },
  };
}

async function executeMySQL(db, statement, collector) {
  for (const sql of [
    'SET SESSION max_execution_time = 5000',
    'SET SESSION sql_select_limit = 501',
    'START TRANSACTION READ ONLY',
  ]) await db.query({ sql, timeout: QUERY_TIMEOUT_MS });

  let columns = [];
  // Streaming also bounds queries with an explicit LIMIT, which can override
  // sql_select_limit. Closing the one-use connection stops the result stream.
  const command = db.connection.query({ sql: statement, rowsAsArray: true, timeout: QUERY_TIMEOUT_MS });
  const stream = command.stream({ highWaterMark: 8 });
  command.on('error', () => {}); // The stream receives errors until destroyed.
  stream.on('fields', fields => { columns = (fields ?? []).map(field => field.name); });
  for await (const row of stream) {
    if (!Array.isArray(row)) throw new ApiError(400, 'Expected a SELECT result set.');
    if (!collector.add(row)) break;
  }
  return columns;
}

async function executePostgres(db, statement, collector) {
  const deadline = performance.now() + 5000;
  await db.query('BEGIN READ ONLY');
  await db.query("SET LOCAL statement_timeout = '5000ms'");
  // A cursor prevents the driver buffering an unbounded SELECT result.
  await db.query({ text: 'DECLARE analyzedb_result NO SCROLL CURSOR FOR ' + statement, queryMode: 'extended' });
  let columns = [];
  let hasMore = true;
  while (hasMore) {
    const remaining = Math.floor(deadline - performance.now());
    if (remaining <= 0) throw new ApiError(504, 'The SELECT exceeded the execution time limit.');
    await db.query("SELECT set_config('statement_timeout', $1, true)", [String(remaining)]);
    const result = await db.query({ text: 'FETCH FORWARD 25 FROM analyzedb_result', rowMode: 'array' });
    columns = result.fields.map(field => field.name);
    hasMore = result.rows.length === 25;
    for (const row of result.rows) {
      if (!collector.add(row)) { hasMore = false; break; }
    }
  }
  await db.query('ROLLBACK');
  return columns;
}

export async function executeSelect(projectId, userId, connectionId, statement) {
  const connection = await ownedCustomer(projectId, userId, connectionId);
  validateExecutableSelect(statement, connection.engine === 'postgresql' ? 'public' : connection.database_name);
  const collector = resultCollector();
  let db;
  try {
    db = await connectSavedCustomer(connection);
    const start = performance.now();
    const columns = await (connection.engine === 'mysql' ? executeMySQL : executePostgres)(db, statement, collector);
    return collector.output(columns, Math.round(performance.now() - start));
  } catch (error) {
    logger.warn({ connectionId, errorCode: error.code, operation: 'select_execution' }, 'Query execution failed');
    if (error instanceof ApiError) throw error;
    if (['ER_QUERY_TIMEOUT','PROTOCOL_SEQUENCE_TIMEOUT','ETIMEDOUT','57014'].includes(error.code))
      throw new ApiError(504, 'The SELECT exceeded the execution time limit.');
    if (['ER_TABLEACCESS_DENIED_ERROR','ER_COLUMNACCESS_DENIED_ERROR','ER_DBACCESS_DENIED_ERROR','42501'].includes(error.code))
      throw new ApiError(403, 'The saved database account cannot read this query.');
    if (['ER_PARSE_ERROR','ER_BAD_FIELD_ERROR','ER_NO_SUCH_TABLE','42601','42P01','42703'].includes(error.code))
      throw new ApiError(422, 'The database could not execute the SELECT. Check SQL syntax and object names.');
    throw new ApiError(502, 'Unable to execute the SELECT. Check the saved connection and database availability.');
  } finally {
    if (db) {
      if (connection.engine === 'mysql') db.destroy();
      else await db.end().catch(() => {});
    }
  }
}
