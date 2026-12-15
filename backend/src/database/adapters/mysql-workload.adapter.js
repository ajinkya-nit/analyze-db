// Preserve picosecond counters as decimal strings until after subtraction.
export async function readWorkload(connection, database) {
  const read = async (sql) => {
    const [rows] = await connection.execute({ sql, timeout: 7000 }, [database]);
    return rows;
  };
  const queries = await read(`
    SELECT DIGEST AS fingerprint, CAST(COUNT_STAR AS CHAR) AS executions,
      CAST(SUM_TIMER_WAIT AS CHAR) AS elapsedPs,
      CAST(SUM_ROWS_EXAMINED AS CHAR) AS examined,
      CAST(SUM_NO_INDEX_USED AS CHAR) AS noIndex,
      CAST(FIRST_SEEN AS CHAR) AS since
    FROM performance_schema.events_statements_summary_by_digest
    WHERE SCHEMA_NAME=? AND DIGEST IS NOT NULL
    ORDER BY SUM_TIMER_WAIT DESC, DIGEST LIMIT 501`);
  let indexes = null;
  try {
    indexes = await read(`
      SELECT OBJECT_NAME AS tableName, INDEX_NAME AS indexName,
        CAST(COUNT_READ AS CHAR) AS 'reads'
      FROM performance_schema.table_io_waits_summary_by_index_usage
      WHERE OBJECT_SCHEMA=? AND INDEX_NAME IS NOT NULL
      ORDER BY OBJECT_NAME, INDEX_NAME LIMIT 1001`);
  } catch (error) {
    if (
      ![
        'ER_TABLEACCESS_DENIED_ERROR',
        'ER_NO_SUCH_TABLE',
        'ER_DBACCESS_DENIED_ERROR',
      ].includes(error.code)
    )
      throw error;
  }
  return {
    queries: queries.slice(0, 500),
    indexes: indexes?.slice(0, 1000) ?? null,
    truncated: queries.length > 500 || indexes?.length > 1000,
  };
}
