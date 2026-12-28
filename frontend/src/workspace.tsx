import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getData, type Analysis, type Connection, type Project, type User } from './api';

function readSelection(key: string) {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function saveSelection(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Browser storage is optional. */ }
}

function useWorkspaceState(user: User) {
  const client = useQueryClient();
  const root = ['workspace', user.id] as const;
  const projectKey = `adb-project-${user.id}`;
  const [preferredProject, setPreferredProject] = useState(() => readSelection(projectKey));
  const [preferredConnection, setPreferredConnection] = useState('');
  const projects = useQuery({ queryKey: [...root, 'projects'], queryFn: ({ signal }) => getData<Project[]>('/projects', { signal }) });
  const project = projects.data?.find(p => p.id === preferredProject) ?? projects.data?.[0];
  const projectPath = project ? `/projects/${encodeURIComponent(project.id)}` : '';
  const connections = useQuery({
    queryKey: [...root, 'connections', project?.id],
    enabled: !!project,
    queryFn: ({ signal }) => getData<Connection[]>(`${projectPath}/connections`, { signal }),
  });
  const storedConnection = project ? readSelection(`adb-connection-${user.id}-${project.id}`) : '';
  const connection = connections.data?.find(c => c.id === preferredConnection)
    ?? connections.data?.find(c => c.id === storedConnection) ?? connections.data?.[0];
  const databasePath = connection ? `${projectPath}/connections/${encodeURIComponent(connection.id)}` : '';
  const databaseKey = [...root, 'database', project?.id, connection?.id] as const;
  const analysisKey = [...root, 'analysis', project?.id, connection?.id] as const;
  const analysis = useQuery<{ sql: string; result: Analysis } | null>({
    queryKey: analysisKey, queryFn: () => null, enabled: false, gcTime: Infinity,
  });
  function selectProject(id: string) {
    setPreferredProject(id);
    saveSelection(projectKey, id);
    setPreferredConnection('');
  }
  function selectConnection(id: string) {
    setPreferredConnection(id);
    if (project) saveSelection(`adb-connection-${user.id}-${project.id}`, id);
  }
  return {
    user, root, projects, project, projectPath, connections, connection, databasePath, databaseKey,
    selectProject, selectConnection, analysis: analysis.data,
    saveAnalysis: (sql: string, result: Analysis) => client.setQueryData(analysisKey, { sql, result }),
    refreshProjects: () => client.invalidateQueries({ queryKey: [...root, 'projects'] }),
    refreshConnections: () => client.invalidateQueries({ queryKey: [...root, 'connections', project?.id] }),
    refreshDatabase: () => client.invalidateQueries({ queryKey: databaseKey }),
    refreshHistory: () => client.invalidateQueries({ queryKey: [...databaseKey, '/query-performance/history'] }),
  };
}

const WorkspaceContext = createContext<ReturnType<typeof useWorkspaceState> | null>(null);
export function WorkspaceProvider({ user, children }: { user: User; children: ReactNode }) {
  const workspace = useWorkspaceState(user);
  return <WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider>;
}
export function useWorkspace() {
  const workspace = useContext(WorkspaceContext);
  if (!workspace) throw new Error('Workspace context is missing.');
  return workspace;
}
export function useDatabaseQuery<T>(suffix: string, enabled = true) {
  const { databasePath, databaseKey } = useWorkspace();
  return useQuery({
    queryKey: [...databaseKey, suffix],
    enabled: !!databasePath && enabled,
    queryFn: ({ signal }) => getData<T>(`${databasePath}${suffix}`, { signal }),
  });
}
