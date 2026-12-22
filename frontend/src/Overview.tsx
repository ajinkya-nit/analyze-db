import { Link } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, ChevronRight, Code2, DatabaseZap, HeartPulse, Layers3, LayoutDashboard, Lightbulb, Table2 } from 'lucide-react';
import { type IndexReport, type Optimization, type SchemaObject, type SchemaSummary, type Workload } from './api';
import { useDatabaseQuery, useWorkspace } from './workspace';
import { Badge, Card, Metric, PageTitle, SectionHeader } from './components/ui';
import { DatabaseRequired, DataTable, ErrorState, Findings, Loading, Notice, number } from './components/data';
import { IconTile } from './components/IconTile';
import { WorkloadChart } from './Reports';
import './overview.css';

const quickActions = [
  { title: 'Connect a database', description: 'Add a MySQL or PostgreSQL connection.', path: '/connections', icon: DatabaseZap, iconTone: 'green' },
  { title: 'Explore your schema', description: 'Inspect tables, keys and relationships.', path: '/schema', icon: Table2, iconTone: 'blue' },
  { title: 'Analyze a query', description: 'Understand SQL execution plans and costs.', path: '/sql', icon: Code2, iconTone: 'violet' },
  { title: 'Optimize performance', description: 'Find indexes and review recommendations.', path: '/recommendations', icon: Lightbulb, iconTone: 'amber' },
] as const;

function QuickStart() {
  return <section className="quick-start" aria-labelledby="quick-start-title">
    <h2 id="quick-start-title">Get started with AnalyzeDB</h2>
    <div className="quick-start-grid">{quickActions.map(action => <Link className="quick-action" to={action.path} key={action.path}>
      <div className="quick-action-top"><IconTile icon={action.icon} tone={action.iconTone}/><ChevronRight size={16} className="action-arrow"/></div>
      <strong>{action.title}</strong><p>{action.description}</p>
    </Link>)}</div>
  </section>;
}

function DashboardData() {
  const { connection } = useWorkspace();
  const isMySQL = connection?.engine === 'mysql';
  const summary = useDatabaseQuery<SchemaSummary>('/schema/summary');
  const schema = useDatabaseQuery<SchemaObject[]>('/schema');
  const optimization = useDatabaseQuery<Optimization>('/optimization');
  const workload = useDatabaseQuery<Workload>('/workload?limit=10', isMySQL);
  const indexes = useDatabaseQuery<IndexReport>('/schema/index-intelligence');
  const health = optimization.data?.health;
  const objects = schema.data ?? [];
  const total = workload.data?.queries.reduce((sum, query) => sum + query.executions, 0);
  return <>
    <div className="metrics-heading"><h2>Database summary</h2><span className="sample-label"><span className="sample-dot"/> {connection?.name} · {connection?.database_name}</span></div>
    {summary.error && <ErrorState error={summary.error} retry={() => void summary.refetch()}/>}
    {optimization.error && <ErrorState error={optimization.error} retry={() => void optimization.refetch()}/>}
    <section className="metric-grid" aria-label="Database metrics">
      <Metric label="Database health" value={health?.score == null ? '—' : `${number(health.score)} / 100`} detail={health?.score == null ? 'Awaiting evidence' : 'Reported health score'} icon={HeartPulse} iconTone="green"/>
      <Metric label="Schema objects" value={number(summary.data?.objectCount)} detail={summary.data ? `${summary.data.tableCount} ${summary.data.tableCount === 1 ? 'table' : 'tables'} · ${summary.data.viewCount} ${summary.data.viewCount === 1 ? 'view' : 'views'}` : 'Awaiting discovery'} icon={Table2} iconTone="blue"/>
      <Metric label="Indexes" value={number(summary.data?.indexCount)} detail={indexes.data ? `${indexes.data.findingCount} index findings` : 'Saved schema metadata'} icon={Layers3} iconTone="violet"/>
      <Metric label="Optimization findings" value={number(optimization.data?.findings.length)} detail={optimization.data ? `${optimization.data.findings.filter(f => f.priority === 3).length} high priority` : 'Awaiting report'} icon={Lightbulb} tone="warning" iconTone="amber"/>
    </section>
    {summary.data?.objectCount === 0 && <Notice>Discover your database schema to populate metrics and findings. <Link className="text-link" to="/schema">Discover schema <ArrowRight size={14}/></Link></Notice>}
    <div className="dashboard-grid activity-grid">
      <Card className="workload-panel">
        <SectionHeader title="Workload activity" subtitle="Observed query executions between recent captures" icon={Activity} iconTone="violet" action={<Link to="/workload" className="text-link">View workload <ArrowUpRight size={13}/></Link>}/>
        {!isMySQL ? <Notice>Workload collection is available for MySQL connections.</Notice> : workload.isPending ? <Loading/> : workload.error ? <ErrorState error={workload.error} retry={() => void workload.refetch()}/> : <>
          <div className="chart-summary"><strong>{workload.data?.needsBaseline ? '—' : number(total)}</strong><span className="muted">executions · {workload.data?.sampleCount ?? 0} samples</span></div>
          <WorkloadChart history={workload.data?.history ?? []}/>
        </>}
      </Card>
      <Card className="schema-panel">
        <SectionHeader title="Schema overview" icon={Table2} iconTone="blue" action={<Link to="/schema" className="text-link">View schema <ArrowUpRight size={13}/></Link>}/>
        {schema.isPending ? <Loading/> : schema.error ? <ErrorState error={schema.error} retry={() => void schema.refetch()}/> : <DataTable rows={objects.slice(0,6)} rowKey={row => `${row.schema_name}.${row.object_name}`} empty="No saved schema metadata." columns={[
          { title: 'Object', render: row => <span className="table-name"><IconTile icon={Table2} tone="blue" size="xs"/>{row.object_name}</span> },
          { title: 'Type', render: row => row.object_type },
          { title: 'Est. rows', render: row => number(row.metadata.tableDetails?.estimatedRows), numeric: true },
          { title: 'Indexes', render: row => number(row.metadata.indexes?.length), numeric: true },
        ]}/>}
        <div className="schema-summary"><IconTile icon={Layers3} tone="amber"/><div><strong>{indexes.data ? `${indexes.data.findingCount} index findings` : 'Index intelligence'}</strong><p>Review index coverage and potential gaps.</p></div><Link to="/indexes" aria-label="Review index coverage" className="text-link"><ArrowUpRight size={16}/></Link></div>
      </Card>
    </div>
    <div className="dashboard-grid lower-grid">
      <Card className="findings-card">
        <SectionHeader title="Optimization opportunities" subtitle="Prioritized findings from the current report" icon={Lightbulb} iconTone="amber" action={<Link className="text-link" to="/health">View all <ArrowRight size={14}/></Link>}/>
        {optimization.isPending ? <Loading/> : optimization.data ? <Findings items={optimization.data.findings.slice(0,4)}/> : <p className="muted">No report available.</p>}
      </Card>
      <Card className="compact-health">
        <SectionHeader title="Database health" icon={HeartPulse} iconTone="green" action={<Badge>{health?.score == null ? 'No score' : 'Reported'}</Badge>}/>
        <div className="health-body">
          <div className="gauge" style={{ background: `conic-gradient(var(--accent) ${health?.score ?? 0}%, var(--border) 0)` }}><div className="gauge-inner"><strong>{number(health?.score)}</strong><span>of 100</span></div></div>
          <div className="health-rows">{([['Schema quality',health?.schemaScore],['Workload performance',health?.workloadScore]] as const).map(([title,value]) => <div className="health-score-row" key={title}><span>{title}</span><b>{value == null ? '—' : `${number(value)}%`}</b><div className="progress-track"><span style={{width:`${value ?? 0}%`}}/></div></div>)}</div>
        </div>
        <Link className="text-link" to="/health">View health report <ArrowUpRight size={13}/></Link>
      </Card>
    </div>
  </>;
}

export default function Overview() {
  const workspace = useWorkspace();
  return <div className="overview-page">
    <div className="page-heading overview-heading">
      <PageTitle title="Database overview" description="Monitor database structure, workload and optimization opportunities." icon={LayoutDashboard} iconTone="green"/>
      <div className="heading-actions">
        <Link className="button button-primary" to="/connections"><DatabaseZap size={15}/> Connect database</Link>
        <Link className="button button-secondary" to="/sql"><Code2 size={15}/> SQL analyzer</Link>
      </div>
    </div>
    <QuickStart/>
    <DatabaseRequired><DashboardData key={workspace.connection?.id}/></DatabaseRequired>
  </div>;
}
