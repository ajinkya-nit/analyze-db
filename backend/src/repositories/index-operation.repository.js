import pool from '../database/postgres.connection.js';

export async function findIndexOperation(connectionId, id) {
  const result = await pool.query('SELECT * FROM index_operations WHERE connection_id=$1 AND id=$2', [connectionId, id]);
  return result.rows[0] ?? null;
}

async function expireStaleOperations(connectionId) {
  // A process crash may leave a running row. Preserve the uncertain outcome,
  // and require fresh live metadata before another attempt can be started.
  await pool.query(
    `UPDATE index_operations SET status='unknown', finished_at=NOW(),
       message='The original process did not record a final result. Rediscover the schema before retrying.'
     WHERE connection_id=$1 AND status='running' AND started_at < NOW() - INTERVAL '5 minutes'`,
    [connectionId]
  );
}

export async function startIndexOperation(connectionId, id, candidate, statement) {
  await expireStaleOperations(connectionId);
  const result = await pool.query(
    `INSERT INTO index_operations(id,connection_id,table_name,index_name,index_sql,status)
     VALUES($1,$2,$3,$4,$5,'running') ON CONFLICT DO NOTHING RETURNING *`,
    [id, connectionId, candidate.tableName, candidate.indexName, statement]
  );
  return result.rows[0] ?? null;
}

export async function finishIndexOperation(connectionId, id, status, message) {
  const result = await pool.query(
    `UPDATE index_operations SET status=$3, message=$4, finished_at=NOW()
     WHERE connection_id=$1 AND id=$2 AND status='running' RETURNING *`,
    [connectionId, id, status, message]
  );
  return result.rows[0] ?? null;
}

export async function listIndexOperations(connectionId) {
  await expireStaleOperations(connectionId);
  const result = await pool.query(
    `SELECT * FROM index_operations WHERE connection_id=$1 ORDER BY started_at DESC LIMIT 100`,
    [connectionId]
  );
  return result.rows;
}
