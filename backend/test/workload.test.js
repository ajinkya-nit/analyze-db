import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorkload } from '../src/services/workload.service.js';

function sample(n) {
  return {
    captured_at: new Date(n * 1000),
    counters: {
      queries: [
        {
          fingerprint: 'a',
          executions: String(n),
          elapsedPs: String(1000000000000000000n + BigInt(n) * 2000000000000n),
          examined: String(n * 10),
          noIndex: '0',
          since: 'same',
        },
      ],
      indexes: [{ tableName: 'users', indexName: 'ix', reads: String(n) }],
    },
  };
}

test('subtract exact cumulative counters and aggregate intervals once', () => {
  const result = buildWorkload([sample(1), sample(2), sample(4)]);
  assert.equal(result.queries[0].totalMs, 6000);
  assert.equal(result.queries[0].executions, 3);
  assert.equal(result.queries[0].slow, true);
  assert.equal(result.history[1].executionsPerSecond, 1);
  assert.equal(result.indexUsage[0].reads, 3);
  assert.equal(buildWorkload([sample(1)]).needsBaseline, true);
});

test('exclude resets, missing baselines and unrelated queries', () => {
  assert.deepEqual(buildWorkload([sample(3), sample(1)]).queries, []);
  assert.deepEqual(buildWorkload([sample(1), sample(2)], 'b').queries, []);
  const reset = sample(5);
  reset.counters.queries[0].since = 'new';
  assert.equal(buildWorkload([sample(1), reset]).history[0].missingBaseline, 1);
});
