import { LayoutDashboard, FolderKanban, Database, Table2, Network, History, Code2, GitBranch, Activity, Layers3, Lightbulb, HeartPulse, Settings } from 'lucide-react';

export const groups = [
  { name: 'Workspace', items: [
    { path: '/', title: 'Overview', icon: LayoutDashboard, description: 'Database health, performance and recommendations.' },
    { path: '/projects', title: 'Projects', icon: FolderKanban, description: 'Organize your applications and databases.' },
    { path: '/connections', title: 'Connections', icon: Database, description: 'Manage and test your database connections.' },
  ] },
  { name: 'Schema intelligence', items: [
    { path: '/schema', title: 'Schema explorer', icon: Table2, description: 'Explore tables, columns, views, and keys.' },
    { path: '/relationships', title: 'Relationships', icon: Network, description: 'Explore foreign keys and table relationships.' },
    { path: '/history', title: 'Schema history', icon: History, description: 'Review and compare database schema snapshots.' },
  ] },
  { name: 'Performance', items: [
    { path: '/sql', title: 'SQL analyzer', icon: Code2, description: 'Analyze SQL queries and investigate bottlenecks.' },
    { path: '/plans', title: 'Execution plans', icon: GitBranch, description: 'Inspect how the optimizer plans query execution.' },
    { path: '/workload', title: 'Workload analytics', icon: Activity, description: 'Understand query frequency, execution time and trends.' },
  ] },
  { name: 'Optimization', items: [
    { path: '/indexes', title: 'Index intelligence', icon: Layers3, description: 'Review index structures and existing coverage.' },
    { path: '/recommendations', title: 'Recommendations', icon: Lightbulb, description: 'Review evidence-based index suggestions.' },
    { path: '/health', title: 'Database health', icon: HeartPulse, description: 'Prioritize optimization findings and structural issues.' },
  ] },
  { name: '', items: [{ path: '/settings', title: 'Settings', icon: Settings, description: 'Manage your workspace preferences.' }] },
];

export const pages = groups.flatMap(group => group.items);
