import pool from '../database/postgres.connection.js';

const maxEntries = 100;

export async function saveObservation(connectionId, queryId, summary) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serialize retention and inserts for this connection only.
    await client.query('SELECT id FROM database_connections WHERE id=$1 FOR UPDATE', [connectionId]);
    const { rows } = await client.query(
      `INSERT INTO query_history(connection_id, query_id, summary)
       VALUES($1, $2, $3) RETURNING id`,
      [connectionId, queryId, summary]
    );
    await client.query(
      `DELETE FROM query_history WHERE connection_id=$1 AND id IN
         (SELECT id FROM query_history WHERE connection_id=$1 ORDER BY id DESC OFFSET $2)`,
      [connectionId, maxEntries]
    );
    await client.query('COMMIT');
    return rows[0].id;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function recentObservations(connectionId) {
  const { rows } = await pool.query(
    `SELECT id, query_id, captured_at, summary FROM query_history
     WHERE connection_id=$1 ORDER BY id DESC LIMIT $2`,
    [connectionId, maxEntries]
  );
  return rows;
}
