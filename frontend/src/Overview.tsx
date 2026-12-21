import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, ArrowRight, ArrowUpRight, ChevronRight, Code2, Database,
  DatabaseZap, HeartPulse, Layers3, Lightbulb, Table2,
} from 'lucide-react';
import { Badge, Card, Metric, SectionHeader } from './components/ui';
import './overview.css';

const quickActions = [
  {
    title: 'Connect a database', description: 'Add a MySQL or PostgreSQL connection.',
    path: '/connections', icon: DatabaseZap, color: 'green',
  },
  {
    title: 'Explore your schema', description: 'Inspect tables, keys and relationships.',
    path: '/schema', icon: Table2, color: 'blue',
  },
  {
    title: 'Analyze a query', description: 'Understand SQL execution plans and costs.',
    path: '/sql', icon: Code2, color: 'violet',
  },
  {
    title: 'Optimize performance', description: 'Find indexes and review recommendations.',
    path: '/recommendations', icon: Lightbulb, color: 'amber',
  },
];

const executions = [
  310, 430, 350, 490, 440, 290, 580, 530, 450, 620,
  480, 710, 550, 630, 490, 740, 680, 590, 830, 660,
  760, 550, 620, 720, 650, 820, 700, 910, 710, 840,
];

const tables = [
  { name: 'customers', rows: '12,480', indexes: 4, status: 'Covered' },
  { name: 'orders', rows: '84,216', indexes: 3, status: 'Review' },
  { name: 'order_items', rows: '162,830', indexes: 2, status: 'Review' },
  { name: 'products', rows: '3,564', indexes: 3, status: 'Covered' },
];

const findings = [
  { title: 'Missing index on orders.customer_id', detail: 'orders · Index coverage', priority: 'High', tone: 'danger' as const, icon: Lightbulb },
  { title: 'Repeated query performing a full table scan', detail: 'order_items · Query performance', priority: 'Medium', tone: 'warning' as const, icon: Activity },
  { title: 'Review overlapping customer indexes', detail: 'customers · Schema intelligence', priority: 'Low', tone: 'neutral' as const, icon: Layers3 },
];

function QuickStart() {
  return (
    <section className="quick-start" aria-labelledby="quick-start-title">
      <h2 id="quick-start-title">Get started with AnalyzeDB</h2>
      <div className="quick-start-grid">
        {quickActions.map(action => (
          <Link className="quick-action" to={action.path} key={action.path}>
            <div className="quick-action-top">
              <span className={`action-icon icon-${action.color}`}><action.icon size={19} strokeWidth={1.8}/></span>
              <ChevronRight size={16} className="action-arrow"/>
            </div>
            <strong>{action.title}</strong>
            <p>{action.description}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function WorkloadPanel() {
  const [range, setRange] = useState<7 | 30>(30);
  const points = executions.slice(-range);
  const total = points.reduce((sum, value) => sum + value, 0);
  const labels = range === 30 ? [1, 10, 20, 30] : [24, 26, 28, 30];

  return (
    <Card className="workload-panel">
      <SectionHeader
        title="Workload activity"
        subtitle="Query executions over time"
        action={<Link to="/workload" className="text-link">View workload <ArrowUpRight size={13}/></Link>}
      />
      <div className="workload-summary">
        <div className="chart-summary"><strong>{total.toLocaleString('en-US')}</strong><span>executions</span></div>
        <div className="range-selector" aria-label="Workload time range">
          {([7, 30] as const).map(days => (
            <button key={days} type="button" aria-pressed={range === days} onClick={() => setRange(days)}>
              {days} days
            </button>
          ))}
        </div>
      </div>
      <div className="chart" role="img" aria-label={`Example query executions over ${range} days, totaling ${total.toLocaleString('en-US')}`}>
        <div className="axis"><span>1.2k</span><span>800</span><span>400</span><span>0</span></div>
        <div className="chart-plot">
          <div className="chart-lines"><i/><i/><i/><i/></div>
          <div className={`bars ${range === 7 ? 'seven-days' : ''}`}>
            {points.map((value, i) => <div key={i} className="bar" style={{ height: `${value / 1200 * 100}%` }} title={`Day ${31 - range + i}: ${value.toLocaleString('en-US')} executions`}/>)}
          </div>
        </div>
      </div>
      <div className="chart-labels">{labels.map(day => <span key={day}>Day {day}</span>)}</div>
      <div className="chart-legend"><span className="legend-swatch"/> Query executions <span className="muted">· Example data</span></div>
    </Card>
  );
}

function SchemaPanel() {
  return (
    <Card className="schema-panel">
      <SectionHeader title="Schema overview" action={<Link className="text-link" to="/schema">View schema <ArrowUpRight size={13}/></Link>}/>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th scope="col">Table name</th><th scope="col">Est. rows</th><th scope="col">Indexes</th><th scope="col">Coverage</th></tr></thead>
          <tbody>
            {tables.map(table => (
              <tr key={table.name}>
                <td><span className="table-name"><Table2 size={14}/>{table.name}</span></td>
                <td className="number">{table.rows}</td>
                <td className="number">{table.indexes}</td>
                <td><Badge tone={table.status === 'Covered' ? 'success' : 'warning'}>{table.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="schema-summary">
        <div className="action-icon icon-amber"><Layers3 size={18}/></div>
        <div><strong>2 example tables need index review</strong><p>Inspect index coverage and potential gaps.</p></div>
        <Link to="/indexes" className="text-link" aria-label="Review index coverage"><ArrowUpRight size={16}/></Link>
      </div>
    </Card>
  );
}

function HealthPanel() {
  return (
    <Card className="compact-health">
      <SectionHeader title="Database health" action={<Badge tone="success"><span className="dot"/> Good</Badge>}/>
      <div className="health-body">
        <div className="gauge" aria-label="Example health score of 84 out of 100">
          <div className="gauge-inner"><strong>84</strong><span>of 100</span></div>
        </div>
        <div className="health-rows">
          <div><span>Schema quality</span><b>91%</b></div>
          <div className="progress-track"><span style={{ width: '91%' }}/></div>
          <div><span>Workload performance</span><b>77%</b></div>
          <div className="progress-track"><span style={{ width: '77%' }}/></div>
        </div>
      </div>
      <Link className="text-link" to="/health">View health report <ArrowUpRight size={13}/></Link>
    </Card>
  );
}

export default function Overview() {
  return (
    <div className="overview-page">
      <div className="page-heading overview-heading">
        <div>
          <h1>Database overview</h1>
          <p>Monitor database structure, workload and optimization opportunities.</p>
        </div>
        <div className="heading-actions">
          <Link className="button button-primary" to="/connections"><Database size={15}/> Connect database</Link>
          <Link className="button button-secondary" to="/sql"><Code2 size={15}/> SQL analyzer</Link>
        </div>
      </div>
      <QuickStart/>
      <div className="metrics-heading">
        <h2>Database summary</h2>
        <span className="sample-label"><span className="sample-dot"/> Example data <span className="sample-help">· Connect a database for live insights</span></span>
      </div>
      <section className="metric-grid" aria-label="Example database metrics">
        <Metric label="Database health" value="84 / 100" detail="Good health" icon={<HeartPulse size={19}/>} tone="success" color="green"/>
        <Metric label="Schema objects" value="28" detail="24 tables · 4 views" icon={<Table2 size={19}/>} color="blue"/>
        <Metric label="Index coverage" value="92%" detail="Example coverage" icon={<Layers3 size={19}/>} color="violet"/>
        <Metric label="Optimization findings" value="6" detail="2 high priority" icon={<Lightbulb size={19}/>} tone="warning" color="amber"/>
      </section>
      <div className="dashboard-grid activity-grid">
        <WorkloadPanel/>
        <SchemaPanel/>
      </div>
      <div className="dashboard-grid lower-grid">
        <Card className="findings-card">
          <SectionHeader title="Optimization opportunities" subtitle="Example findings to review" action={<Link className="text-link" to="/recommendations">View all <ArrowRight size={14}/></Link>}/>
          <div className="finding-list">
            {findings.map(f => (
              <Link to="/recommendations" key={f.title} className="finding">
                <span className={`finding-icon ${f.tone}`}><f.icon size={17}/></span>
                <div><strong>{f.title}</strong><span>{f.detail}</span></div>
                <Badge tone={f.tone}>{f.priority}</Badge><ChevronRight size={16}/>
              </Link>
            ))}
          </div>
        </Card>
        <HealthPanel/>
      </div>
    </div>
  );
}
