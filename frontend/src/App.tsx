import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ChevronDown, DatabaseZap, FolderKanban, Menu, Moon, PanelLeftClose, Search, Sun, CircleHelp, Check, AlertTriangle, Settings, ExternalLink, LogOut } from 'lucide-react';
import { groups, pages } from './navigation';
import { Badge, Button, Card, PageTitle, SectionHeader } from './components/ui';
import { IconTile } from './components/IconTile';
import { DatabaseRequired, ErrorState, Loading, Notice, errorMessage } from './components/data';
import { getSession, json, request, type User } from './api';
import { WorkspaceProvider, useWorkspace } from './workspace';
import { AuthPage } from './Auth';
import Overview from './Overview';
import { ConnectionsPage, ProjectsPage } from './Management';
import { IndexesPage, PlansPage, RecommendationsPage, SQLPage } from './Performance';
import { HealthPage, WorkloadPage } from './Reports';
import './live.css';

type Theme = 'dark' | 'light';
const SchemaPage = lazy(() => import('./Schema').then(module => ({ default: module.SchemaPage })));
const HistoryPage = lazy(() => import('./Schema').then(module => ({ default: module.HistoryPage })));
const RelationshipsPage = lazy(() => import('./Schema').then(module => ({ default: module.RelationshipsPage })));

function SettingsPage({ theme, setTheme }: { theme: Theme; setTheme: (theme: Theme) => void }) {
  const workspace = useWorkspace();
  const client = useQueryClient();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  async function signOut() {
    setPending(true); setError('');
    try {
      await request('/auth/sign-out', json('POST', {}));
      await client.cancelQueries({ queryKey: ['workspace'] });
      client.removeQueries({ queryKey: ['workspace'] });
      client.setQueryData(['session'], null);
    } catch (error) { setError(errorMessage(error)); }
    finally { setPending(false); }
  }
  return <>
    <div className="page-heading"><PageTitle title="Settings" description="Manage your account and workspace appearance." icon={Settings} iconTone="neutral"/></div>
    <Card className="form-card">
      <SectionHeader title="Account" icon={Settings} iconTone="neutral"/>
      <div className="account-details"><div><strong>{workspace.user.name}</strong><p className="muted">{workspace.user.email}</p></div><Button variant="secondary" onClick={() => void signOut()} disabled={pending}><LogOut size={15}/>{pending ? 'Signing out…' : 'Sign out'}</Button></div>
      {error && <Notice tone="error">{error}</Notice>}
    </Card>
    <Card>
      <SectionHeader title="Appearance" subtitle="Choose the theme used throughout AnalyzeDB." icon={theme === 'dark' ? Moon : Sun} iconTone={theme === 'dark' ? 'violet' : 'amber'}/>
      <div className="theme-options">{(['dark','light'] as const).map(option => <Button key={option} variant={theme === option ? 'primary' : 'secondary'} onClick={() => setTheme(option)}>{option === 'dark' ? <Moon size={16}/> : <Sun size={16}/>} {option === 'dark' ? 'Dark' : 'Light'} {theme === option && <Check size={15}/>}</Button>)}</div>
    </Card>
  </>;
}

function CommandPalette({ close }: { close: () => void }) {
  const [query, setQuery] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const matches = pages.filter(page => page.title.toLowerCase().includes(query.toLowerCase()));
  useEffect(() => { input.current?.focus(); }, []);
  function submit(event: FormEvent) { event.preventDefault(); if (matches[0]) { navigate(matches[0].path); close(); } }
  return <div className="overlay" onMouseDown={close}><div className="command-palette" role="dialog" aria-modal="true" aria-label="Quick navigation" onMouseDown={e => e.stopPropagation()}>
    <form onSubmit={submit}><Search size={19}/><input ref={input} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search pages..." aria-label="Search pages"/><button type="button" className="key" onClick={close}>Esc</button></form>
    <div className="command-results">{matches.length ? matches.map(page => <button key={page.path} onClick={() => { navigate(page.path); close(); }}><IconTile icon={page.icon} tone={page.iconTone} size="sm"/>{page.title}<ArrowRight size={15}/></button>) : <p className="muted">No matching pages.</p>}</div>
  </div></div>;
}

function WorkspaceSelectors() {
  const workspace = useWorkspace();
  return <div className="workspace-selectors">
    <label><IconTile icon={FolderKanban} tone="blue" size="xs"/><span>Project</span><select aria-label="Select project" value={workspace.project?.id ?? ''} disabled={workspace.projects.isPending || !workspace.projects.data?.length} onChange={e => workspace.selectProject(e.target.value)}>
      {!workspace.projects.data?.length && <option value="">No projects</option>}
      {workspace.projects.data?.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
    </select></label>
    <label><IconTile icon={DatabaseZap} tone="green" size="xs"/><span>Database</span><select aria-label="Select database" value={workspace.connection?.id ?? ''} disabled={!workspace.project || workspace.connections.isPending || !workspace.connections.data?.length} onChange={e => workspace.selectConnection(e.target.value)}>
      {!workspace.connections.data?.length && <option value="">{workspace.connections.isFetching ? 'Loading…' : 'No connections'}</option>}
      {workspace.connections.data?.map(connection => <option key={connection.id} value={connection.id}>{connection.name} · {connection.database_name}</option>)}
    </select></label>
    {workspace.connection && <Badge tone={workspace.connection.connection_status === 'connected' ? 'success' : 'neutral'}>{workspace.connection.connection_status}</Badge>}
    <Link to="/connections" className="text-link">Manage connections <ChevronDown size={13}/></Link>
  </div>;
}

function WorkspaceShell({ user, theme, setTheme }: { user: User; theme: Theme; setTheme: (theme: Theme) => void }) {
  const workspace = useWorkspace();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const location = useLocation();
  const current = pages.find(page => page.path === location.pathname);
  const scoped = (element: ReactNode) => <DatabaseRequired key={`${workspace.project?.id}:${workspace.connection?.id}`}>{element}</DatabaseRequired>;
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPalette(value => !value); }
      if (event.key === 'Escape') { setPalette(false); setMobileOpen(false); }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);
  return <div className={`app ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-button mobile-toggle" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={20}/></button>
        <Link className="brand" to="/" aria-label="AnalyzeDB home"><IconTile icon={DatabaseZap} tone="brand"/><span className="brand-name">Analyze<span>DB</span></span></Link>
        <span className="topbar-separator">/</span>
        <Link className="workspace-pill" to="/projects"><IconTile icon={FolderKanban} tone="blue" size="xs"/><span>{workspace.project?.name ?? 'Personal workspace'}</span><ChevronDown size={13}/></Link>
        <span className="topbar-separator breadcrumb-separator">/</span>
        <span className="breadcrumb">{current?.title ?? 'Page'}</span>
      </div>
      <div className="topbar-right">
        <span className="account-pill" title={user.email}>{user.name || user.email}</span>
        <button className="icon-button search-topbar" aria-label="Quick navigation" title="Quick navigation (Ctrl K)" onClick={() => setPalette(true)}><Search size={18}/></button>
        <button className="icon-button" aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}</button>
        <Link className="settings-link" aria-label="Workspace settings" to="/settings"><IconTile icon={Settings} tone="neutral"/></Link>
      </div>
    </header>
    {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
    <aside className="sidebar">
      <div className="sidebar-tools"><button className="search-button" onClick={() => setPalette(true)} aria-label="Quick navigation"><Search size={15}/><span>Search...</span><kbd>Ctrl K</kbd></button><button className="icon-button desktop-toggle" title="Toggle sidebar" aria-label="Toggle sidebar" aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}><PanelLeftClose size={17}/></button></div>
      <nav aria-label="Main navigation">{groups.map(group => <div className="nav-group" key={group.name}>{group.name && <div className="nav-label">{group.name}</div>}{group.items.map(item => <NavLink end={item.path === '/'} key={item.path} to={item.path} title={item.title} aria-label={item.title} className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}><IconTile icon={item.icon} tone={item.iconTone} size="sm"/><span className="nav-text">{item.title}</span></NavLink>)}</div>)}</nav>
      <div className="sidebar-bottom">
        <div className="sidebar-context"><IconTile icon={DatabaseZap} tone="green"/><div><strong>Database workspace</strong><p>{workspace.connection?.name ?? 'No database connected'}</p></div><Link className="button button-secondary" to="/connections">Manage connections <ArrowRight size={13}/></Link></div>
        <a href="https://github.com/ajinkya-nit/analyze-db/blob/analyze-db-v2/backend/README.md" target="_blank" rel="noreferrer" className="nav-item" title="Documentation" aria-label="Documentation"><IconTile icon={CircleHelp} tone="neutral" size="sm"/><span className="nav-text">Documentation</span><ExternalLink className="nav-trailing" size={12}/></a>
      </div>
    </aside>
    <div className="workspace-main"><main className="main-content">
      <WorkspaceSelectors/>
      <Suspense fallback={<Loading message="Loading page…"/>}><Routes>
        <Route path="/" element={<Overview/>}/>
        <Route path="/projects" element={<ProjectsPage/>}/>
        <Route path="/connections" element={<ConnectionsPage key={workspace.project?.id}/>}/>
        <Route path="/schema" element={scoped(<SchemaPage/>)}/>
        <Route path="/relationships" element={scoped(<RelationshipsPage/>)}/>
        <Route path="/history" element={scoped(<HistoryPage/>)}/>
        <Route path="/sql" element={scoped(<SQLPage theme={theme}/>)}/>
        <Route path="/plans" element={scoped(<PlansPage/>)}/>
        <Route path="/workload" element={scoped(<WorkloadPage/>)}/>
        <Route path="/indexes" element={scoped(<IndexesPage/>)}/>
        <Route path="/recommendations" element={scoped(<RecommendationsPage/>)}/>
        <Route path="/health" element={scoped(<HealthPage/>)}/>
        <Route path="/settings" element={<SettingsPage theme={theme} setTheme={setTheme}/>}/>
        <Route path="*" element={<Card className="empty-state"><IconTile icon={AlertTriangle} tone="amber" size="xl"/><h2>Page unavailable</h2><Link to="/" className="button button-primary">Go to overview</Link></Card>}/>
      </Routes></Suspense>
    </main></div>
    {palette && <CommandPalette close={() => setPalette(false)}/>}
  </div>;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('adb-theme') === 'dark' ? 'dark' : 'light');
  const client = useQueryClient();
  const location = useLocation();
  const session = useQuery({ queryKey: ['session'], queryFn: ({ signal }) => getSession(signal), staleTime: 30_000 });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('adb-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171e24' : '#e9eeed');
  }, [theme]);
  useEffect(() => {
    const expire = () => {
      client.removeQueries({ queryKey: ['workspace'] });
      client.setQueryData(['session'], null);
    };
    window.addEventListener('adb:session-expired', expire);
    return () => window.removeEventListener('adb:session-expired', expire);
  }, [client]);
  if (session.isPending) return <div className="session-state"><Loading message="Checking your session…"/></div>;
  if (session.isError) return <div className="session-state"><ErrorState error={session.error} retry={() => void session.refetch()}/></div>;
  const user = session.data;
  if (location.pathname === '/login' || location.pathname === '/register') return <AuthPage key={location.pathname} user={user} register={location.pathname === '/register'}/>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace/>;
  return <WorkspaceProvider key={user.id} user={user}><WorkspaceShell user={user} theme={theme} setTheme={setTheme}/></WorkspaceProvider>;
}
