import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DatabaseZap, FolderKanban, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { getData, json, request, type Connection, type Project } from './api';
import { useWorkspace } from './workspace';
import { Badge, Button, Card, PageTitle, SectionHeader } from './components/ui';
import { IconTile } from './components/IconTile';
import { DataTable, Empty, ErrorState, Loading, Notice, date, errorMessage } from './components/data';

export function ProjectsPage() {
  const workspace = useWorkspace();
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true); setError('');
    try {
      const body = { name: String(fields.get('name')).trim(), description: String(fields.get('description')).trim() || null };
      const project = editing === 'new'
        ? await getData<Project>('/projects', json('POST', body))
        : await getData<Project>(`/projects/${editing?.id}`, json('PATCH', body));
      await workspace.refreshProjects();
      workspace.selectProject(project.id);
      setEditing(null);
    } catch (error) { setError(errorMessage(error)); }
    finally { setPending(false); }
  }
  async function remove(project: Project) {
    if (!window.confirm(`Delete "${project.name}" and its saved connections and analysis history?`)) return;
    setPending(true); setError('');
    try {
      await request(`/projects/${project.id}`, json('DELETE'));
      await workspace.refreshProjects();
      if (editing !== 'new' && editing?.id === project.id) setEditing(null);
    } catch (error) { setError(errorMessage(error)); }
    finally { setPending(false); }
  }
  return <>
    <div className="page-heading"><PageTitle title="Projects" description="Organize and manage your database workspaces." icon={FolderKanban} iconTone="blue"/><Button onClick={() => { setEditing('new'); setError(''); }} disabled={pending}><Plus size={16}/> New project</Button></div>
    {error && <Notice tone="error">{error}</Notice>}
    {editing && <Card className="form-card">
      <SectionHeader title={editing === 'new' ? 'Create project' : 'Edit project'} action={<Button variant="ghost" aria-label="Close project form" onClick={() => setEditing(null)} disabled={pending}><X size={16}/></Button>}/>
      <form key={editing === 'new' ? 'new' : editing.id} onSubmit={save} className="form-stack">
        <label>Project name<input name="name" required maxLength={150} defaultValue={editing === 'new' ? '' : editing.name}/></label>
        <label>Description<textarea name="description" rows={3} defaultValue={editing === 'new' ? '' : editing.description ?? ''}/></label>
        <div className="form-actions"><Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save project'}</Button><Button variant="secondary" type="button" onClick={() => setEditing(null)} disabled={pending}>Cancel</Button></div>
      </form>
    </Card>}
    {workspace.projects.isPending ? <Loading/> : workspace.projects.error ? <ErrorState error={workspace.projects.error} retry={() => void workspace.projects.refetch()}/> : !workspace.projects.data?.length ? <Empty title="No projects yet" description="Create a project to organize database connections." action={<Button onClick={() => setEditing('new')}>Create project</Button>}/> :
      <div className="project-grid">{workspace.projects.data.map(project => <Card key={project.id} className="project-card">
        <div className="project-card-top"><IconTile icon={FolderKanban} tone="blue" size="lg"/>{workspace.project?.id === project.id && <Badge tone="success">Selected</Badge>}</div>
        <h2>{project.name}</h2><p className="muted">{project.description || 'No description'}</p>
        <div className="card-actions">
          <Button variant="secondary" onClick={() => { workspace.selectProject(project.id); navigate('/connections'); }}>Open project</Button>
          <Button variant="ghost" aria-label={`Edit ${project.name}`} onClick={() => setEditing(project)} disabled={pending}><Pencil size={15}/></Button>
          <Button variant="ghost" aria-label={`Delete ${project.name}`} onClick={() => void remove(project)} disabled={pending}><Trash2 size={15}/></Button>
        </div>
      </Card>)}</div>}
  </>;
}

function ConnectionForm({ close }: { close: () => void }) {
  const workspace = useWorkspace();
  const [engine, setEngine] = useState<Connection['engine']>('mysql');
  const [port, setPort] = useState('3306');
  const [pending, setPending] = useState<'test' | 'save' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'test' ? 'test' : 'save';
    const fields = new FormData(event.currentTarget);
    const body = {
      name: String(fields.get('name')).trim(), engine, host: String(fields.get('host')).trim(), port: Number(port),
      database: String(fields.get('database')).trim(), username: String(fields.get('username')).trim(), password: String(fields.get('password')),
    };
    setPending(action); setMessage(''); setError('');
    try {
      if (action === 'test') {
        await request('/database/connections/validate', json('POST', body));
        setMessage('Connection verified successfully.');
      } else {
        const saved = await getData<Connection>(`${workspace.projectPath}/connections`, json('POST', body));
        await workspace.refreshConnections();
        workspace.selectConnection(saved.id);
        close();
      }
    } catch (error) { setError(errorMessage(error)); }
    finally { setPending(null); }
  }
  return <Card className="form-card">
    <SectionHeader title="New database connection" subtitle="Use a read-only account authorized on the server's database allowlist." icon={DatabaseZap} iconTone="green" action={<Button variant="ghost" aria-label="Close connection form" onClick={close} disabled={!!pending}><X size={16}/></Button>}/>
    {error && <Notice tone="error">{error}</Notice>}{message && <Notice tone="success">{message}</Notice>}
    <form className="form-stack" onSubmit={submit}>
      <div className="form-grid">
        <label>Connection name<input name="name" required maxLength={150} placeholder="Production reporting"/></label>
        <label>Database engine<select value={engine} onChange={e => { const value = e.target.value as Connection['engine']; setEngine(value); setPort(value === 'mysql' ? '3306' : '5432'); }}><option value="mysql">MySQL</option><option value="postgresql">PostgreSQL</option></select></label>
        <label>Hostname<input name="host" required placeholder="127.0.0.1"/></label>
        <label>Port<input name="port" type="number" min={1} max={65535} required value={port} onChange={e => setPort(e.target.value)}/></label>
        <label>Database name<input name="database" required placeholder="shop"/></label>
        <label>Username<input name="username" required autoComplete="off" placeholder="reader"/></label>
        <label>Password<input name="password" type="password" required autoComplete="new-password"/></label>
      </div>
      <div className="form-actions"><Button type="submit" value="test" variant="secondary" disabled={!!pending}>{pending === 'test' ? 'Testing…' : 'Test connection'}</Button><Button type="submit" value="save" disabled={!!pending}>{pending === 'save' ? 'Saving…' : 'Save connection'}</Button></div>
    </form>
  </Card>;
}

function EditConnectionForm({ connection, close }: { connection: Connection; close: () => void }) {
  const workspace = useWorkspace();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [username, setUsername] = useState(connection.username);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get('password'));
    setPending(true);
    setError('');
    try {
      await getData<Connection>(`${workspace.projectPath}/connections/${connection.id}`, json('PATCH', {
        name: String(fields.get('name')).trim(),
        username: username.trim(),
        ...(password ? { password } : {}),
      }));
      await workspace.refreshConnections();
      close();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }
  return <Card className="form-card">
    <SectionHeader title="Edit connection" subtitle={`${connection.database_name} · ${connection.host}:${connection.port}`} icon={DatabaseZap} iconTone="green"/>
    {error && <Notice tone="error">{error}</Notice>}
    <form className="form-stack" onSubmit={save}>
      <div className="form-grid">
        <label>Connection name<input name="name" required maxLength={150} defaultValue={connection.name}/></label>
        <label>Username<input name="username" required maxLength={128} autoComplete="off" value={username} onChange={e => setUsername(e.target.value)}/></label>
        <label>New password<input name="password" type="password" autoComplete="new-password" required={username.trim() !== connection.username} maxLength={1024}/></label>
      </div>
      <p className="muted">Leave the password empty to rename the connection. New credentials are tested before saving and disable index creation for this connection.</p>
      <div className="form-actions">
        <Button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save changes'}</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={close}>Cancel</Button>
      </div>
    </form>
  </Card>;
}

export function ConnectionsPage() {
  const workspace = useWorkspace();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Connection | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const navigate = useNavigate();
  async function toggleIndexPolicy(connection: Connection) {
    const enabled = !connection.allow_index_creation;
    if (enabled && !window.confirm(`Enable reviewed index creation for "${connection.name}"? AnalyzeDB can create recommended indexes after confirmation if the MySQL account has INDEX permission.`)) return;
    setPending(connection.id); setMessage(''); setError('');
    try {
      await getData<Connection>(`${workspace.projectPath}/connections/${connection.id}/index-policy`, json('PATCH', { enabled }));
      setMessage(enabled ? 'Reviewed index creation enabled.' : 'Reviewed index creation disabled.');
    } catch (error) { setError(errorMessage(error)); }
    finally { await workspace.refreshConnections(); setPending(null); }
  }
  async function run(connection: Connection, action: 'test' | 'delete') {
    if (action === 'delete' && !window.confirm(`Remove "${connection.name}" and its saved metadata and workload history?`)) return;
    setPending(connection.id); setMessage(''); setError('');
    try {
      const path = `${workspace.projectPath}/connections/${connection.id}`;
      await request(action === 'test' ? `${path}/test` : path, json(action === 'test' ? 'POST' : 'DELETE'));
      setMessage(action === 'test' ? `${connection.name} verified successfully.` : 'Connection removed.');
    } catch (error) { setError(errorMessage(error)); }
    finally { await workspace.refreshConnections(); setPending(null); }
  }
  return <>
    <div className="page-heading"><PageTitle title="Connections" description={workspace.project ? `Manage database connections for ${workspace.project.name}.` : 'Manage and test your database connections.'} icon={DatabaseZap} iconTone="green"/><Button onClick={() => setShowForm(true)} disabled={!workspace.project || !!pending || !!editing}><Plus size={16}/> Add connection</Button></div>
    {error && <Notice tone="error">{error}</Notice>}{message && <Notice tone="success">{message}</Notice>}
    {workspace.projects.isPending ? <Loading/> : workspace.projects.error ? <ErrorState error={workspace.projects.error} retry={() => void workspace.projects.refetch()}/> : !workspace.project ? <Empty title="Create a project first" description="A database connection must belong to a project." action={<Link className="button button-primary" to="/projects">Go to projects</Link>}/> : <>
      {showForm && <ConnectionForm key={workspace.project.id} close={() => setShowForm(false)}/>}
      {editing && <EditConnectionForm key={editing.id} connection={editing} close={() => setEditing(null)}/>}
      {workspace.connections.isPending ? <Loading/> : workspace.connections.error ? <ErrorState error={workspace.connections.error} retry={() => void workspace.connections.refetch()}/> : <Card>
        <SectionHeader title="Saved connections" action={<Button variant="ghost" aria-label="Refresh connections" onClick={() => void workspace.connections.refetch()}><RefreshCw size={15}/></Button>}/>
        <DataTable rows={workspace.connections.data ?? []} rowKey={row => row.id} empty="No connections yet. Add a database to get started." columns={[
          { title: 'Connection', render: row => <div className="table-identity"><IconTile icon={DatabaseZap} tone="green" size="sm"/><div><strong>{row.name}</strong><small>{row.database_name}</small></div></div> },
          { title: 'Engine', render: row => row.engine === 'mysql' ? 'MySQL' : 'PostgreSQL' },
          { title: 'Host', render: row => <code>{row.host}:{row.port}</code> },
          { title: 'Status', render: row => <Badge tone={row.connection_status === 'connected' ? 'success' : row.connection_status === 'failed' ? 'danger' : 'neutral'}>{row.connection_status}</Badge> },
          { title: 'Last tested', render: row => date(row.last_tested_at) },
          { title: 'Index creation', render: row => row.engine === 'mysql' ? <div className="table-actions"><Badge tone={row.allow_index_creation ? 'success' : 'neutral'}>{row.allow_index_creation ? 'Enabled' : 'Disabled'}</Badge><Button variant="secondary" disabled={!!pending || !!editing} onClick={() => void toggleIndexPolicy(row)}>{row.allow_index_creation ? 'Disable' : 'Enable'}</Button></div> : '—' },
          { title: 'Actions', render: row => <div className="table-actions">
            <Button variant="secondary" onClick={() => { workspace.selectConnection(row.id); navigate('/schema'); }}>Explore</Button>
            <Button variant="ghost" disabled={!!pending} onClick={() => void run(row, 'test')}>{pending === row.id ? 'Working…' : 'Test'}</Button>
            <Button variant="ghost" aria-label={`Edit ${row.name}`} disabled={!!pending || showForm || !!editing} onClick={() => {setEditing(row); setError(''); setMessage(''); window.scrollTo(0, 0);}}><Pencil size={15}/></Button>
            <Button variant="ghost" aria-label={`Delete ${row.name}`} disabled={!!pending || !!editing} onClick={() => void run(row, 'delete')}><Trash2 size={15}/></Button>
          </div> },
        ]}/>
      </Card>}
    </>}
  </>;
}
