import { createHmac } from 'node:crypto';
import { saveObservation } from '../repositories/query-history.repository.js';
import logger from '../config/logger.js';

// Match the same statement and parameters within one connection. Never persist
// the SQL text, returned values, optimizer predicates or raw execution plans.
export async function recordObservation(connectionId, sql, result) {
  const queryId = createHmac('sha256', process.env.BETTER_AUTH_SECRET)
    .update('query-history:' + connectionId + ':')
    .update(sql.trim())
    .digest('hex');
  const summary = result.executionPlan ? {
    kind: 'plan',
    tables: result.executionPlan.tableAccesses.map(({ tableName, accessType, chosenKey, estimatedRows }) =>
      ({ tableName, accessType, chosenKey, estimatedRows })),
  } : {
    kind: 'execution',
    durationMs: result.durationMs,
    returnedRows: result.returnedRows,
    truncated: result.truncated,
  };
  try {
    const id = await saveObservation(connectionId, queryId, summary);
    return { ...result, historyId: id };
  } catch (error) {
    logger.warn({ connectionId, errorCode: error.code }, 'Query history unavailable');
    return { ...result, historyId: null };
  }
}
