import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizationReport } from '../src/services/optimization.service.js';

test('missing evidence never produces a perfect score', () => {
  assert.equal(optimizationReport([], [], []).health.score, null);
});

test('prioritize expensive digests, preserve unique indexes and compare snapshots', () => {
  const table = {
    object_name: 'orders',
    object_type: 'table',
    metadata: {
      primaryKeys: [],
      indexes: [
        {
          indexName: 'uq',
          isUnique: true,
          isVisible: true,
          columns: [{ columnName: 'id', position: 1 }],
        },
      ],
    },
  };
  const snapshots = [30, 10].map((estimatedRows) => ({
    schema_metadata: [
      { object_name: 'orders', metadata: { tableDetails: { estimatedRows } } },
    ],
  }));
  const samples = [1, 2].map((n) => ({
    captured_at: new Date(n * 1000),
    counters: {
      queries: [
        {
          fingerprint: 'abc',
          executions: n,
          elapsedPs: 2e12 * n,
          noIndex: n,
          examined: n,
        },
      ],
      indexes: [{ tableName: 'orders', indexName: 'uq', reads: 0 }],
    },
  }));
  const report = optimizationReport([table], snapshots, samples);
  assert.deepEqual(
    report.findings.map((f) => f.type),
    ['unindexed_executions', 'missing_primary_key']
  );
  assert.equal(report.findings[0].observedTimePercent, 100);
  assert.equal(report.tableGrowth[0].estimatedRowChange, 20);
  assert.equal(report.health.score, 0);
});
