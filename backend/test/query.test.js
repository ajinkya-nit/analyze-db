import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAdvancedQuery } from '../src/services/advanced-query-intelligence.service.js';
import { validateQueryPerformanceRequest } from '../src/validators/query-performance.validator.js';

export const metadata = ['orders', 'items'].map(object_name => ({
  object_type: 'table', object_name, schema_name: 'shop',
  metadata: { columns: ['id','status','created_at',object_name + '_id'].map(columnName => ({columnName})),
    tableDetails: { estimatedRows: 20000 }, indexes: [] }
}));

test('resolve unqualified predicates and ordering on aliases', () => {
  const a = analyzeAdvancedQuery("SELECT * FROM orders o WHERE status = 'paid' ORDER BY created_at DESC", metadata);
  assert.equal(a.tables[0].predicates[0].value, 'paid');
  assert.equal(a.tables[0].ordering[0].direction, 'DESC');
  assert.equal(a.queryFingerprint, analyzeAdvancedQuery("SELECT * FROM orders o WHERE status = 'void' ORDER BY created_at DESC", metadata).queryFingerprint);
});

test('join keys are separate from filters and ambiguous columns are skipped', () => {
  const a = analyzeAdvancedQuery('SELECT * FROM orders o JOIN items i ON o.id=i.items_id WHERE id=1 AND orders_id=2', metadata);
  assert.equal(a.queryComplexity.joinColumnCount, 2);
  assert.deepEqual(a.tables.map(t => t.predicates.length), [1,0]);
});

test('reject writes, invalid SQL, variables, locks and multiple statements', () => {
  const validate = sql => validateQueryPerformanceRequest({body:{sql}});
  for (const sql of ['DELETE FROM t','SELECT * FROM','SELECT @v', 'SELECT 1; SELECT 2','SELECT 1 FOR UPDATE','SELECT SLEEP(1)','SELECT 1 /* comment */']) {
    assert.ok(validate(sql).length, sql);
  }
  assert.deepEqual(validate("WITH t AS (SELECT 1 AS id) SELECT * FROM t"), []);
  assert.deepEqual(validate("SELECT 'DELETE; @'"), []);
});
