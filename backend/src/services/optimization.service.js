import { analyzeSchemaIndexes } from './index-analysis.service.js';
import { buildWorkload } from './workload.service.js';

function growth(snapshots) {
  if (snapshots.length < 2) return [];
  const [latest, earlier] = snapshots;
  const prior = new Map(
    earlier.schema_metadata.map((t) => [t.object_name, t.metadata.tableDetails])
  );
  return latest.schema_metadata.flatMap((t) => {
    const now = t.metadata.tableDetails;
    const then = prior.get(t.object_name);
    if (!then || !now) return [];
    const delta = (field) =>
      now[field] == null || then[field] == null
        ? null
        : now[field] - then[field];
    return [
      {
        tableName: t.object_name,
        estimatedRowChange: delta('estimatedRows'),
        dataBytesChange: delta('dataLengthBytes'),
        indexBytesChange: delta('indexLengthBytes'),
      },
    ];
  });
}

export function optimizationReport(schema, snapshots, samples) {
  const workload = buildWorkload(samples);
  const indexes = analyzeSchemaIndexes(schema);
  const findings = indexes.findings.map((f) => ({
    ...f,
    priority: f.severity === 'warning' ? 2 : 1,
  }));
  const tables = schema.filter((t) => t.object_type === 'table');
  for (const table of tables) {
    if (!table.metadata.primaryKeys?.length)
      findings.push({
        type: 'missing_primary_key',
        tableName: table.object_name,
        priority: 2,
        recommendation:
          'Review candidate keys and uniqueness before declaring a primary key.',
      });
  }
  for (const usage of workload.indexUsage ?? []) {
    const table = tables.find((t) => t.object_name === usage.tableName);
    const index = table?.metadata.indexes?.find(
      (i) => i.indexName === usage.indexName
    );
    if (
      !index ||
      index.isPrimary ||
      index.isUnique ||
      !index.isVisible ||
      usage.reads
    )
      continue;
    findings.push({
      type: 'no_observed_reads',
      ...usage,
      priority: 1,
      recommendation:
        'Check instrumentation, infrequent jobs and foreign keys before considering any change.',
    });
  }

  const totalMs = workload.queries.reduce((sum, q) => sum + q.totalMs, 0);
  for (const q of workload.queries) {
    const share = totalMs ? Math.round((100 * q.totalMs) / totalMs) : 0;
    if (!q.slow && !q.noIndex && share < 20) continue;
    findings.push({
      type: q.noIndex ? 'unindexed_executions' : 'expensive_digest',
      priority: q.slow || (share >= 20 && q.repeated) ? 3 : 2,
      ...q,
      observedTimePercent: share,
      recommendation:
        'Locate this digest in MySQL and analyze a representative SELECT with EXPLAIN before choosing an index.',
    });
  }
  findings.sort(
    (a, b) => b.priority - a.priority || (b.totalMs ?? 0) - (a.totalMs ?? 0)
  );
  const affected = new Set(
    findings
      .filter((f) => f.tableName && f.priority >= 2)
      .map((f) => f.tableName)
  );
  const slowMs = workload.queries
    .filter((q) => q.slow)
    .reduce((sum, q) => sum + q.totalMs, 0);
  const schemaScore = tables.length
    ? Math.round(100 * (1 - affected.size / tables.length))
    : null;
  const workloadScore = totalMs
    ? Math.round(100 * (1 - slowMs / totalMs))
    : null;
  const scores = [schemaScore, workloadScore].filter((v) => v != null);
  return {
    advisoryOnly: true,
    health: {
      score: scores.length
        ? Math.round(scores.reduce((a, b) => a + b) / scores.length)
        : null,
      schemaScore,
      workloadScore,
      method:
        'Mean of available percentages of tables without structural warnings and observed time outside slow digests.',
    },
    findings,
    indexCounts: indexes.counts,
    growthWindow: snapshots.map((s) => s.created_at).reverse(),
    tableGrowth: growth(snapshots),
    sampleCount: workload.sampleCount,
    history: workload.history,
    usageAvailable: workload.indexUsage != null,
    truncated: workload.truncated,
    limitations: [
      ...workload.limitations,
      'Time share is observed cost, not predicted savings. Table sizes are estimates. Zero reads cannot establish that an index is unused.',
    ],
  };
}
