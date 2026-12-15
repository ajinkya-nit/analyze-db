const round = (n) => Math.round(n * 1000) / 1000;
const key = (row) => JSON.stringify([row.tableName, row.indexName]);

function difference(before, after) {
  const previous = new Map(
    before.counters.queries.map((q) => [q.fingerprint, q])
  );
  const queries = [];
  let missingBaseline = 0;
  for (const query of after.counters.queries) {
    const base = previous.get(query.fingerprint);
    if (!base || base.since !== query.since) {
      missingBaseline++;
      continue;
    }
    const delta = (field) => BigInt(query[field]) - BigInt(base[field]);
    const counters = ['executions', 'elapsedPs', 'examined', 'noIndex'].map(
      delta
    );
    if (counters.some((n) => n < 0n)) {
      missingBaseline++;
      continue;
    }
    const [executions, elapsedPs, rowsExamined, noIndex] = counters.map(Number);
    if (executions)
      queries.push({
        fingerprint: query.fingerprint,
        executions,
        totalMs: elapsedPs / 1e9,
        rowsExamined,
        noIndex,
      });
  }
  return {
    start: before.captured_at,
    end: after.captured_at,
    queries,
    missingBaseline,
  };
}

function summarize(rows) {
  const totals = new Map();
  for (const row of rows) {
    const total = totals.get(row.fingerprint) ?? {
      fingerprint: row.fingerprint,
      executions: 0,
      totalMs: 0,
      rowsExamined: 0,
      noIndex: 0,
    };
    for (const field of ['executions', 'totalMs', 'rowsExamined', 'noIndex'])
      total[field] += row[field];
    totals.set(row.fingerprint, total);
  }
  return [...totals.values()]
    .map((q) => ({
      ...q,
      totalMs: round(q.totalMs),
      averageMs: round(q.totalMs / q.executions),
      repeated: q.executions > 1,
      slow: q.totalMs / q.executions >= 1000,
    }))
    .sort((a, b) => b.totalMs - a.totalMs);
}

function indexUsage(samples) {
  if (samples.length < 2 || samples.some((s) => !s.counters.indexes))
    return null;
  const maps = samples.map(
    (s) => new Map(s.counters.indexes.map((r) => [key(r), BigInt(r.reads)]))
  );
  return samples.at(-1).counters.indexes.flatMap((row) => {
    const values = maps.map((m) => m.get(key(row)));
    if (values.some((v, i) => v == null || (i && v < values[i - 1]))) return [];
    return [
      {
        tableName: row.tableName,
        indexName: row.indexName,
        reads: Number(values.at(-1) - values[0]),
      },
    ];
  });
}

export function buildWorkload(samples, fingerprint) {
  const intervals = samples.slice(1).map((s, i) => difference(samples[i], s));
  const selected = intervals.map((interval) =>
    interval.queries.filter(
      (q) => !fingerprint || q.fingerprint === fingerprint
    )
  );
  const queries = summarize(selected.flat());
  const history = intervals.map(({ start, end, missingBaseline }, i) => {
    const executions = selected[i].reduce((sum, q) => sum + q.executions, 0);
    const totalMs = selected[i].reduce((sum, q) => sum + q.totalMs, 0);
    const seconds = (new Date(end) - new Date(start)) / 1000;
    return {
      start,
      end,
      missingBaseline,
      executions,
      totalMs: round(totalMs),
      averageMs: executions ? round(totalMs / executions) : null,
      executionsPerSecond: seconds > 0 ? round(executions / seconds) : null,
    };
  });
  return {
    sampleCount: samples.length,
    needsBaseline: samples.length < 2,
    truncated: samples.some((s) => s.counters.truncated),
    history,
    queries,
    indexUsage: indexUsage(samples),
    limitations: [
      'Only matching monotonic counters from adjacent captures are counted. New or reset digests need a baseline.',
      'Slow means an average of at least 1000 ms. A digest may cover many parameter values.',
      'Disabled instrumentation, counter resets and sampling limits can hide activity.',
    ],
  };
}
