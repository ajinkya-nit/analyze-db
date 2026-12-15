import pg from 'pg';
import ipaddr from 'ipaddr.js';
import { resolveTarget } from '../customer-mysql.js';
import ApiError from '../../utils/ApiError.js';
import logger from '../../config/logger.js';

let active = 0;
export async function openPostgresCustomer({
  host,
  port,
  user,
  password,
  database,
}) {
  const address = await resolveTarget(host, port);
  if (active >= 10)
    throw new ApiError(503, 'Database connection limit reached.');
  const plaintext =
    ipaddr.process(address).range() !== 'unicast' &&
    process.env.CUSTOMER_DB_ALLOW_LOCAL_PLAINTEXT === 'true';
  const client = new pg.Client({
    host: address,
    port,
    user,
    password,
    database,
    ssl: plaintext
      ? false
      : {
          rejectUnauthorized: true,
          servername: host === address ? undefined : host,
        },
    connectionTimeoutMillis: 5000,
    query_timeout: 8000,
    statement_timeout: 6000,
    options: '-c default_transaction_read_only=on -c search_path=public',
  });
  active++;
  client.once('end', () => {
    active--;
  });
  client.on('error', (error) =>
    logger.warn(
      { errorCode: error.code },
      'PostgreSQL customer connection closed'
    )
  );
  try {
    await client.connect();
    return client;
  } catch (error) {
    await client.end();
    throw error;
  }
}

// Restrict discovery to public until multi-schema navigation is supported.
export async function discoverPostgres(client) {
  const { rows } = await client.query(`
    SELECT c.oid, c.relname AS name, c.relkind AS kind,
      NULLIF(c.reltuples,-1) AS estimate, pg_table_size(c.oid) AS bytes,
      pg_indexes_size(c.oid) AS index_bytes
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p','v')
      AND has_table_privilege(c.oid,'SELECT') ORDER BY c.relname`);
  const objects = [];
  for (const row of rows) {
    const { rows: columns } = await client.query(
      `
      SELECT attname AS "columnName", format_type(atttypid,atttypmod) AS "dataType",
        attnum AS position, NOT attnotnull AS "isNullable", attidentity<>'' AS "isAutoIncrement"
      FROM pg_catalog.pg_attribute WHERE attrelid=$1 AND attnum>0 AND NOT attisdropped ORDER BY attnum`,
      [row.oid]
    );
    const { rows: indexes } = await client.query(
      `
      SELECT i.relname AS "indexName", x.indisunique AS "isUnique", x.indisprimary AS "isPrimary",
        x.indisvalid AS "isVisible", x.indnatts>x.indnkeyatts AS "hasIncludedColumns",
        CASE WHEN x.indpred IS NULL THEN upper(am.amname) ELSE 'PARTIAL' END AS "indexType",
        json_agg(json_build_object('position',k.pos,'columnName',a.attname,
          'expression',CASE WHEN k.num=0 THEN pg_get_indexdef(i.oid,k.pos::int,true) END,
          'sortDirection',CASE WHEN (x.indoption[k.pos::int-1]&1)=1 THEN 'DESC' ELSE 'ASC' END)
          ORDER BY k.pos) AS columns
      FROM pg_catalog.pg_index x JOIN pg_catalog.pg_class i ON i.oid=x.indexrelid
      JOIN pg_catalog.pg_am am ON am.oid=i.relam
      CROSS JOIN LATERAL unnest(x.indkey) WITH ORDINALITY k(num,pos)
      LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid=x.indrelid AND a.attnum=k.num
      WHERE x.indrelid=$1 AND k.pos<=x.indnkeyatts
      GROUP BY i.oid,i.relname,x.indisunique,x.indisprimary,x.indisvalid,x.indnatts,x.indnkeyatts,am.amname,(x.indpred IS NULL)
      ORDER BY i.relname`,
      [row.oid]
    );
    const primaryKeys =
      indexes
        .find((i) => i.isPrimary)
        ?.columns.map(({ columnName, position }) => ({
          columnName,
          position,
        })) ?? [];
    for (const column of columns)
      column.isPrimaryKey = primaryKeys.some(
        (k) => k.columnName === column.columnName
      );
    const { rows: foreignKeys } = await client.query(
      `
      SELECT c.conname AS "constraintName", a.attname AS "columnName", k.pos::int AS position,
        n.nspname AS "referencedSchema", r.relname AS "referencedTable", b.attname AS "referencedColumn"
      FROM pg_catalog.pg_constraint c JOIN pg_catalog.pg_class r ON r.oid=c.confrelid
      JOIN pg_catalog.pg_namespace n ON n.oid=r.relnamespace
      CROSS JOIN LATERAL unnest(c.conkey,c.confkey) WITH ORDINALITY k(src,dst,pos)
      JOIN pg_catalog.pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.src
      JOIN pg_catalog.pg_attribute b ON b.attrelid=c.confrelid AND b.attnum=k.dst
      WHERE c.conrelid=$1 AND c.contype='f' ORDER BY c.conname,k.pos`,
      [row.oid]
    );
    const view = row.kind === 'v';
    objects.push({
      schema_name: 'public',
      object_name: row.name,
      object_type: view ? 'view' : 'table',
      metadata: {
        engine: 'postgresql',
        columns,
        indexes,
        primaryKeys,
        foreignKeys,
        viewDependencies: [],
        tableDetails: view
          ? null
          : {
              estimatedRows: row.estimate,
              dataLengthBytes: Number(row.bytes),
              indexLengthBytes: Number(row.index_bytes),
            },
      },
    });
  }
  return objects;
}

export async function explainPostgres(client, sql, databaseName) {
  // Extended protocol enforces one statement. Never use EXPLAIN ANALYZE.
  const { rows } = await client.query({
    text: 'EXPLAIN (FORMAT JSON) ' + sql,
    queryMode: 'extended',
  });
  const tableAccesses = [];
  const findings = [];
  function visit(node) {
    if (node['Relation Name']) {
      const tableName = node['Relation Name'];
      const accessType = node['Node Type'];
      tableAccesses.push({
        tableName,
        accessType,
        chosenKey: node['Index Name'] ?? null,
        estimatedRows: node['Plan Rows'],
      });
      if (accessType === 'Seq Scan')
        findings.push({
          type: 'sequential_scan',
          tableName,
          severity: 'info',
          message:
            'Check filter selectivity and table size before considering an index.',
        });
    }
    for (const child of node.Plans ?? []) visit(child);
  }
  visit(rows[0]['QUERY PLAN'][0].Plan);
  return {
    databaseEngine: 'postgresql',
    databaseName,
    analysisMethod: 'EXPLAIN (FORMAT JSON)',
    queryExecuted: false,
    executionPlan: {
      tableCount: tableAccesses.length,
      tableAccesses,
      findingCount: findings.length,
      findings,
    },
    indexRecommendations: {
      candidateCount: 0,
      recommendedCount: 0,
      candidates: [],
    },
    limitations: [
      'PostgreSQL plan estimates only. Index scoring is available for MySQL.',
    ],
  };
}
