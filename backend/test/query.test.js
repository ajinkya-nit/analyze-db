import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAdvancedQuery } from '../src/services/advanced-query-intelligence.service.js';
import { validateQueryPerformanceRequest } from '../src/validators/query-performance.validator.js';

export const metadata = ['orders', 'items'].map((object_name) => ({
  object_type: 'table',
  object_name,
  schema_name: 'shop',
  metadata: {
    columns: ['id', 'status', 'created_at', object_name + '_id'].map(
      (columnName) => ({ columnName })
    ),
    tableDetails: { estimatedRows: 20000 },
    indexes: [],
  },
}));

test('resolve unqualified predicates and ordering on aliases', () => {
  const a = analyzeAdvancedQuery(
    "SELECT * FROM orders o WHERE status = 'paid' ORDER BY created_at DESC",
    metadata
  );
  assert.equal(a.tables[0].predicates[0].value, 'paid');
  assert.equal(a.tables[0].ordering[0].direction, 'DESC');
  assert.equal(
    a.queryFingerprint,
    analyzeAdvancedQuery(
      "SELECT * FROM orders o WHERE status = 'void' ORDER BY created_at DESC",
      metadata
    ).queryFingerprint
  );
});

test('join keys are separate from filters and ambiguous columns are skipped', () => {
  const a = analyzeAdvancedQuery(
    'SELECT * FROM orders o JOIN items i ON o.id=i.items_id WHERE id=1 AND orders_id=2',
    metadata
  );
  assert.equal(a.queryComplexity.joinColumnCount, 2);
  assert.deepEqual(
    a.tables.map((t) => t.predicates.length),
    [1, 0]
  );
});

test('reject writes, invalid SQL, variables, locks and multiple statements', () => {
  const validate = (sql) => validateQueryPerformanceRequest({ body: { sql } });
  for (const sql of [
    'DELETE FROM t',
    'SELECT * FROM',
    'SELECT @v',
    'SELECT 1; SELECT 2',
    'SELECT 1 FOR UPDATE',
    'SELECT SLEEP(1)',
    'SELECT 1 /* comment */',
  ]) {
    assert.ok(validate(sql).length, sql);
  }
  assert.deepEqual(validate('WITH t AS (SELECT 1 AS id) SELECT * FROM t'), []);
  assert.deepEqual(validate("SELECT 'DELETE; @'"), []);
});

import { generateIndexCandidates } from '../src/services/index-candidate.service.js';
import { scoreIndexCandidates } from '../src/services/index-scoring.service.js';
import { analyzeQueryExecutionPlan } from '../src/services/query-plan-analysis.service.js';

function candidate(rows, indexes = [], access = {}) {
  const tables = structuredClone(metadata);
  Object.assign(tables[0].metadata, {
    tableDetails: { estimatedRows: rows },
    indexes,
    columnStatistics: [
      {
        columnName: 'status',
        histogram: {
          status: 'available',
          histogramType: 'singleton',
          samplingRate: 1,
          buckets: [
            [1, 0.01],
            [2, 1],
          ],
        },
      },
    ],
  });
  const advancedAnalysis = analyzeAdvancedQuery(
    'SELECT * FROM orders o WHERE created_at > 5 AND status=1 ORDER BY created_at DESC',
    tables
  );
  const executionPlan = analyzeQueryExecutionPlan({
    query_block: { table: { table_name: 'o', access_type: 'ALL', ...access } },
  });
  return scoreIndexCandidates(
    generateIndexCandidates({
      advancedAnalysis,
      schemaMetadata: tables,
      executionPlan,
    })
  )[0];
}

test('combine histogram evidence with scan and sort direction', () => {
  const result = candidate(200000);
  assert.deepEqual(result.columns, ['status', 'created_at']);
  assert.equal(result.columnDetails[0].selectivity.selectivity, 0.01);
  assert.match(result.suggestedSql, /created_at. DESC/);
  assert.equal(result.confidence, 'high');
});

test('suppress DDL for small tables, efficient lookups and covered indexes', () => {
  const index = {
    indexType: 'BTREE',
    indexName: 'existing',
    columns: [
      { columnName: 'status', position: 1 },
      { columnName: 'created_at', position: 2 },
    ],
  };
  for (const result of [
    candidate(4),
    candidate(10000, [index]),
    candidate(10000, [], { access_type: 'eq_ref', key: 'PRIMARY' }),
  ]) {
    assert.equal(result.isRecommendedForReview, false);
    assert.equal(result.suggestedSql, null);
  }
  assert.equal(
    candidate(10000, [], { possible_keys: ['old'] }).confidence,
    'low'
  );
});

test('existing equality prefixes may be reordered and followed by an unrelated prefix part', () => {
  const tables = structuredClone(metadata);
  tables[0].metadata.indexes = [
    {
      indexName: 'covered',
      indexType: 'BTREE',
      columns: [
        { position: 1, columnName: 'id' },
        { position: 2, columnName: 'status' },
        { position: 3, columnName: 'created_at', prefixLength: 5 },
      ],
    },
  ];
  const advancedAnalysis = analyzeAdvancedQuery(
    'SELECT * FROM orders WHERE status=1 AND id=2',
    tables
  );
  const [candidate] = generateIndexCandidates({
    advancedAnalysis,
    schemaMetadata: tables,
  });
  assert.equal(candidate.existingIndexCoverage.status, 'fully_covered');
});

test('encoded histograms and missing plans do not produce confident DDL', () => {
  const tables = structuredClone(metadata);
  tables[0].metadata.columnStatistics = [
    {
      columnName: 'status',
      histogram: {
        status: 'available',
        histogramType: 'singleton',
        samplingRate: 1,
        buckets: [['base64:type254:QQ==', 1]],
      },
    },
  ];
  const advancedAnalysis = analyzeAdvancedQuery(
    "SELECT * FROM orders WHERE status='A'",
    tables
  );
  const [candidate] = scoreIndexCandidates(
    generateIndexCandidates({ advancedAnalysis, schemaMetadata: tables })
  );
  assert.equal(candidate.columnDetails[0].selectivity.selectivity, null);
  assert.equal(candidate.suggestedSql, null);
});
