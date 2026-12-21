import { LayoutDashboard, FolderKanban, DatabaseZap, Table2, Network, History, Code2, GitBranch, Activity, Layers3, Lightbulb, HeartPulse, Settings } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { IconTone } from './components/IconTile';

type NavigationItem = {
  path: string;
  title: string;
  icon: LucideIcon;
  iconTone: IconTone;
  description: string;
};

export const groups: { name: string; items: NavigationItem[] }[] = [
  { name: 'Workspace', items: [
    { path: '/', title: 'Overview', icon: LayoutDashboard, iconTone: 'green', description: 'Database health, performance and recommendations.' },
    { path: '/projects', title: 'Projects', icon: FolderKanban, iconTone: 'blue', description: 'Organize your applications and databases.' },
    { path: '/connections', title: 'Connections', icon: DatabaseZap, iconTone: 'green', description: 'Manage and test your database connections.' },
  ] },
  { name: 'Schema intelligence', items: [
    { path: '/schema', title: 'Schema explorer', icon: Table2, iconTone: 'blue', description: 'Explore tables, columns, views, and keys.' },
    { path: '/relationships', title: 'Relationships', icon: Network, iconTone: 'blue', description: 'Explore foreign keys and table relationships.' },
    { path: '/history', title: 'Schema history', icon: History, iconTone: 'blue', description: 'Review and compare database schema snapshots.' },
  ] },
  { name: 'Performance', items: [
    { path: '/sql', title: 'SQL analyzer', icon: Code2, iconTone: 'violet', description: 'Analyze SQL queries and investigate bottlenecks.' },
    { path: '/plans', title: 'Execution plans', icon: GitBranch, iconTone: 'violet', description: 'Inspect how the optimizer plans query execution.' },
    { path: '/workload', title: 'Workload analytics', icon: Activity, iconTone: 'violet', description: 'Understand query frequency, execution time and trends.' },
  ] },
  { name: 'Optimization', items: [
    { path: '/indexes', title: 'Index intelligence', icon: Layers3, iconTone: 'violet', description: 'Review index structures and existing coverage.' },
    { path: '/recommendations', title: 'Recommendations', icon: Lightbulb, iconTone: 'amber', description: 'Review evidence-based index suggestions.' },
    { path: '/health', title: 'Database health', icon: HeartPulse, iconTone: 'green', description: 'Prioritize optimization findings and structural issues.' },
  ] },
  { name: '', items: [{ path: '/settings', title: 'Settings', icon: Settings, iconTone: 'neutral', description: 'Manage your workspace preferences.' }] },
];

export const pages = groups.flatMap(group => group.items);
