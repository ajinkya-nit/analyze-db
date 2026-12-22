import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, HeartPulse, Layers3, RefreshCw, Clock, Table2, History, AlertTriangle } from 'lucide-react';
import { getData, json, type Optimization, type Workload, type WorkloadInterval } from './api';
import { useDatabaseQuery, useWorkspace } from './workspace';
import { Badge, Button, Card, PageTitle, SectionHeader } from './components/ui';
import { DataTable, Empty, ErrorState, Findings, Limitations, Loading, Notice, StatGrid, date, errorMessage, number } from './components/data';

export function WorkloadChart({ history }: { history: WorkloadInterval[] }) {
  if (!history.length) return <div className="chart-empty"><Activity size={24}/><p>Capture two workload samples to see activity.</p></div>;
  const max = Math.max(1, ...history.map(interval => interval.executions));
  const values = history.slice(-30);
  return <div className="live-chart">
    <div className="live-chart-plot">
      <div className="chart-axis"><span>{number(max)}</span><span>{number(max / 2)}</span><span>0</span></div>
      <div className="chart-bars" role="img" aria-label="Observed query executions between workload samples">
        {values.map((interval, i) => <div className="live-bar-slot" key={i}><div className="live-bar" style={{ height: `${Math.max(interval.executions / max * 100, 1)}%` }} title={`${date(interval.end)} · ${number(interval.executions)} executions`}/></div>)}
      </div>
    </div>
    <div className="live-chart-labels"><span>{date(values[0]?.start)}</span><span>{date(values.at(-1)?.end)}</span></div>
  </div>;
}

export function WorkloadPage() {
  const workspace = useWorkspace();
  const [limit, setLimit] = useState('10');
  const [search, setSearch] = useState('');
  const isMySQL = workspace.connection?.engine === 'mysql';
  const report = useDatabaseQuery<Workload>(`/workload?limit=${limit}`, isMySQL);
  const collection = useMutation({
    mutationFn: () => getData<{ digestCount: number }>(`${workspace.databasePath}/workload/collect`, json('POST', {})),
    onSuccess: () => workspace.refreshDatabase(),
  });
  const data = report.data;
  const filtered = data?.queries.filter(query => query.fingerprint.toLowerCase().includes(search.toLowerCase())) ?? [];
  return <>
    <div className="page-heading"><PageTitle title="Workload analytics" description="Measure query frequency, execution times and index reads between captures." icon={Activity} iconTone="violet"/><Button onClick={() => collection.mutate()} disabled={!isMySQL || collection.isPending}><RefreshCw size={15} className={collection.isPending ? 'spinner' : undefined}/>{collection.isPending ? 'Collecting…' : 'Collect workload'}</Button></div>
    {!isMySQL ? <Empty title="Workload collection is currently MySQL-only" description="Schema discovery and execution-plan analysis remain available for PostgreSQL."/> : <>
      {collection.error && <Notice tone="error">{errorMessage(collection.error)}</Notice>}
      {collection.isSuccess && <Notice tone="success">Workload sample saved with {collection.data.digestCount} query {collection.data.digestCount === 1 ? 'digest' : 'digests'}.</Notice>}
      {report.isPending ? <Loading/> : report.error ? <ErrorState error={report.error} retry={() => void report.refetch()}/> : data && <>
        {data.needsBaseline && <Notice>At least two captures around real application activity are required to calculate workload deltas.</Notice>}
        {data.truncated && <Notice>MySQL instrumentation or capture limits excluded some data from this report.</Notice>}
        <StatGrid items={[{ label: 'Samples', value: data.sampleCount, icon: History, iconTone: 'blue' },{ label: 'Observed executions', value: data.needsBaseline ? '—' : number(data.queries.reduce((total,query) => total + query.executions,0)), icon: Activity, iconTone: 'violet' },{ label: 'Observed total time', value: data.needsBaseline ? '—' : `${number(data.queries.reduce((total,query) => total + query.totalMs,0))} ms`, icon: Clock, iconTone: 'violet' },{ label: 'Slow digests', value: data.needsBaseline ? '—' : data.queries.filter(query => query.slow).length, icon: AlertTriangle, iconTone: 'amber' }]}/>
        <Card><SectionHeader title="Workload history" subtitle="Query executions between recorded samples" icon={Activity} iconTone="violet" action={<label className="compact-field">Samples <select value={limit} onChange={e => setLimit(e.target.value)}>{['5','10','25','50','100'].map(value => <option key={value}>{value}</option>)}</select></label>}/><WorkloadChart history={data.history}/>
          <details className="limitations"><summary>Interval data</summary><DataTable rows={data.history} rowKey={(_,i) => i} columns={[
            { title: 'Start', render: row => date(row.start) },{ title: 'End', render: row => date(row.end) },{ title: 'Executions', render: row => number(row.executions), numeric: true },{ title: 'Mean ms', render: row => number(row.averageMs), numeric: true },{ title: 'Missing baselines', render: row => number(row.missingBaseline), numeric: true },
          ]}/></details>
        </Card>
        <Card className="spaced-card"><SectionHeader title="Query digests" subtitle="Ranked by observed execution time" action={<input aria-label="Filter query fingerprints" placeholder="Filter fingerprints" value={search} onChange={e => setSearch(e.target.value)}/>}/><DataTable rows={filtered} rowKey={row => row.fingerprint} empty="No comparable query observations." columns={[
          { title: 'Fingerprint', render: row => <code className="break-code">{row.fingerprint}</code> },
          { title: 'Executions', render: row => number(row.executions), numeric: true },
          { title: 'Total ms', render: row => number(row.totalMs), numeric: true },
          { title: 'Average ms', render: row => number(row.averageMs), numeric: true },
          { title: 'Rows examined', render: row => number(row.rowsExamined), numeric: true },
          { title: 'No index', render: row => number(row.noIndex), numeric: true },
          { title: 'Status', render: row => row.slow ? <Badge tone="warning">Slow</Badge> : row.repeated ? <Badge>Repeated</Badge> : '—' },
        ]}/></Card>
        <Card className="spaced-card"><SectionHeader title="Observed index usage" icon={Layers3} iconTone="violet"/>{data.indexUsage == null ? <Notice>Index usage counters are not available for the selected samples.</Notice> : <DataTable rows={data.indexUsage} rowKey={(_,i) => i} columns={[{ title: 'Table', render: row => row.tableName },{ title: 'Index', render: row => row.indexName },{ title: 'Observed reads', render: row => number(row.reads), numeric: true }]}/>}<Limitations items={data.limitations}/></Card>
      </>}
    </>}
  </>;
}

export function HealthPage() {
  const report = useDatabaseQuery<Optimization>('/optimization');
  const data = report.data;
  return <>
    <div className="page-heading"><PageTitle title="Database health" description="Prioritize optimization findings and compare recorded database growth." icon={HeartPulse} iconTone="green"/><Button variant="secondary" onClick={() => void report.refetch()} disabled={report.isFetching}><RefreshCw size={15}/> Refresh report</Button></div>
    {report.isPending ? <Loading/> : report.error ? <ErrorState error={report.error} retry={() => void report.refetch()}/> : data && <>
      <StatGrid items={[
        { label: 'Health score', value: data.health.score == null ? '—' : `${data.health.score} / 100`, icon: HeartPulse, iconTone: 'green' },
        { label: 'Schema quality', value: data.health.schemaScore == null ? '—' : `${data.health.schemaScore}%`, icon: Table2, iconTone: 'blue' },
        { label: 'Workload score', value: data.health.workloadScore == null ? '—' : `${data.health.workloadScore}%`, icon: Activity, iconTone: 'violet' },
        { label: 'Findings', value: data.findings.length, icon: AlertTriangle, iconTone: 'amber' },
      ]}/>
      <Notice>{data.health.method}{data.health.score == null && ' Discover your schema to populate this report.'}</Notice>
      <Card><SectionHeader title="Prioritized optimization findings" icon={HeartPulse} iconTone="green"/><Findings items={data.findings}/></Card>
      <Card className="spaced-card"><SectionHeader title="Table growth" subtitle={data.growthWindow.length >= 2 ? `${date(data.growthWindow[0])} – ${date(data.growthWindow.at(-1))}` : 'Compare the latest two snapshots'}/><DataTable rows={data.tableGrowth} rowKey={(_,i) => i} empty="At least two comparable schema snapshots are required." columns={[
        { title: 'Table', render: row => <code>{row.tableName}</code> },
        { title: 'Est. row change', render: row => number(row.estimatedRowChange), numeric: true },
        { title: 'Data bytes change', render: row => number(row.dataBytesChange), numeric: true },
        { title: 'Index bytes change', render: row => number(row.indexBytesChange), numeric: true },
      ]}/><Link className="text-link spaced-card" to="/history">View schema history</Link><Limitations items={data.limitations}/></Card>
    </>}
  </>;
}
