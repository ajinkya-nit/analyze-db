import { useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { DatabaseZap, History, Layers3, Network, RefreshCw, Search, Table2, Columns3, Eye, Plus, Minus, Pencil } from 'lucide-react';
import { getData, json, type ChangeReport, type RelationshipReport, type SchemaObject, type SchemaSummary, type Snapshot } from './api';
import { useDatabaseQuery, useWorkspace } from './workspace';
import { Badge, Button, Card, PageTitle, SectionHeader } from './components/ui';
import { IconTile } from './components/IconTile';
import { DataTable, Empty, ErrorState, JsonDetails, Loading, Notice, StatGrid, date, errorMessage, label, number } from './components/data';

export function DiscoverSchema() {
  const workspace = useWorkspace();
  const discovery = useMutation({
    mutationFn: () => getData<{ objectCount: number }>(`${workspace.databasePath}/schema/discover`, json('POST', {})),
    onSuccess: () => workspace.refreshDatabase(),
  });
  return <div className="discovery-action">
    <Button onClick={() => discovery.mutate()} disabled={discovery.isPending}><RefreshCw size={15} className={discovery.isPending ? 'spinner' : undefined}/>{discovery.isPending ? 'Discovering…' : 'Discover schema'}</Button>
    {discovery.error && <Notice tone="error">{errorMessage(discovery.error)}</Notice>}
    {discovery.isSuccess && <Notice tone="success">{discovery.data.objectCount} {discovery.data.objectCount === 1 ? 'object' : 'objects'} discovered. Snapshot saved.</Notice>}
  </div>;
}

function SchemaDetails({ object }: { object: SchemaObject }) {
  const [tab, setTab] = useState<'columns' | 'indexes' | 'relationships' | 'statistics'>('columns');
  const metadata = object.metadata;
  return <Card className="schema-details">
    <SectionHeader title={object.object_name} subtitle={`${object.schema_name} · ${object.object_type}`} icon={Table2} iconTone="blue" action={<Badge>{number(metadata.tableDetails?.estimatedRows)} estimated rows</Badge>}/>
    <div className="tab-list" aria-label="Schema details">{(['columns','indexes','relationships','statistics'] as const).map(item => <button key={item} type="button" aria-pressed={tab === item} onClick={() => setTab(item)}>{label(item)}</button>)}</div>
    {tab === 'columns' && <DataTable rows={metadata.columns ?? []} rowKey={column => column.columnName} empty="No columns in saved metadata." columns={[
      { title: 'Column', render: column => <code>{column.columnName}</code> },
      { title: 'Type', render: column => <code>{column.columnType ?? column.dataType}</code> },
      { title: 'Nullable', render: column => column.isNullable == null ? '—' : column.isNullable ? 'Yes' : 'No' },
      { title: 'Key', render: column => column.isPrimaryKey || metadata.primaryKeys?.some(key => key.columnName === column.columnName) ? <Badge tone="success">Primary</Badge> : metadata.foreignKeys?.some(key => key.columnName === column.columnName) ? <Badge>Foreign</Badge> : '—' },
      { title: 'Default', render: column => column.defaultValue == null ? '—' : String(column.defaultValue) },
    ]}/>}
    {tab === 'indexes' && <DataTable rows={metadata.indexes ?? []} rowKey={index => index.indexName} columns={[
      { title: 'Index', render: index => <code>{index.indexName}</code> },
      { title: 'Columns', render: index => index.columns.map(part => part.columnName ?? part.expression ?? 'expression').join(', ') },
      { title: 'Type', render: index => index.indexType },
      { title: 'Unique', render: index => index.isUnique ? 'Yes' : 'No' },
      { title: 'Visible', render: index => index.isVisible === false ? <Badge tone="warning">No</Badge> : 'Yes' },
    ]}/>}
    {tab === 'relationships' && <DataTable rows={metadata.foreignKeys ?? []} rowKey={(_, i) => i} columns={[
      { title: 'Constraint', render: fk => fk.constraintName }, { title: 'Column', render: fk => <code>{fk.columnName}</code> },
      { title: 'References', render: fk => <code>{fk.referencedSchema}.{fk.referencedTable}.{fk.referencedColumn}</code> },
    ]}/>}
    {tab === 'statistics' && <><StatGrid items={[
      { label: 'Estimated rows', value: number(metadata.tableDetails?.estimatedRows), icon: Table2, iconTone: 'blue' },
      { label: 'Data bytes', value: number(metadata.tableDetails?.dataLengthBytes), icon: DatabaseZap, iconTone: 'green' },
      { label: 'Index bytes', value: number(metadata.tableDetails?.indexLengthBytes), icon: Layers3, iconTone: 'violet' },
    ]}/><JsonDetails value={metadata.columnStatistics ?? []} title="Column statistics and histograms"/>{metadata.viewDetails && <JsonDetails value={metadata.viewDetails} title="View details"/>}</>}
  </Card>;
}

export function SchemaPage() {
  const schema = useDatabaseQuery<SchemaObject[]>('/schema');
  const summary = useDatabaseQuery<SchemaSummary>('/schema/summary');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('');
  const objects = schema.data ?? [];
  const filtered = objects.filter(object => `${object.schema_name}.${object.object_name}`.toLowerCase().includes(search.toLowerCase()));
  const objectKey = (object: SchemaObject) => `${object.schema_name}.${object.object_name}`;
  const current = filtered.find(object => objectKey(object) === selected) ?? filtered[0];
  return <>
    <div className="page-heading"><PageTitle title="Schema explorer" description="Discover and inspect tables, columns, views and indexes." icon={Table2} iconTone="blue"/><DiscoverSchema/></div>
    {schema.isPending ? <Loading/> : schema.error ? <ErrorState error={schema.error} retry={() => void schema.refetch()}/> : !objects.length ? <Empty title="Schema has not been discovered" description="Use Discover schema to retrieve metadata and create the first snapshot."/> : <>
      {summary.data && <StatGrid items={[{ label: 'Tables', value: summary.data.tableCount, icon: Table2, iconTone: 'blue' },{ label: 'Views', value: summary.data.viewCount, icon: Eye, iconTone: 'blue' },{ label: 'Columns', value: summary.data.columnCount, icon: Columns3, iconTone: 'blue' },{ label: 'Indexes', value: summary.data.indexCount, icon: Layers3, iconTone: 'violet' }]}/>}
      <div className="schema-layout">
        <Card className="schema-browser">
          <SectionHeader title="Database objects" action={<Badge>{filtered.length}</Badge>}/>
          <label className="search-input"><Search size={15}/><input aria-label="Search schema objects" value={search} onChange={e => setSearch(e.target.value)} placeholder="Filter tables and views"/></label>
          <div className="schema-object-list">{filtered.map(object => <button type="button" key={objectKey(object)} className={current === object ? 'selected' : ''} onClick={() => setSelected(objectKey(object))}><IconTile icon={Table2} tone="blue" size="sm"/><div><strong>{object.object_name}</strong><small>{object.schema_name} · {object.object_type}</small></div></button>)}{!filtered.length && <p className="muted empty-inline">No matching objects.</p>}</div>
        </Card>
        {current ? <SchemaDetails key={objectKey(current)} object={current}/> : <Empty title="No matching schema objects" description="Change your search to find an object."/>}
      </div>
    </>}
  </>;
}

function RelationshipDiagram({ report }: { report: RelationshipReport }) {
  const { nodes, edges } = useMemo(() => {
    const ids = [...new Set([...report.nodes.map(node => node.id), ...report.edges.flatMap(edge => [edge.source,edge.target]), ...report.viewDependencyEdges.flatMap(edge => [edge.source,edge.target])])];
    const nodes: Node[] = ids.map((id, index) => ({
      id, position: { x: (index % 3) * 300, y: Math.floor(index / 3) * 120 },
      data: { label: id }, style: { width: 225, background: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)', fontFamily: 'var(--font-mono)', fontSize: 11 },
    }));
    const edges: Edge[] = [
      ...report.edges.map((edge, i) => ({ id: `fk-${i}`, source: edge.source, target: edge.target, label: edge.constraintName, markerEnd: { type: 'arrowclosed' as const }, style: { stroke: 'var(--accent)' }, labelStyle: { fill: 'var(--text)', fontSize: 9 }, labelBgStyle: { fill: 'var(--surface)' } })),
      ...report.viewDependencyEdges.map((edge, i) => ({ id: `view-${i}`, source: edge.source, target: edge.target, label: 'view dependency', animated: true })),
    ];
    return { nodes, edges };
  }, [report]);
  return <div className="relationship-canvas"><ReactFlow defaultNodes={nodes} defaultEdges={edges} fitView nodesConnectable={false} deleteKeyCode={null} minZoom={0.1} maxZoom={2}><Background gap={18}/><Controls showInteractive={false}/><MiniMap pannable zoomable nodeColor="var(--accent)" maskColor="var(--surface-raised)"/></ReactFlow></div>;
}
export function RelationshipsPage() {
  const query = useDatabaseQuery<RelationshipReport>('/schema/relationships');
  return <>
    <div className="page-heading"><PageTitle title="Relationships" description="Explore declared foreign keys and view dependencies." icon={Network} iconTone="blue"/><DiscoverSchema/></div>
    {query.isPending ? <Loading/> : query.error ? <ErrorState error={query.error} retry={() => void query.refetch()}/> : !query.data?.nodes.length ? <Empty title="No schema objects" description="Discover your schema before viewing relationships."/> : <>
      <StatGrid items={[{ label: 'Objects', value: query.data.statistics.nodeCount, icon: Table2, iconTone: 'blue' },{ label: 'Relationships', value: query.data.statistics.relationshipCount, icon: Network, iconTone: 'blue' },{ label: 'Isolated objects', value: query.data.statistics.isolatedNodeCount, icon: Table2, iconTone: 'neutral' },{ label: 'View dependencies', value: query.data.statistics.viewDependencyCount, icon: Eye, iconTone: 'violet' }]}/>
      <Card><SectionHeader title="Relationship diagram" subtitle="Drag nodes, zoom and pan to explore the schema." icon={Network} iconTone="blue"/><RelationshipDiagram key={JSON.stringify([query.data.nodes.map(n => n.id), query.data.edges, query.data.viewDependencyEdges])} report={query.data}/></Card>
      <Card className="spaced-card"><SectionHeader title="Foreign keys"/><DataTable rows={query.data.edges} rowKey={(_, i) => i} columns={[
        { title: 'Source', render: edge => <code>{edge.source}</code> }, { title: 'Target', render: edge => <code>{edge.target}</code> },
        { title: 'Constraint', render: edge => edge.constraintName },{ title: 'Columns', render: edge => edge.columns.map(c => `${c.sourceColumn} → ${c.targetColumn}`).join(', ') },
      ]}/></Card>
      {query.data.viewDependencyEdges.length > 0 && <Card className="spaced-card"><SectionHeader title="View dependencies"/><DataTable rows={query.data.viewDependencyEdges} rowKey={(_, i) => i} columns={[{ title: 'View', render: row => row.source },{ title: 'Referenced object', render: row => row.target }]}/></Card>}
    </>}
  </>;
}

export function HistoryPage() {
  const snapshots = useDatabaseQuery<Snapshot[]>('/schema/snapshots');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const list = snapshots.data ?? [];
  const old = list.find(item => item.id === from) ?? list[1];
  const current = list.find(item => item.id === to) ?? list[0];
  const valid = !!old && !!current && Number(old.snapshot_number) < Number(current.snapshot_number);
  const changes = useDatabaseQuery<ChangeReport>(
    `/schema/changes?fromSnapshotId=${encodeURIComponent(old?.id ?? '')}&toSnapshotId=${encodeURIComponent(current?.id ?? '')}`, valid,
  );
  return <>
    <div className="page-heading"><PageTitle title="Schema history" description="Review metadata snapshots and compare structural changes over time." icon={History} iconTone="blue"/><DiscoverSchema/></div>
    {snapshots.isPending ? <Loading/> : snapshots.error ? <ErrorState error={snapshots.error} retry={() => void snapshots.refetch()}/> : <Card>
      <SectionHeader title="Saved snapshots" icon={Layers3} iconTone="blue"/>
      <DataTable rows={list} rowKey={row => row.id} empty="Discover your schema to create a snapshot." columns={[
        { title: 'Snapshot', render: row => `#${row.snapshot_number}` }, { title: 'Created', render: row => date(row.created_at) }, { title: 'Objects', render: row => number(row.object_count), numeric: true },
      ]}/>
    </Card>}
    {list.length >= 2 && <Card className="spaced-card">
      <SectionHeader title="Compare snapshots" subtitle="Choose two versions in chronological order."/>
      <div className="form-grid"><label>Earlier snapshot<select value={old?.id ?? ''} onChange={e => setFrom(e.target.value)}>{list.map(row => <option key={row.id} value={row.id}>#{row.snapshot_number} · {date(row.created_at)}</option>)}</select></label><label>Later snapshot<select value={current?.id ?? ''} onChange={e => setTo(e.target.value)}>{list.map(row => <option key={row.id} value={row.id}>#{row.snapshot_number} · {date(row.created_at)}</option>)}</select></label></div>
      {!valid ? <Notice>Choose an earlier snapshot and a newer snapshot.</Notice> : changes.isPending ? <Loading/> : changes.error ? <ErrorState error={changes.error} retry={() => void changes.refetch()}/> : changes.data && <>
        <div className="spaced-card"><StatGrid items={[{ label: 'Total changes', value: changes.data.totalChanges, icon: History, iconTone: 'blue' },{ label: 'Added objects', value: changes.data.counts.addedObjects, icon: Plus, iconTone: 'green' },{ label: 'Removed objects', value: changes.data.counts.removedObjects, icon: Minus, iconTone: 'rose' },{ label: 'Modified objects', value: changes.data.counts.modifiedObjects, icon: Pencil, iconTone: 'amber' }]}/></div>
        {!changes.data.hasChanges ? <Notice tone="success">No structural changes detected.</Notice> : <>
          <DataTable rows={Object.entries(changes.data.counts).filter(([,count]) => count > 0)} rowKey={row => row[0]} columns={[{ title: 'Change', render: row => label(row[0]) },{ title: 'Count', render: row => row[1], numeric: true }]}/>
          {(['added','removed','modified'] as const).map(kind => changes.data?.objects[kind].length ? <JsonDetails key={kind} title={`${label(kind)} objects`} value={changes.data.objects[kind]}/> : null)}
        </>}
      </>}
    </Card>}
  </>;
}
