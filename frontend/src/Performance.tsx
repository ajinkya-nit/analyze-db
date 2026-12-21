import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, Code2, Copy, GitBranch, Layers3, Lightbulb, Play, Table2, ListFilter, AlertTriangle } from 'lucide-react';
import { getData, json, type Analysis, type Candidate, type IndexReport, type SchemaObject } from './api';
import { useDatabaseQuery, useWorkspace } from './workspace';
import { Badge, Button, Card, PageTitle, SectionHeader } from './components/ui';
import { IconTile } from './components/IconTile';
import { DataTable, Empty, ErrorState, Findings, Limitations, Loading, Notice, StatGrid, errorMessage, label, number } from './components/data';

function PlanPanel({ analysis }: { analysis: Analysis }) {
  const plan = analysis.executionPlan;
  return <>
    <StatGrid items={[
      { label: 'Tables accessed', value: plan.tableCount, icon: Table2, iconTone: 'blue' },
      { label: 'Plan findings', value: plan.findingCount, icon: AlertTriangle, iconTone: 'amber' },
      { label: 'Temporary table', value: plan.operations ? plan.operations.usesTemporaryTable ? 'Yes' : 'No' : '—', icon: Table2, iconTone: 'violet' },
      { label: 'Filesort', value: plan.operations ? plan.operations.usesFilesort ? 'Yes' : 'No' : '—', icon: ListFilter, iconTone: 'violet' },
    ]}/>
    <Card>
      <SectionHeader title="Table access plan" subtitle={`${analysis.analysisMethod} · Optimizer estimates`} icon={GitBranch} iconTone="violet"/>
      <DataTable rows={plan.tableAccesses} rowKey={(_, i) => i} empty="The optimizer returned no table-access entries." columns={[
        { title: 'Table', render: row => <code>{row.tableName}</code> },
        { title: 'Access method', render: row => <Badge tone={['ALL','Seq Scan'].includes(row.accessType) ? 'warning' : 'neutral'}>{row.accessType ?? '—'}</Badge> },
        { title: 'Chosen index', render: row => <code>{row.chosenKey ?? '—'}</code> },
        { title: 'Possible indexes', render: row => row.possibleKeys?.join(', ') || '—' },
        { title: 'Est. rows', render: row => number(row.estimatedRows), numeric: true },
        { title: 'Filtered %', render: row => number(row.filteredPercentage), numeric: true },
      ]}/>
      <Limitations items={[...(plan.limitations ?? []), ...(analysis.limitations ?? [])]}/>
    </Card>
    <Card className="spaced-card"><SectionHeader title="Execution plan findings" icon={Activity} iconTone="violet"/><Findings items={plan.findings}/></Card>
    {analysis.advancedIntelligence && <Card className="spaced-card">
      <SectionHeader title="SQL structure findings" icon={Code2} iconTone="violet"/>
      <Findings items={analysis.advancedIntelligence.findings}/>
      <details className="limitations"><summary>Query fingerprint</summary><code className="break-code">{analysis.advancedIntelligence.queryFingerprint}</code></details>
      <Limitations items={analysis.advancedIntelligence.limitations}/>
    </Card>}
  </>;
}

const SqlEditor = lazy(() => import('./SqlEditor'));
const emptySchema: SchemaObject[] = [];

export function SQLPage({ theme }: { theme: 'light' | 'dark' }) {
  const workspace = useWorkspace();
  const [sql, setSql] = useState(workspace.analysis?.sql ?? '');
  const schema = useDatabaseQuery<SchemaObject[]>('/schema');
  const analysis = useMutation({
    mutationFn: (statement: string) => getData<Analysis>(`${workspace.databasePath}/query-performance/analyze`, json('POST', { sql: statement })),
    onSuccess: (result, statement) => workspace.saveAnalysis(statement, result),
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    const statement = sql.trim().replace(/;\s*$/, '');
    if (statement && statement.length <= 20000) analysis.mutate(statement);
  }
  return <>
    <div className="page-heading"><PageTitle title="SQL analyzer" description="Investigate SELECT query performance using database execution plans." icon={Code2} iconTone="violet"/><Badge tone="success">EXPLAIN only</Badge></div>
    <Card className="editor-card">
      <SectionHeader title="SQL query" subtitle={`${workspace.connection?.database_name} · ${workspace.connection?.engine === 'mysql' ? 'MySQL' : 'PostgreSQL'}`} icon={Code2} iconTone="violet"/>
      <form onSubmit={submit} className="form-stack">
        <Suspense fallback={<Loading message="Loading SQL editor…"/>}>
          <SqlEditor value={sql} onChange={setSql} engine={workspace.connection?.engine ?? 'mysql'} database={workspace.connection?.database_name ?? ''} objects={schema.data ?? emptySchema} theme={theme}/>
        </Suspense>
        <div className="editor-footer"><span className="muted">{sql.length.toLocaleString()} / 20,000 characters · {schema.data?.length ? 'Schema autocomplete available' : 'Discover schema for autocomplete'}</span><div className="form-actions"><Button type="button" variant="secondary" onClick={() => setSql('')} disabled={analysis.isPending}>Clear</Button><Button type="submit" disabled={!sql.trim() || sql.length > 20000 || analysis.isPending}><Play size={15}/>{analysis.isPending ? 'Analyzing…' : 'Analyze query'}</Button></div></div>
      </form>
      {analysis.error && <Notice tone="error">{errorMessage(analysis.error)}</Notice>}
    </Card>
    {analysis.isPending && <Loading message="Requesting an execution plan…"/>}
    {workspace.analysis && <div className="spaced-card">
      <div className="analysis-toolbar"><Badge tone="success">Analysis available</Badge><span className="muted">{workspace.analysis.sql !== sql.trim() ? 'Showing the most recent successful analysis' : 'Latest analysis for this connection'}</span><Link to="/recommendations" className="button button-secondary">Index recommendations</Link><Link to="/plans" className="button button-secondary">Execution plan</Link></div>
      <PlanPanel analysis={workspace.analysis.result}/>
    </div>}
  </>;
}

export function PlansPage() {
  const { analysis } = useWorkspace();
  return <>
    <div className="page-heading"><PageTitle title="Execution plans" description="Review optimizer table access, selected indexes and estimated rows." icon={GitBranch} iconTone="violet"/><Link className="button button-primary" to="/sql"><Code2 size={15}/> Analyze SQL</Link></div>
    {analysis ? <><Card className="form-card"><SectionHeader title="Analyzed query"/><pre className="code-block">{analysis.sql}</pre></Card><PlanPanel analysis={analysis.result}/></> : <Empty title="No execution plan yet" description="Analyze a SELECT query on the selected connection to inspect its plan." action={<Link className="button button-primary" to="/sql">Open SQL analyzer</Link>}/>}
  </>;
}

function CandidateCard({ candidate }: { candidate: Candidate }) {
  const [copyStatus, setCopyStatus] = useState('');
  async function copySql() {
    if (!candidate.suggestedSql) return;
    try { await navigator.clipboard.writeText(candidate.suggestedSql); setCopyStatus('Copied SQL'); }
    catch { setCopyStatus('Select and copy the SQL manually.'); }
  }
  return <Card className="candidate-card">
    <SectionHeader title={`${candidate.schemaName}.${candidate.tableName}`} subtitle={candidate.indexName} icon={Layers3} iconTone="violet" action={<Badge tone={candidate.isRecommendedForReview ? 'success' : 'neutral'}>{candidate.isRecommendedForReview ? 'Review recommended' : 'Review only'}</Badge>}/>
    <div className="candidate-score"><strong>{number(candidate.score)} / 100</strong><Badge tone={candidate.confidence === 'high' ? 'success' : candidate.confidence === 'medium' ? 'warning' : 'neutral'}>{label(candidate.confidence ?? 'unknown')} confidence</Badge><span className="muted">{label(candidate.existingIndexCoverage?.status ?? 'unknown coverage')}</span></div>
    <div className="candidate-columns">{candidate.columns.map((column, i) => <Badge key={`${column}-${i}`}>{column} {candidate.directions?.[i]}</Badge>)}</div>
    {candidate.suggestedSql && <div className="sql-suggestion"><pre className="code-block">{candidate.suggestedSql}</pre><Button variant="secondary" onClick={() => void copySql()}><Copy size={14}/> Copy SQL</Button>{copyStatus && <span role="status">{copyStatus}</span>}</div>}
    {!!candidate.columnDetails?.length && <DataTable rows={candidate.columnDetails} rowKey={(_, i) => i} columns={[
      { title: 'Column', render: row => row.columnName }, { title: 'Predicate', render: row => row.predicateType },
      { title: 'Selectivity', render: row => row.selectivity?.selectivity == null ? '—' : `${number(row.selectivity.selectivity * 100)}%` },
      { title: 'Est. matching rows', render: row => number(row.selectivity?.estimatedMatchingRows) },
      { title: 'Evidence', render: row => row.selectivity?.source ?? 'Unavailable' },
    ]}/>}
    {!!candidate.warnings?.length && <Notice>{candidate.warnings.join(' ')}</Notice>}
    {candidate.scoreBreakdown && <details className="limitations"><summary>Score breakdown</summary><DataTable rows={Object.entries(candidate.scoreBreakdown)} rowKey={row => row[0]} columns={[{ title: 'Factor', render: row => label(row[0]) }, { title: 'Score', render: row => number(row[1].score) }, { title: 'Reason', render: row => row[1].reason }]}/></details>}
    <Limitations items={candidate.limitations}/>
  </Card>;
}

export function RecommendationsPage() {
  const { analysis, connection } = useWorkspace();
  const [onlyRecommended, setOnlyRecommended] = useState(false);
  const result = analysis?.result.indexRecommendations;
  return <>
    <div className="page-heading"><PageTitle title="Index recommendations" description="Review evidence, candidate columns, scores and suggested index SQL." icon={Lightbulb} iconTone="amber"/><Link className="button button-primary" to="/sql">Analyze query</Link></div>
    {connection?.engine === 'postgresql' ? <Empty title="MySQL recommendations only" description="PostgreSQL execution plans are supported. Index candidate scoring currently uses the MySQL intelligence engine."/> : !result ? <Empty title="Analyze a query to generate recommendations" description="Advisory index candidates are based on the most recent SQL analysis for this connection." action={<Link className="button button-primary" to="/sql">Open SQL analyzer</Link>}/> : <>
      <Notice>Suggested SQL is advisory. Review performance, storage and write overhead before applying an index yourself.</Notice>
      <StatGrid items={[{ label: 'Candidates', value: result.candidateCount, icon: Layers3, iconTone: 'violet' },{ label: 'Recommended for review', value: result.recommendedCount, icon: Lightbulb, iconTone: 'amber' }]}/>
      <label className="filter-checkbox"><input type="checkbox" checked={onlyRecommended} onChange={e => setOnlyRecommended(e.target.checked)}/> Recommended candidates only</label>
      <div className="stack">{result.candidates.filter(candidate => !onlyRecommended || candidate.isRecommendedForReview).map((candidate,i) => <CandidateCard key={`${candidate.indexName}-${i}`} candidate={candidate}/>)}{!result.candidates.some(candidate => !onlyRecommended || candidate.isRecommendedForReview) && <Empty title="No matching candidates" description="The analyzer did not return candidates matching this filter."/>}</div>
    </>}
  </>;
}

export function IndexesPage() {
  const report = useDatabaseQuery<IndexReport>('/schema/index-intelligence');
  return <>
    <div className="page-heading"><PageTitle title="Index intelligence" description="Inspect duplicate, redundant and invisible indexes and foreign-key coverage." icon={Layers3} iconTone="violet"/><Link className="button button-secondary" to="/schema">Explore schema</Link></div>
    {report.isPending ? <Loading/> : report.error ? <ErrorState error={report.error} retry={() => void report.refetch()}/> : report.data && <>
      <StatGrid items={[{ label: 'Tables analyzed', value: report.data.tableCount, icon: Table2, iconTone: 'blue' },{ label: 'Indexes', value: report.data.indexCount, icon: Layers3, iconTone: 'violet' },{ label: 'Findings', value: report.data.findingCount, icon: AlertTriangle, iconTone: 'amber' }]}/>
      <Card><SectionHeader title="Index findings" icon={Layers3} iconTone="violet"/>{report.data.tableCount === 0 ? <Notice>Discover the schema to analyze indexes.</Notice> : <Findings items={report.data.findings}/>}<Limitations items={report.data.limitations}/></Card>
      <Card className="spaced-card"><SectionHeader title="Coverage by table"/><DataTable rows={report.data.tables} rowKey={(_,i) => i} columns={[
        { title: 'Table', render: row => <code>{row.schemaName}.{row.tableName}</code> }, { title: 'Indexes', render: row => row.indexCount, numeric: true },
        { title: 'Foreign keys', render: row => row.foreignKeyCount, numeric: true },{ title: 'Findings', render: row => row.findings.length ? <Badge tone="warning">{row.findings.length}</Badge> : <Badge tone="success">0</Badge> },
      ]}/></Card>
    </>}
  </>;
}
