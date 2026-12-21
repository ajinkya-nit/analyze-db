import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, ChevronDown, DatabaseZap, FolderKanban, Menu, Moon, PanelLeftClose, Search, Sun, CircleHelp, Check, AlertTriangle, Settings, ExternalLink } from 'lucide-react';
import { groups, pages } from './navigation';
import { Badge, Button, Card, PageTitle, SectionHeader } from './components/ui';
import { IconTile } from './components/IconTile';
import Overview from './Overview';

type Theme = 'dark' | 'light';
function FeaturePage({ page, theme, setTheme }: { page: typeof pages[number]; theme: Theme; setTheme: (theme: Theme) => void }) {
  const isSettings = page.path === '/settings';
  return (
    <>
      <div className="page-heading">
        <PageTitle title={page.title} description={page.description} icon={page.icon} iconTone={page.iconTone}/>
        {!isSettings && <Badge>Workspace scaffold</Badge>}
      </div>
      {isSettings ? (
        <Card>
          <SectionHeader title="Appearance" subtitle="Choose the theme used throughout AnalyzeDB." icon={theme === 'dark' ? Moon : Sun} iconTone={theme === 'dark' ? 'violet' : 'amber'}/>
          <div className="theme-options">
            {(['dark', 'light'] as const).map(option => (
              <Button key={option} variant={theme === option ? 'primary' : 'secondary'} onClick={() => setTheme(option)}>
                {option === 'dark' ? <Moon size={16}/> : <Sun size={16}/>}
                {option === 'dark' ? 'Dark' : 'Light'}
                {theme === option && <Check size={15}/>}
              </Button>
            ))}
          </div>
        </Card>
      ) : (
        <Card className="empty-state">
          <IconTile icon={page.icon} tone={page.iconTone} size="xl"/>
          <h2>{page.path === '/connections' ? 'Database connections' : page.title}</h2>
          <p>{page.path === '/connections'
            ? 'Connection management and authentication will be integrated with the backend in the next frontend milestone.'
            : 'This section has its own route and shared layout. Its live database experience will be added during feature implementation.'}</p>
          <Link className="button button-secondary" to="/">Back to overview <ArrowRight size={16}/></Link>
        </Card>
      )}
    </>
  );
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
    <div className="command-results">{matches.length ? matches.map(p => <button key={p.path} onClick={() => { navigate(p.path); close(); }}><IconTile icon={p.icon} tone={p.iconTone} size="sm"/>{p.title}<ArrowRight size={15}/></button>) : <p className="muted">No matching pages.</p>}</div>
  </div></div>;
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('adb-theme') === 'dark' ? 'dark' : 'light');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  const location = useLocation();
  const current = pages.find(p => p.path === location.pathname);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('adb-theme', theme);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#171e24' : '#e9eeed');
  }, [theme]);
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  useEffect(() => {
    function keydown(e: KeyboardEvent) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(v => !v); } if (e.key === 'Escape') { setPalette(false); setMobileOpen(false); } }
    window.addEventListener('keydown', keydown); return () => window.removeEventListener('keydown', keydown);
  }, []);
  return (
    <div className={`app ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}>
      <header className="topbar">
        <div className="topbar-left">
          <button className="icon-button mobile-toggle" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={20}/></button>
          <Link className="brand" to="/" aria-label="AnalyzeDB home">
            <IconTile icon={DatabaseZap} tone="brand"/>
            <span className="brand-name">Analyze<span>DB</span></span>
          </Link>
          <span className="topbar-separator">/</span>
          <Link className="workspace-pill" to="/projects"><IconTile icon={FolderKanban} tone="blue" size="xs"/><span>Personal workspace</span><ChevronDown size={13}/></Link>
          <span className="topbar-separator breadcrumb-separator">/</span>
          <span className="breadcrumb">{current?.title ?? 'Page'}</span>
        </div>
        <div className="topbar-right">
          <span className="preview-pill"><span className="dot"/> Preview workspace</span>
          <button className="icon-button search-topbar" aria-label="Quick navigation" title="Quick navigation (Ctrl K)" onClick={() => setPalette(true)}><Search size={18}/></button>
          <button className="icon-button" aria-label="Toggle theme" title="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={18}/> : <Moon size={18}/>}</button>
          <Link className="settings-link" aria-label="Workspace settings" to="/settings"><IconTile icon={Settings} tone="neutral"/></Link>
        </div>
      </header>
      {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
      <aside className="sidebar">
        <div className="sidebar-tools">
          <button className="search-button" onClick={() => setPalette(true)} aria-label="Quick navigation"><Search size={15}/><span>Search...</span><kbd>Ctrl K</kbd></button>
          <button className="icon-button desktop-toggle" title="Toggle sidebar" aria-label="Toggle sidebar" aria-expanded={!collapsed} onClick={() => setCollapsed(v => !v)}><PanelLeftClose size={17}/></button>
        </div>
        <nav aria-label="Main navigation">
          {groups.map(group => (
            <div className="nav-group" key={group.name}>
              {group.name && <div className="nav-label">{group.name}</div>}
              {group.items.map(item => (
                <NavLink end={item.path === '/'} key={item.path} to={item.path} title={item.title} aria-label={item.title} className={({isActive}) => `nav-item ${isActive ? 'active' : ''}`}>
                  <IconTile icon={item.icon} tone={item.iconTone} size="sm"/><span className="nav-text">{item.title}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-context">
            <IconTile icon={DatabaseZap} tone="green"/>
            <div><strong>Database workspace</strong><p>No database connected</p></div>
            <Link className="button button-secondary" to="/connections">Manage connections <ArrowRight size={13}/></Link>
          </div>
          <a href="https://github.com/ajinkya-nit/analyze-db/blob/analyze-db-v2/backend/README.md" target="_blank" rel="noreferrer" className="nav-item" title="Documentation" aria-label="Documentation"><IconTile icon={CircleHelp} tone="neutral" size="sm"/><span className="nav-text">Documentation</span><ExternalLink className="nav-trailing" size={12}/></a>
        </div>
      </aside>
      <div className="workspace-main">
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Overview/>}/>
            {pages.filter(p => p.path !== '/').map(p => <Route key={p.path} path={p.path} element={<FeaturePage page={p} theme={theme} setTheme={setTheme}/>}/>)}
            <Route path="*" element={<Card className="empty-state"><IconTile icon={AlertTriangle} tone="amber" size="xl"/><h2>Page unavailable</h2><Link to="/" className="button button-primary">Go to overview</Link></Card>}/>
          </Routes>
        </main>
      </div>
      {palette && <CommandPalette close={() => setPalette(false)}/>}
    </div>
  );
}
