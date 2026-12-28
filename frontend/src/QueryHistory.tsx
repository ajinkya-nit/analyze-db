import { useState } from 'react';
import { History } from 'lucide-react';
import type { PlanAccess, QueryObservation } from './api';
import { useDatabaseQuery, useWorkspace } from './workspace';
import { Button, Card, SectionHeader } from './components/ui';
import { DataTable, ErrorState, Loading, Notice, date, number } from './components/data';

function access(table?: PlanAccess) {
  if (!table) return '—';
  return [table.accessType, table.chosenKey, `${number(table.estimatedRows)} est. rows`].filter(Boolean).join(' · ');
}

function PlanComparison({ current, previous }: { current: PlanAccess[]; previous: PlanAccess[] }) {
  const names = [...new Set([...current, ...previous].map(table => table.tableName))];
  const rows = names.map(name => {
    const before = previous.filter(table => table.tableName === name);
    const after = current.filter(table => table.tableName === name);
    const oldRows = before[0]?.estimatedRows;
    const newRows = after[0]?.estimatedRows;
    const comparable = before.length === 1 && after.length === 1 && oldRows != null && oldRows > 0 && newRows != null;
    return { name, before, after, change: comparable ? (newRows - oldRows) / oldRows * 100 : null };
  });
  return <>
    <DataTable rows={rows} rowKey={row => row.name} columns={[
      { title: 'Table', render: row => <code>{row.name}</code> },
      { title: 'Previous plan', render: row => row.before.map(access).join(' / ') || '—' },
      { title: 'Selected plan', render: row => row.after.map(access).join(' / ') || '—' },
      { title: 'Estimated row change', numeric: true, render: row => row.change == null ? '—' : `${row.change > 0 ? '+' : ''}${number(row.change)}%` },
    ]}/>
    <p className="muted">Row changes compare optimizer estimates for matching table accesses. Use Run SELECT to measure elapsed time.</p>
  </>;
}

export function QueryHistory() {
  const { analysis } = useWorkspace();
  const history = useDatabaseQuery<QueryObservation[]>('/query-performance/history');
  const [selected, setSelected] = useState<string>();
  const entries = history.data ?? [];
  const current = entries.find(entry => entry.id === (selected ?? analysis?.result.historyId)) ?? entries[0];
  const previous = entries.slice(entries.indexOf(current) + 1).find(entry =>
    entry.query_id === current.query_id && entry.summary.kind === current.summary.kind);
  return <Card className="spaced-card">
    <SectionHeader title="Query history" subtitle="Latest 100 analyses and runs for this connection" icon={History} iconTone="blue"
      action={<Button variant="secondary" onClick={() => void history.refetch()}>Refresh</Button>}/>
    {history.isPending ? <Loading/> : history.error ? <ErrorState error={history.error} retry={() => void history.refetch()}/> : !current ?
      <p className="muted">Run or analyze a SELECT to start tracking performance.</p> : <>
        <label className="compact-field">Compare a recorded query
          <select value={current.id} onChange={event => setSelected(event.target.value)}>
            {entries.map(entry => <option key={entry.id} value={entry.id}>
              {date(entry.captured_at)} · {entry.summary.kind === 'plan' ? 'Plan' : 'Run'} · {entry.query_id.slice(0, 10)}
            </option>)}
          </select>
        </label>
        {previous && <p className="muted">Previous {previous.summary.kind === 'plan' ? 'analysis' : 'run'} · {date(previous.captured_at)}</p>}
        {current.summary.kind === 'plan' ? <PlanComparison current={current.summary.tables} previous={previous?.summary.kind === 'plan' ? previous.summary.tables : []}/> :
          <DataTable rows={previous ? [previous, current] : [current]} rowKey={row => row.id} columns={[
            { title: 'Run', render: row => date(row.captured_at) },
            { title: 'Elapsed', render: row => row.summary.kind === 'execution' && `${number(row.summary.durationMs)} ms` },
            { title: 'Rows returned', render: row => row.summary.kind === 'execution' && `${number(row.summary.returnedRows)}${row.summary.truncated ? ' (limited)' : ''}` },
          ]}/>}
        {!previous && <Notice>Repeat the same statement with the same parameters to compare two observations.</Notice>}
      </>}
  </Card>;
}
