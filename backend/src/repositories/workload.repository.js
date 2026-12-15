import pool from '../database/postgres.connection.js';
import ApiError from '../utils/ApiError.js';

// Serialize collection per connection so earlier observations cannot land later.
export async function saveSample(connectionId, collect) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const lock = await client.query(
      'SELECT pg_try_advisory_xact_lock(hashtextextended($1, 0)) AS acquired',
      [connectionId]
    );
    if (!lock.rows[0].acquired)
      throw new ApiError(409, 'Collection already in progress.');
    const counters = await collect();
    const result = await client.query(
      'INSERT INTO workload_samples(connection_id,counters) VALUES($1,$2) RETURNING id, captured_at',
      [connectionId, counters]
    );
    await client.query(
      `DELETE FROM workload_samples WHERE connection_id=$1 AND id IN
        (SELECT id FROM workload_samples WHERE connection_id=$1 ORDER BY id DESC OFFSET 100)`,
      [connectionId]
    );
    await client.query('COMMIT');
    return {
      ...result.rows[0],
      digestCount: counters.queries.length,
      indexCount: counters.indexes?.length ?? null,
      truncated: counters.truncated,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function recentSamples(connectionId, limit) {
  const { rows } = await pool.query(
    `SELECT id, captured_at, counters FROM workload_samples
     WHERE connection_id=$1 ORDER BY id DESC LIMIT $2`,
    [connectionId, limit]
  );
  return rows.reverse();
}
