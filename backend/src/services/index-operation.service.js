import { ownedCustomer, connectSavedCustomer } from './customer-operation.service.js';
import { updateIndexCreationPolicy, findDatabaseConnectionById } from '../repositories/database-connection.repository.js';
import { findSchemaMetadataByConnectionId } from '../repositories/schema-metadata.repository.js';
import { findIndexOperation, startIndexOperation, finishIndexOperation, listIndexOperations } from '../repositories/index-operation.repository.js';
import { useFreshTableStatistics, discoverSchemaObjects, discoverTableColumns, discoverTableIndexes, discoverTableColumnStatistics } from '../database/adapters/mysql-schema.adapter.js';
import { explainSelectQuery } from '../database/adapters/mysql-query-plan.adapter.js';
import { analyzeQueryExecutionPlan } from './query-plan-analysis.service.js';
import { analyzeAdvancedQuery } from './advanced-query-intelligence.service.js';
import { generateIndexCandidates } from './index-candidate.service.js';
import { scoreIndexCandidates } from './index-scoring.service.js';
import { discoverAndSaveSchema } from './schema-discovery.service.js';
import { validateExecutableSelect } from './query-execution.service.js';
import { isValidUuid } from '../utils/validate.js';
import ApiError from '../utils/ApiError.js';
import logger from '../config/logger.js';

const DDL_TIMEOUT = 120_000;
const sameList = (left, right) => Array.isArray(left) && Array.isArray(right) &&
  left.length === right.length && left.every((value, i) => value === right[i]);

export function validateIndexOperation(body) {
  const errors = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) return ['Expected a request object.'];
  if (!isValidUuid(body.requestId)) errors.push('requestId must be a UUID.');
  if (body.confirmed !== true) errors.push('Explicit index creation confirmation is required.');
  if (typeof body.sql !== 'string' || !body.sql.trim() || body.sql.length > 20_000) errors.push('Supply the analyzed SELECT query (up to 20,000 characters).');
  const candidate = body.candidate;
  const validName = value => typeof value === 'string' && value.length > 0 && value.length <= 255;
  if (!candidate || !validName(candidate.tableName) || !validName(candidate.indexName) ||
    !Array.isArray(candidate.columns) || !candidate.columns.length || candidate.columns.length > 16 ||
    !candidate.columns.every(validName) || !Array.isArray(candidate.directions) ||
    candidate.directions.length !== candidate.columns.length ||
    !candidate.directions.every(direction => ['ASC','DESC'].includes(direction))) {
    errors.push('Supply the candidate table, index name, columns and directions returned by AnalyzeDB.');
  }
  return errors;
}

export function matchCurrentCandidate(candidates, requested, database) {
  return candidates.find(candidate =>
    candidate.schemaName === database &&
    candidate.tableName === requested.tableName &&
    candidate.indexName === requested.indexName &&
    sameList(candidate.columns, requested.columns) &&
    sameList(candidate.directions, requested.directions) &&
    candidate.isRecommendedForReview && candidate.suggestedSql
  );
}

export function onlineIndexSql(candidate) {
  // This function receives server-generated SQL only, after live verification.
  return candidate.suggestedSql.replace(/;\s*$/, '') + ' ALGORITHM=INPLACE LOCK=NONE';
}

export async function setIndexPolicy(projectId, userId, connectionId, enabled) {
  const connection = await ownedCustomer(projectId, userId, connectionId);
  if (connection.engine !== 'mysql') throw new ApiError(400, 'Index creation is currently available for MySQL.');
  return updateIndexCreationPolicy(connectionId, projectId, enabled);
}

export async function getIndexHistory(projectId, userId, connectionId) {
  await ownedCustomer(projectId, userId, connectionId);
  return listIndexOperations(connectionId);
}

async function verifiedCandidate(db, connection, sql, requested) {
  const saved = await findSchemaMetadataByConnectionId(connection.id);
  const oldTarget = saved.find(item => item.schema_name === connection.database_name &&
    item.object_name === requested.tableName && item.object_type === 'table');
  if (!oldTarget) throw new ApiError(409, 'Discover the schema and analyze the query before applying an index.');

  await useFreshTableStatistics(db);
  const live = (await discoverSchemaObjects(db, connection.database_name))
    .find(object => object.objectName === requested.tableName && object.objectType === 'table');
  if (!live || live.engine !== 'InnoDB') throw new ApiError(409, 'Online index creation requires an existing InnoDB table.');

  const columns = await discoverTableColumns(db, connection.database_name, live.objectName);
  const indexes = await discoverTableIndexes(db, connection.database_name, live.objectName);
  const columnStatistics = await discoverTableColumnStatistics(db, connection.database_name, live.objectName, {
    columns, indexes, estimatedRowCount: live.estimatedRows,
  });
  const freshMetadata = saved.map(item => item === oldTarget ? {
    ...item,
    metadata: {
      ...item.metadata, columns, indexes, columnStatistics,
      tableDetails: { ...item.metadata.tableDetails, estimatedRows: live.estimatedRows },
    },
  } : item);
  const plan = analyzeQueryExecutionPlan(await explainSelectQuery(db, sql));
  const advancedAnalysis = analyzeAdvancedQuery(sql, freshMetadata);
  const candidates = scoreIndexCandidates(generateIndexCandidates({
    advancedAnalysis, schemaMetadata: freshMetadata, executionPlan: plan,
  }));
  const candidate = matchCurrentCandidate(candidates, requested, connection.database_name);
  if (!candidate) {
    const current = candidates.find(item => item.tableName === requested.tableName && sameList(item.columns, requested.columns));
    logger.info({
      connectionId: connection.id,
      estimatedRows: live.estimatedRows,
      currentCoverage: current?.existingIndexCoverage?.status,
      currentScore: current?.score,
      recommended: current?.isRecommendedForReview,
    }, 'Live index recommendation no longer matches');
    throw new ApiError(409, 'The live recommendation has changed or is already covered. Discover the schema and analyze the query again.');
  }
  return candidate;
}

function operationOutcome(error) {
  const code = error.code;
  if (!code || error.fatal || !code.startsWith('ER_')) {
    return { status: 'unknown', message: 'The connection interrupted the operation. Rediscover the schema to verify whether the index exists before retrying.' };
  }
  if (['ER_TABLEACCESS_DENIED_ERROR','ER_DBACCESS_DENIED_ERROR','ER_SPECIFIC_ACCESS_DENIED_ERROR','ER_ACCESS_DENIED_ERROR'].includes(code)) {
    return { status: 'failed', message: 'The saved MySQL account lacks the required INDEX privilege on this table.' };
  }
  if (code === 'ER_DUP_KEYNAME') return { status: 'failed', message: 'An index with this name already exists. Rediscover the schema.' };
  if (code === 'ER_LOCK_WAIT_TIMEOUT') return { status: 'failed', message: 'MySQL could not acquire the required metadata lock within the time limit. Try again during a quiet period.' };
  return { status: 'failed', message: 'MySQL rejected the online index operation. Check index column limits, database permissions and engine support.' };
}

export async function applyIndexRecommendation(projectId, userId, connectionId, input) {
  const errors = validateIndexOperation(input);
  if (errors.length) throw new ApiError(400, 'Invalid index operation request.', errors);
  const connection = await ownedCustomer(projectId, userId, connectionId);
  if (connection.engine !== 'mysql') throw new ApiError(400, 'Index creation is currently available for MySQL.');
  const prior = await findIndexOperation(connectionId, input.requestId);
  if (prior) return { operation: prior, schemaRefreshed: false, replayed: true };
  if (!connection.allow_index_creation) throw new ApiError(403, 'Enable reviewed index creation for this connection first.');
  validateExecutableSelect(input.sql, connection.database_name);

  let db;
  let operation;
  let outcome;
  try {
    db = await connectSavedCustomer(connection, { idleTimeoutMs: DDL_TIMEOUT + 5000 });
    const candidate = await verifiedCandidate(db, connection, input.sql, input.candidate);
    // Recheck the explicit policy immediately before dispatching any DDL.
    const current = await findDatabaseConnectionById(connectionId, projectId);
    if (!current?.allow_index_creation) throw new ApiError(403, 'Index creation is disabled for this connection.');
    const statement = onlineIndexSql(candidate);
    operation = await startIndexOperation(connectionId, input.requestId, candidate, statement);
    if (!operation) {
      const replay = await findIndexOperation(connectionId, input.requestId);
      if (replay) return { operation: replay, schemaRefreshed: false, replayed: true };
      throw new ApiError(409, 'An index operation is already in progress for this target.');
    }
    try {
      await db.query({ sql: 'SET SESSION TRANSACTION READ WRITE', timeout: 5000 });
      await db.query({ sql: 'SET SESSION lock_wait_timeout = 5', timeout: 5000 });
      await db.query({ sql: statement, timeout: DDL_TIMEOUT });
      outcome = { status: 'applied', message: 'MySQL confirmed that the index was created.' };
    } catch (error) {
      logger.warn({ connectionId, errorCode: error.code }, 'Index operation did not return success');
      outcome = operationOutcome(error);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logger.warn({ connectionId, errorCode: error.code }, 'Index preflight failed');
    throw new ApiError(502, 'Could not verify the current recommendation against the live database.');
  } finally {
    db?.destroy();
  }

  let recorded;
  try {
    recorded = await finishIndexOperation(connectionId, input.requestId, outcome.status, outcome.message);
  } catch (error) {
    logger.error({ connectionId, operationId: input.requestId, errorCode: error.code }, 'Unable to record index operation outcome');
  }
  if (!recorded) {
    return {
      operation: { ...operation, status: 'unknown', message: 'The final audit record could not be saved. Rediscover the schema before retrying.' },
      schemaRefreshed: false,
    };
  }

  let schemaRefreshed = false;
  if (recorded.status === 'applied') {
    try {
      await discoverAndSaveSchema(projectId, userId, connectionId);
      schemaRefreshed = true;
    } catch (error) {
      logger.warn({ connectionId, operationId: input.requestId, errorCode: error.code }, 'Index created but schema refresh failed');
    }
  }
  return { operation: recorded, schemaRefreshed, replayed: false };
}
