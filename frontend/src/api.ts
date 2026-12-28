export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const apiBase = String(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${apiBase}/api${path}`, {
    ...options,
    credentials: 'include',
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  }).catch(error => {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'Could not reach the AnalyzeDB backend. Check that it is running.');
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false || body == null) {
    if (response.status === 401 && path !== '/me' && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('adb:session-expired'));
    }
    const detail = Array.isArray(body?.errors) ? body.errors.filter((item: unknown) => typeof item === 'string').join(' ') : '';
    throw new ApiError(response.status, [body?.message ?? `Request failed (HTTP ${response.status}).`, detail].filter(Boolean).join(' '));
  }
  return body as T;
}

export async function getData<T>(path: string, options: RequestInit = {}) {
  return (await request<{ data: T }>(path, options)).data;
}

export function json(method: 'POST' | 'PATCH' | 'DELETE', body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

export type User = { id: string; name: string; email: string };
export async function getSession(signal?: AbortSignal): Promise<User | null> {
  try {
    return (await request<{ user: User }>('/me', { signal })).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export type Project = { id: string; name: string; description: string | null; created_at?: string };
export type Connection = {
  id: string; project_id: string; name: string; engine: 'mysql' | 'postgresql';
  host: string; port: number; database_name: string; username: string;
  connection_status: string; last_tested_at: string | null;
  allow_index_creation: boolean;
};

export type QueryResult = {
  historyId?: string | null;
  columns: string[]; rows: (string | number | boolean | null)[][];
  returnedRows: number; truncated: boolean; maxRows: number; durationMs: number; cellPreviewLimit: number;
};
export type IndexOperation = {
  id: string; table_name: string; index_name: string; index_sql: string;
  status: 'running' | 'applied' | 'failed' | 'unknown';
  message: string | null; started_at: string; finished_at: string | null;
};
export type IndexApplyResult = { operation: IndexOperation; schemaRefreshed: boolean; replayed: boolean };

export type Column = {
  columnName: string; dataType: string; columnType?: string; isNullable?: boolean;
  isPrimaryKey?: boolean; isAutoIncrement?: boolean; defaultValue?: unknown; position: number;
};
export type IndexPart = { columnName: string | null; expression?: string | null; position: number; sortDirection?: string; cardinality?: number | null; prefixLength?: number | null };
export type Index = { indexName: string; indexType: string; isPrimary?: boolean; isUnique?: boolean; isVisible?: boolean; columns: IndexPart[] };
export type ForeignKey = { constraintName: string; columnName: string; referencedSchema: string; referencedTable: string; referencedColumn: string; position: number };
export type SchemaObject = {
  id: string; schema_name: string; object_name: string; object_type: 'table' | 'view'; last_refreshed_at?: string;
  metadata: {
    columns?: Column[]; indexes?: Index[]; foreignKeys?: ForeignKey[];
    primaryKeys?: { columnName: string }[];
    columnStatistics?: Record<string, unknown>[];
    tableDetails?: { estimatedRows?: number | null; dataLengthBytes?: number; indexLengthBytes?: number } | null;
    viewDetails?: Record<string, unknown> | null;
  };
};
export type SchemaSummary = { objectCount: number; tableCount: number; viewCount: number; columnCount: number; indexCount: number; relationshipCount: number; insights: Finding[] };
export type Finding = {
  type: string; severity?: string; priority?: number; message?: string; recommendation?: string;
  schemaName?: string; tableName?: string; indexName?: string; relatedIndexName?: string; constraintName?: string;
  fingerprint?: string; totalMs?: number; observedTimePercent?: number;
};
export type WorkloadInterval = { start: string; end: string; executions: number; totalMs: number; averageMs: number | null; missingBaseline: number; executionsPerSecond: number | null };
export type Workload = {
  sampleCount: number; needsBaseline: boolean; truncated: boolean; history: WorkloadInterval[];
  queries: { fingerprint: string; executions: number; totalMs: number; averageMs: number; rowsExamined: number; noIndex: number; repeated: boolean; slow: boolean }[];
  indexUsage: { tableName: string; indexName: string; reads: number }[] | null; limitations: string[];
};
export type Optimization = {
  health: { score: number | null; schemaScore: number | null; workloadScore: number | null; method: string };
  findings: Finding[]; indexCounts: Record<string, number>; growthWindow: string[];
  tableGrowth: { tableName: string; estimatedRowChange: number | null; dataBytesChange: number | null; indexBytesChange: number | null }[];
  sampleCount: number; history: WorkloadInterval[]; usageAvailable: boolean; truncated: boolean; limitations: string[];
};
export type PlanAccess = { tableName: string; accessType: string; chosenKey?: string | null; possibleKeys?: string[]; estimatedRows?: number | null; filteredPercentage?: number | null; estimatedRowsProduced?: number | null };
export type Candidate = {
  tableName: string; schemaName: string; indexName: string; columns: string[]; directions?: string[];
  score: number; confidence: string; isRecommendedForReview: boolean; suggestedSql: string | null;
  existingIndexCoverage?: { status: string; indexName?: string | null };
  optimizerEvidence?: { accessType?: string; chosenKey?: string | null };
  columnDetails?: { columnName: string; predicateType: string; selectivity?: { selectivity: number | null; confidence: string; source: string; estimatedMatchingRows: number | null } | null }[];
  scoreBreakdown?: Record<string, { score: number; reason: string }>;
  reasons?: string[]; warnings?: string[]; limitations?: string[];
};
export type Analysis = {
  historyId?: string | null;
  databaseEngine: string; databaseName: string; analysisMethod: string; queryExecuted: boolean;
  executionPlan: { tableCount: number; tableAccesses: PlanAccess[]; findingCount: number; findings: Finding[]; limitations?: string[]; operations?: { usesTemporaryTable: boolean; usesFilesort: boolean } };
  advancedIntelligence?: { queryFingerprint: string; findings: Finding[]; limitations: string[] };
  indexRecommendations: { candidateCount: number; recommendedCount: number; candidates: Candidate[] };
  limitations?: string[];
};
export type QueryObservation = {
  id: string; query_id: string; captured_at: string;
  summary: { kind: 'plan'; tables: PlanAccess[] } |
    { kind: 'execution'; durationMs: number; returnedRows: number; truncated: boolean };
};
export type Snapshot = { id: string; snapshot_number: number | string; object_count: number | string; created_at: string };
export type ChangeReport = { hasChanges: boolean; totalChanges: number; counts: Record<string, number>; objects: { added: Record<string, unknown>[]; removed: Record<string, unknown>[]; modified: Record<string, unknown>[] } };
export type IndexReport = { tableCount: number; indexCount: number; findingCount: number; counts: Record<string, number>; findings: Finding[]; tables: { schemaName: string; tableName: string; indexCount: number; foreignKeyCount: number; findings: Finding[] }[]; limitations: string[] };
export type RelationshipReport = { nodes: { id: string; tableName?: string; objectName?: string; schemaName?: string; objectType?: string }[]; edges: { source: string; target: string; constraintName: string; columns: { sourceColumn: string; targetColumn: string }[] }[]; viewDependencyEdges: { source: string; target: string }[]; statistics: { nodeCount: number; relationshipCount: number; isolatedNodeCount: number; viewDependencyCount: number } };
