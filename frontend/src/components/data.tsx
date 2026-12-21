import type { ReactNode } from 'react';
import { AlertTriangle, DatabaseZap, LoaderCircle, RefreshCw, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge, Button, Card } from './ui';
import { IconTile, type IconTone } from './IconTile';
import { useWorkspace } from '../workspace';
import type { Finding } from '../api';

export const number = (value: number | string | null | undefined) =>
  value == null ? '—' : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
export const date = (value?: string | null) => value ? new Date(value).toLocaleString() : '—';
export const label = (value: string) => value.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'An unexpected error occurred.';

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' | 'success' }) {
  return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}</div>;
}
export function Loading({ message = 'Loading…' }: { message?: string }) {
  return <div className="loading-state" role="status"><LoaderCircle size={19} className="spinner"/>{message}</div>;
}
export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return <Card className="state-card"><IconTile icon={AlertTriangle} tone="amber" size="lg"/><h2>Unable to load data</h2><p>{errorMessage(error)}</p>{retry && <Button variant="secondary" onClick={retry}><RefreshCw size={14}/> Retry</Button>}</Card>;
}
export function Empty({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <Card className="state-card"><IconTile icon={DatabaseZap} tone="green" size="lg"/><h2>{title}</h2><p>{description}</p>{action}</Card>;
}
export function DatabaseRequired({ children }: { children: ReactNode }) {
  const { projects, project, connections, connection } = useWorkspace();
  if (projects.isPending || (project && connections.isPending)) return <Loading message="Loading workspace…"/>;
  if (projects.error) return <ErrorState error={projects.error} retry={() => void projects.refetch()}/>;
  if (connections.error) return <ErrorState error={connections.error} retry={() => void connections.refetch()}/>;
  if (!project) return <Empty title="Create your first project" description="Organize database connections in a project to start analyzing them." action={<Link className="button button-primary" to="/projects">Create project</Link>}/>;
  if (!connection) return <Empty title="Connect a database" description="Select or save a database connection for this project to view its intelligence." action={<Link className="button button-primary" to="/connections">Add connection</Link>}/>;
  return <>{children}</>;
}

export function DataTable<T>({ rows, columns, rowKey, empty = 'No results to display.' }: {
  rows: T[]; columns: { title: string; render: (row: T) => ReactNode; numeric?: boolean }[];
  rowKey: (row: T, index: number) => string | number; empty?: string;
}) {
  return <div className="table-scroll">
    <table className="data-table live-table">
      <thead><tr>{columns.map((column, i) => <th key={i} scope="col" className={column.numeric ? 'numeric' : undefined}>{column.title}</th>)}</tr></thead>
      <tbody>{rows.length ? rows.map((row, i) => <tr key={rowKey(row, i)}>{columns.map((column, j) => <td key={j} className={column.numeric ? 'numeric' : undefined}>{column.render(row)}</td>)}</tr>) : <tr><td colSpan={columns.length} className="table-empty">{empty}</td></tr>}</tbody>
    </table>
  </div>;
}

export function StatGrid({ items }: { items: { label: string; value: ReactNode; detail?: string; icon: LucideIcon; iconTone: IconTone }[] }) {
  return <div className="live-stats">{items.map(item => <Card key={item.label} className="live-stat">
    <IconTile icon={item.icon} tone={item.iconTone}/>
    <div className="live-stat-copy"><span>{item.label}</span><strong>{item.value}</strong>{item.detail && <small>{item.detail}</small>}</div>
  </Card>)}</div>;
}
export function Limitations({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return <details className="limitations"><summary>Analysis limitations</summary><ul>{items.map((item, i) => <li key={i}>{item}</li>)}</ul></details>;
}
export function Findings({ items, empty = 'No findings returned for the available data.' }: { items: Finding[]; empty?: string }) {
  return items.length ? <div className="report-findings">{items.map((finding, i) => {
    const tone = finding.priority === 3 || finding.severity === 'critical' ? 'danger' : finding.priority === 2 || finding.severity === 'warning' ? 'warning' : 'neutral';
    const context = [finding.schemaName, finding.tableName, finding.indexName ?? finding.constraintName].filter(Boolean).join(' · ');
    return <div className="report-finding" key={i}><IconTile icon={AlertTriangle} tone={tone === 'danger' ? 'rose' : tone === 'warning' ? 'amber' : 'blue'}/><div><strong>{label(finding.type)}</strong>{context && <span className="muted">{context}</span>}{finding.message && <p>{finding.message}</p>}{finding.recommendation && <p>{finding.recommendation}</p>}{finding.fingerprint && <code className="break-code">{finding.fingerprint}</code>}{finding.observedTimePercent != null && <p>{finding.observedTimePercent}% of observed time</p>}</div><Badge tone={tone}>{finding.priority != null ? ['','Low','Medium','High'][finding.priority] ?? finding.priority : finding.severity ?? 'Info'}</Badge></div>;
  })}</div> : <p className="muted empty-inline">{empty}</p>;
}
export function JsonDetails({ value, title = 'Raw evidence' }: { value: unknown; title?: string }) {
  return <details className="limitations"><summary>{title}</summary><pre className="code-block">{JSON.stringify(value, null, 2)}</pre></details>;
}
