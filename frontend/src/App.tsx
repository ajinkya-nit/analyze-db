import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, ArrowUpRight, ChevronDown, ChevronsUpDown, Database, DatabaseZap, LayoutGrid, Lightbulb, Menu, Moon, PanelLeftClose, Search, Sun, Table2, X, CircleHelp, Check, Layers3, History, AlertTriangle, Terminal, ExternalLink } from 'lucide-react';
import { groups, pages } from './navigation';
import { Badge, Button, Card, Metric, SectionHeader } from './components/ui';

type Theme = 'dark' | 'light';
const chart = [31, 43, 35, 49, 44, 29, 58, 53, 45, 62, 48, 71, 55, 63, 49, 74, 68, 59, 83, 66, 76, 55, 62, 72, 65, 82, 70, 91, 71, 84];
const findings = [
  { title: 'Missing index on orders.customer_id', detail: 'orders · Index coverage', priority: 'High', tone: 'danger' as const, icon: Lightbulb },
  { title: 'Repeated query performing a full table scan', detail: 'order_items · Query performance', priority: 'Medium', tone: 'warning' as const, icon: Activity },
  { title: 'Review overlapping customer indexes', detail: 'customers · Schema intelligence', priority: 'Low', tone: 'neutral' as const, icon: Layers3 },
];

function Overview() {
  return <>
    <div className="page-heading">
      <div><div className="eyebrow"><span className="dot" /> WORKSPACE PREVIEW</div><h1>Database overview</h1><p>Understand the health and performance of your databases.</p></div>
      <Link className="button button-primary" to="/connections"><Database size={16} /> Connect database</Link>
    </div>
    <div className="preview-banner"><div><DatabaseZap size={17} /><span>You're viewing an illustrative workspace. Connect a database to start exploring real insights.</span></div><Link to="/connections">Get started <ArrowRight size={14} /></Link></div>
    <div className="metric-grid">
      <Metric label="Database health" value="84 / 100" detail="Illustrative health score" icon={<Activity size={18} />} tone="success" />
      <Metric label="Schema objects" value="28" detail="24 tables · 4 views" icon={<Table2 size={18} />} />
      <Metric label="Index coverage" value="92%" detail="Illustrative coverage" icon={<Layers3 size={18} />} tone="success" />
      <Metric label="Optimization findings" value="6" detail="2 high priority" icon={<Lightbulb size={18} />} tone="warning" />
    </div>
    <div className="dashboard-grid">
      <Card className="chart-card"><SectionHeader title="Workload activity" subtitle="Illustrative query executions over 30 days" action={<Badge>Example data</Badge>} />
        <div className="chart-summary"><strong>24,680</strong><span className="muted">executions</span></div>
        <div className="chart" role="img" aria-label="Illustrative bar chart showing increasing query activity">
          <div className="axis"><span>1.2k</span><span>800</span><span>400</span><span>0</span></div>
          <div className="chart-plot"><div className="chart-lines"><i/><i/><i/><i/></div><div className="bars">{chart.map((value, i) => <div key={i} className="bar" style={{ height: `${value}%` }} title={`Day ${i + 1}: ${Math.round(value * 12)} executions`} />)}</div></div>
        </div><div className="chart-labels"><span>Day 1</span><span>Day 10</span><span>Day 20</span><span>Day 30</span></div>
      </Card>
      <Card className="health-card"><SectionHeader title="Database health" subtitle="Illustrative health breakdown" />
        <div className="gauge"><div className="gauge-inner"><strong>84</strong><span>of 100</span></div></div>
        <div className="health-status"><Badge tone="success"><span className="dot"/> Good health</Badge></div>
        <div className="health-rows"><div><span>Schema quality</span><b>91%</b></div><div><span>Workload performance</span><b>77%</b></div></div>
        <Link className="text-link" to="/health">View health report <ArrowUpRight size={14}/></Link>
      </Card>
    </div>
    <Card className="findings-card"><SectionHeader title="Optimization opportunities" subtitle="Examples of actionable findings" action={<Link className="button button-secondary" to="/recommendations">View all <ArrowRight size={15}/></Link>}/>
      <div className="finding-list">{findings.map(f => <Link to="/recommendations" key={f.title} className="finding"><span className={`finding-icon ${f.tone}`}><f.icon size={18}/></span><div><strong>{f.title}</strong><span>{f.detail}</span></div><Badge tone={f.tone}>{f.priority}</Badge><ArrowRight size={16}/></Link>)}</div>
    </Card>
    <footer>AnalyzeDB · Database intelligence workspace</footer>
  </>;
}

function FeaturePage({ page, theme, setTheme }: { page: typeof pages[number]; theme: Theme; setTheme: (theme: Theme) => void }) {
  if (page.path === '/settings') return <><div className="page-heading"><div><h1>{page.title}</h1><p>{page.description}</p></div></div><Card><SectionHeader title="Appearance" subtitle="Choose the theme used throughout AnalyzeDB."/><div className="theme-options">{(['dark', 'light'] as const).map(option => <Button key={option} variant={theme === option ? 'primary' : 'secondary'} onClick={() => setTheme(option)}>{option === 'dark' ? <Moon size={16}/> : <Sun size={16}/>} {option === 'dark' ? 'Dark' : 'Light'} {theme === option && <Check size={15}/>}</Button>)}</div></Card></>;
  return <><div className="page-heading"><div><h1>{page.title}</h1><p>{page.description}</p></div><Badge>Workspace scaffold</Badge></div><Card className="empty-state"><span className="empty-icon"><page.icon size={28}/></span><h2>{page.path === '/connections' ? 'Database connections' : page.title}</h2><p>{page.path === '/connections' ? 'Connection management and authentication will be integrated with the backend in the next frontend milestone.' : 'This section has its own route and shared layout. Its live database experience will be added during feature implementation.'}</p><Link className="button button-secondary" to="/">Back to overview <ArrowRight size={16}/></Link></Card></>;
}

function CommandPalette({ close }: { close: () => void }) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const matches = pages.filter(p => p.title.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => { input.current?.focus(); }, []);
  function submit(event: FormEvent) { event.preventDefault(); if (matches[0]) { navigate(matches[0].path); close(); } }
  return <div className="overlay" onMouseDown={close}><div className="command-palette" role="dialog" aria-modal="true" aria-label="Quick navigation" onMouseDown={e => e.stopPropagation()}>
    <form onSubmit={submit}><Search size={19}/><input ref={input} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search pages..." aria-label="Search pages"/><button type="button" className="key" onClick={close}>Esc</button></form>
    <div className="command-results">{matches.length ? matches.map(p => <button key={p.path} onClick={() => { navigate(p.path); close(); }}><p.icon size={18}/>{p.title}<ArrowRight size={15}/></button>) : <p className="muted">No matching pages.</p>}</div>
  </div></div>;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('adb-theme') === 'light' ? 'light' : 'dark');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const location = useLocation();
  const current = pages.find(p => p.path === location.pathname);
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('adb-theme', theme); }, [theme]);
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(v => !v); } if (e.key === 'Escape') { setPalette(false); setMobileOpen(false); } }
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  }, []);
  return <div className={`app ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
    {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
    <aside className="sidebar">
      <Link className="brand" to="/" aria-label="AnalyzeDB home"><span className="brand-icon"><DatabaseZap size={23}/></span><span className="brand-name">Analyze<span>DB</span><small>DATABASE INTELLIGENCE</small></span></Link>
      <Link className="workspace" to="/projects" title="Projects"><span className="workspace-icon"><LayoutGrid size={18}/></span><span className="workspace-copy"><b>Personal workspace</b><small>Preview workspace</small></span><ChevronsUpDown size={15}/></Link>
      <nav aria-label="Main navigation">{groups.map(group => <div className="nav-group" key={group.name}>{group.name && <div className="nav-label">{group.name}</div>}{group.items.map(item => <NavLink end={item.path === '/'} key={item.path} to={item.path} title={item.title} className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}><item.icon size={18}/><span>{item.title}</span></NavLink>)}</div>)}</nav>
      <div className="sidebar-bottom"><a href="https://github.com/ajinkya-nit/analyze-db" target="_blank" rel="noreferrer" className="nav-item" title="Repository"><CircleHelp size={18}/><span>Documentation & help</span><ExternalLink size={13}/></a><div className="sidebar-status"><span className="dot"/><span>Frontend preview</span><Badge>v2</Badge></div></div>
    </aside>
    <div className="workspace-main"><header className="topbar"><div className="topbar-left"><button className="icon-button desktop-toggle" title="Toggle sidebar" aria-label="Toggle sidebar" onClick={() => setCollapsed(v => !v)}><PanelLeftClose size={19}/></button><button className="icon-button mobile-toggle" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={21}/></button><span className="divider"/><span className="breadcrumb">Workspace <ChevronDown size={13}/></span><span className="slash">/</span><strong>{current?.title ?? 'Page'}</strong></div><div className="topbar-right"><button className="search-button" onClick={() => setPalette(true)}><Search size={17}/><span>Quick navigation</span><kbd>Ctrl K</kbd></button><button className="icon-button" aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={19}/> : <Moon size={19}/>}</button><Link className="avatar" aria-label="Workspace settings" to="/settings"><Terminal size={17}/></Link></div></header>
      <main className="main-content"><Routes><Route path="/" element={<Overview/>}/>{pages.filter(p => p.path !== '/').map(p => <Route key={p.path} path={p.path} element={<FeaturePage page={p} theme={theme} setTheme={setTheme}/>}/>)}<Route path="*" element={<Card className="empty-state"><AlertTriangle/><h2>Page unavailable</h2><Link to="/" className="button button-primary">Go to overview</Link></Card>}/></Routes></main>
    </div>{palette && <CommandPalette close={() => setPalette(false)}/>}
  </div>;
}
