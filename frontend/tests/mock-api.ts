import type { Page } from '@playwright/test';

const user = { id:'user-1', name:'Test Developer', email:'developer@example.com' };
const project = { id:'project-1', name:'Store', description:'Store database' };
const connection = { id:'mysql-1', project_id:project.id, name:'Reporting', engine:'mysql', host:'127.0.0.1', port:3306, database_name:'shop', username:'reader', connection_status:'connected', last_tested_at:'2026-01-01T10:00:00Z', allow_index_creation:false };
const schema = [
  { id:'o1', schema_name:'shop', object_name:'customers', object_type:'table', metadata:{columns:[{columnName:'id',dataType:'int',isPrimaryKey:true,isNullable:false,position:1}],indexes:[{indexName:'PRIMARY',indexType:'BTREE',isPrimary:true,isUnique:true,columns:[{columnName:'id',position:1}]}],foreignKeys:[],tableDetails:{estimatedRows:25}} },
  { id:'o2', schema_name:'shop', object_name:'orders', object_type:'table', metadata:{columns:[{columnName:'customer_id',dataType:'int',position:1}],indexes:[],foreignKeys:[{constraintName:'fk_customer',columnName:'customer_id',referencedSchema:'shop',referencedTable:'customers',referencedColumn:'id',position:1}],tableDetails:{estimatedRows:300}} },
];
const finding = {type:'foreign_key_without_visible_index',severity:'warning',priority:2,tableName:'orders',message:'Missing index coverage',recommendation:'Review a candidate index.'};
const workload = {sampleCount:2,needsBaseline:false,truncated:false,history:[{start:'2026-01-01T10:00:00Z',end:'2026-01-01T11:00:00Z',executions:12,totalMs:480,averageMs:40,missingBaseline:0,executionsPerSecond:.003}],queries:[{fingerprint:'abc123',executions:12,totalMs:480,averageMs:40,rowsExamined:300,noIndex:12,repeated:true,slow:false}],indexUsage:[{tableName:'customers',indexName:'PRIMARY',reads:20}],limitations:['Observed counters only.']};
const optimization = {health:{score:84,schemaScore:90,workloadScore:78,method:'Mean of available scores.'},findings:[finding],indexCounts:{},growthWindow:['2026-01-01','2026-01-02'],tableGrowth:[{tableName:'orders',estimatedRowChange:10,dataBytesChange:128,indexBytesChange:0}],sampleCount:2,history:workload.history,usageAvailable:true,truncated:false,limitations:[]};
const analysis = {databaseEngine:'mysql',databaseName:'shop',queryExecuted:false,analysisMethod:'EXPLAIN FORMAT=JSON',executionPlan:{tableCount:1,tableAccesses:[{tableName:'orders',accessType:'ALL',estimatedRows:300,possibleKeys:[],chosenKey:null}],findingCount:1,findings:[finding],operations:{usesTemporaryTable:false,usesFilesort:false}},advancedIntelligence:{queryFingerprint:'abcd',findings:[],limitations:[]},indexRecommendations:{candidateCount:1,recommendedCount:1,candidates:[{tableName:'orders',schemaName:'shop',indexName:'idx_orders_customer_id',columns:['customer_id'],score:85,confidence:'high',isRecommendedForReview:true,suggestedSql:'CREATE INDEX idx_orders_customer_id ON orders(customer_id);',warnings:[]}]}};

export async function mockApi(page: Page, signedIn = true, seeded = true) {
  let authenticated = signedIn;
  let projects = seeded ? [project] : [];
  let connections = seeded ? [connection] : [];
  let samples = 2;
  const operations: unknown[] = [];
  const observations: unknown[] = [];
  const requests: string[] = [];
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/api/, '');
    const method = request.method();
    requests.push(method + ' ' + path);
    const respond = (data: unknown, status = 200) => route.fulfill({ status, json:{success:true,data} });
    if (path === '/me') return authenticated ? route.fulfill({json:{success:true,user}}) : route.fulfill({status:401,json:{message:'Authentication required'}});
    if (path === '/auth/sign-in/email' || path === '/auth/sign-up/email') { authenticated = true; return route.fulfill({json:{user}}); }
    if (path === '/auth/sign-out') { authenticated = false; return route.fulfill({json:{success:true}}); }
    if (!authenticated) return route.fulfill({status:401,json:{message:'Authentication required'}});
    if (path === '/projects' && method === 'GET') return respond(projects);
    if (path === '/projects' && method === 'POST') {
      const created = {...project,...request.postDataJSON(),id:'project-'+(projects.length+2)};
      projects = [...projects,created]; return respond(created,201);
    }
    if (/^\/projects\/[^/]+$/.test(path)) {
      const id = path.split('/').at(-1);
      if (method === 'PATCH') { projects = projects.map(item => item.id === id ? {...item,...request.postDataJSON()} : item); return respond(projects.find(item => item.id === id)); }
      if (method === 'DELETE') { projects = projects.filter(item => item.id !== id); return respond(null); }
    }
    if (path === '/database/connections/validate') return respond({connected:true});
    if (/^\/projects\/[^/]+\/connections$/.test(path)) {
      const id = path.split('/')[2];
      if (method === 'GET') return respond(connections.filter(item => item.project_id === id));
      const fields = request.postDataJSON();
      const created = {...connection,id:'mysql-'+(connections.length+2),project_id:id,name:fields.name,engine:fields.engine,host:fields.host,port:fields.port,database_name:fields.database,username:fields.username};
      connections = [...connections,created]; return respond(created,201);
    }
    if (path.endsWith('/test')) return respond({connected:true});
    if (/\/connections\/[^/]+$/.test(path) && method === 'PATCH') {
      const id = path.split('/').at(-1);
      const {name, username, password} = request.postDataJSON();
      connections = connections.map(item => item.id === id ? {...item, name, username, allow_index_creation:password ? false : item.allow_index_creation} : item);
      return respond(connections.find(item => item.id === id));
    }
    if (path.endsWith('/index-policy')) {
      const id = path.split('/').at(-2);
      connections = connections.map(item => item.id === id ? {...item, allow_index_creation:request.postDataJSON().enabled} : item);
      return respond(connections.find(item => item.id === id));
    }
    if (path.endsWith('/index-operations')) {
      if (method === 'GET') return respond(operations);
      const {candidate, requestId} = request.postDataJSON();
      const operation = {id:requestId, table_name:candidate.tableName, index_name:candidate.indexName, index_sql:'CREATE INDEX idx_orders_customer_id ON orders(customer_id) ALGORITHM=INPLACE LOCK=NONE', status:'applied', message:'MySQL confirmed that the index was created.', started_at:new Date().toISOString(), finished_at:new Date().toISOString()};
      operations.push(operation);
      return respond({operation,schemaRefreshed:true,replayed:false});
    }
    if (path.endsWith('/query-performance/history')) return respond(observations);
    if (path.endsWith('/query-performance/execute')) {
      const id = String(observations.length + 1);
      const summary = {kind:'execution', returnedRows:1, truncated:false, durationMs:3};
      observations.unshift({id, query_id:'abc123', captured_at:new Date().toISOString(), summary});
      return respond({...summary,historyId:id,columns:['customer_id'], rows:[[1]], maxRows:500, cellPreviewLimit:4000});
    }
    if (/\/connections\/[^/]+$/.test(path) && method === 'DELETE') { connections = connections.filter(item => item.id !== path.split('/').at(-1)); return respond(null); }
    if (path.endsWith('/schema/discover')) return respond({objectCount:2});
    if (path.endsWith('/schema/summary')) return respond({objectCount:2,tableCount:2,viewCount:0,columnCount:2,indexCount:1,relationshipCount:1,insights:[]});
    if (path.endsWith('/schema/relationships')) return respond({nodes:[{id:'shop.customers'},{id:'shop.orders'}],edges:[{source:'shop.orders',target:'shop.customers',constraintName:'fk_customer',columns:[{sourceColumn:'customer_id',targetColumn:'id'}]}],viewDependencyEdges:[],statistics:{nodeCount:2,relationshipCount:1,viewDependencyCount:0,isolatedNodeCount:0}});
    if (path.endsWith('/schema/snapshots')) return respond([{id:'s2',snapshot_number:2,object_count:2,created_at:'2026-01-02T00:00:00Z'},{id:'s1',snapshot_number:1,object_count:1,created_at:'2026-01-01T00:00:00Z'}]);
    if (path.endsWith('/schema/changes')) return respond({hasChanges:true,totalChanges:1,counts:{addedObjects:1,removedObjects:0,modifiedObjects:0},objects:{added:[{objectName:'orders'}],removed:[],modified:[]}});
    if (path.endsWith('/schema/index-intelligence')) return respond({tableCount:2,indexCount:1,findingCount:1,counts:{},findings:[finding],tables:[{schemaName:'shop',tableName:'orders',indexCount:0,foreignKeyCount:1,findings:[finding]}],limitations:[]});
    if (path.endsWith('/schema')) return respond(schema);
    if (path.endsWith('/query-performance/analyze')) {
      if (!request.postDataJSON().sql.toUpperCase().startsWith('SELECT')) return route.fulfill({status:400,json:{message:'Only SELECT queries are allowed.'}});
      const id = String(observations.length + 1);
      const tables = operations.length ? [{tableName:'orders',accessType:'ref',estimatedRows:3,chosenKey:'idx_orders_customer_id'}] : analysis.executionPlan.tableAccesses;
      observations.unshift({id,query_id:'abc123',captured_at:new Date().toISOString(),summary:{kind:'plan',tables}});
      return respond({...analysis,historyId:id,executionPlan:{...analysis.executionPlan,tableAccesses:tables},indexRecommendations: operations.length ? {candidateCount:0,recommendedCount:0,candidates:[]} : {...analysis.indexRecommendations,candidates:analysis.indexRecommendations.candidates.map(candidate => ({...candidate,directions:['ASC']}))}});
    }
    if (path.endsWith('/workload/collect')) { samples++; return respond({digestCount:1},201); }
    if (path.endsWith('/workload')) return respond({...workload,sampleCount:samples});
    if (path.endsWith('/optimization')) return respond(optimization);
    return route.fulfill({status:404,json:{message:'Unmocked endpoint '+method+' '+path}});
  });
  return requests;
}
