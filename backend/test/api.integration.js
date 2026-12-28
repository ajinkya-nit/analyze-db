import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import mysql from 'mysql2/promise';

test(
  'authenticated MySQL discovery, EXPLAIN and workload reporting',
  { timeout: 60000 },
  async (t) => {
    assert.equal(process.env.PGHOST, '127.0.0.1');
    assert.equal(process.env.PGUSER, 'adbtest');
    assert.ok(process.env.TEST_MYSQL_PASSWORD);
    const { default: app } = await import('../src/app.js');
    const { default: pool } = await import(
      '../src/database/postgres.connection.js'
    );
    t.after(async () => {
      await pool.end();
    });
    const { rotateCredentials } = await import(
      '../src/database/rotate-credentials.js'
    );
    const { encryptCredential, decryptCredential } = await import(
      '../src/utils/credential-encryption.js'
    );
    const db = await pool.connect();
    try {
      await db.query(
        'CREATE TEMP TABLE database_connections(id int,password_encrypted text,updated_at timestamptz)'
      );
      const next = randomUUID().replaceAll('-', '').repeat(2);
      const encrypted = encryptCredential('fixture');
      await db.query(
        "INSERT INTO database_connections VALUES(1,$1),(2,'invalid')",
        [encrypted]
      );
      const read = async () =>
        (
          await db.query(
            'SELECT password_encrypted FROM database_connections WHERE id=1'
          )
        ).rows[0].password_encrypted;
      await assert.rejects(rotateCredentials(db, next, true));
      assert.equal(await read(), encrypted);
      await db.query('DELETE FROM database_connections WHERE id=2');
      assert.equal(await rotateCredentials(db, next), 1);
      assert.equal(await read(), encrypted);
      assert.equal(await rotateCredentials(db, next, true), 1);
      assert.equal(
        decryptCredential(await read(), Buffer.from(next, 'hex')),
        'fixture'
      );
    } finally {
      db.release(true);
    }
    const server = app.listen(53895, '127.0.0.1');
    t.after(async () => {
      server.close();
    });
    await once(server, 'listening');
    const base = 'http://127.0.0.1:53895/api';
    let cookie = '';
    async function request(path, body, status = 200, method = body ? 'POST' : 'GET') {
      const response = await fetch(base + path, {
        method,
        headers: {
          'content-type': 'application/json',
          cookie,
          origin: 'http://127.0.0.1:53895',
        },
        body: body && JSON.stringify(body),
      });
      const json = await response.json();
      assert.equal(
        response.status,
        status,
        path + ' ' + (json.message ?? '') + ' ' + JSON.stringify(json.errors)
      );
      if (path === '/auth/sign-up/email')
        cookie = response.headers
          .getSetCookie()
          .map((c) => c.split(';')[0])
          .join('; ');
      return json.data;
    }
    const register = () =>
      request('/auth/sign-up/email', {
        name: 'Integration',
        email: randomUUID() + '@example.com',
        password: randomUUID(),
      });
    await request('/health');
    await request('/projects', undefined, 401);
    await register();
    const project = await request('/projects', { name: 'API test' }, 201);
    const root = '/projects/' + project.id + '/connections';
    const target = {
      host: '127.0.0.1',
      port: 53384,
      database: 'adb_fixture',
      username: 'reader',
      password: process.env.TEST_MYSQL_PASSWORD,
    };
    const saved = await request(root, { ...target, name: 'fixture' }, 201);
    assert.equal(saved.password_encrypted, undefined);
  assert.equal(saved.connection_status, 'connected');
  assert.ok(saved.last_tested_at);
    const url = root + '/' + saved.id;
    await request(url + '/schema/discover', {});
    await request(url + '/schema/discover', {});
    const analyze = url + '/query-performance/analyze';
    await request(analyze, { sql: 'DELETE FROM customers' }, 400);
    await request(analyze, { sql: 'SELECT * FROM absent_table' }, 422);
    for (const sql of [
      'SELECT * FROM customers WHERE email_verified = 1',
      'SELECT * FROM customers c WHERE email_verified = 1 ORDER BY created_at DESC',
    ]) {
      const data = await request(analyze, { sql });
      assert.equal(data.queryExecuted, false);
      assert.equal(data.indexRecommendations.candidateCount, 1);
      const candidate = data.indexRecommendations.candidates[0];
      assert.ok(
        Math.abs(candidate.columnDetails[0].selectivity.selectivity - 0.01) <
          1e-10
      );
      assert.equal(candidate.optimizerEvidence.accessType, 'ALL');
    }

    const client = await mysql.createConnection({
      host: target.host,
      port: target.port,
      database: target.database,
      user: target.username,
      password: target.password,
    });
    try {
      const exercise = () =>
        client.query('SELECT COUNT(*) FROM customers WHERE email_verified=1');
      await exercise();
      await request(url + '/workload/collect', {}, 201);
      await exercise();
      await exercise();
      await request(url + '/workload/collect', {}, 201);
    } finally {
      await client.end();
    }
    const report = await request(url + '/workload');
    assert.ok(
      report.queries.some((q) => q.executions >= 2 && q.rowsExamined >= 2000)
    );
    assert.equal(report.history.length, 1);
    await request(url + '/workload?limit=200', undefined, 400);
    const health = await request(url + '/optimization');
    assert.equal(health.tableGrowth[0].estimatedRowChange, 0);
    assert.equal(health.sampleCount, 2);
    const execution = await request(url + '/query-performance/execute', { sql: 'SELECT id, id FROM customers ORDER BY id' });
    assert.deepEqual(execution.columns, ['id', 'id']);
    assert.deepEqual(execution.rows[0], [0, 0]);
    assert.equal(execution.returnedRows, 500);
    assert.equal(execution.truncated, true);
    await request(url + '/query-performance/execute', { sql: 'DELETE FROM customers' }, 400);
    await request(url + '/query-performance/execute', { sql: 'SELECT SLEEP(1)' }, 400);
    await request(url + '/query-performance/execute', { sql: 'SELECT * FROM mysql.user' }, 400);
    await request(url + '/query-performance/execute', { sql: 'SELECT id FROM customers UNION SELECT user FROM mysql.user' }, 400);
    await request(url + '/query-performance/execute', { sql: 'SELECT my_custom_function()' }, 400);
    const empty = await request(url + '/query-performance/execute', { sql: 'SELECT id FROM customers WHERE id < 0' });
    assert.deepEqual(empty.columns, ['id']);
    assert.equal(empty.returnedRows, 0);
    assert.equal(empty.truncated, false);
    const count = await request(url + '/query-performance/execute', { sql: 'SELECT COUNT(*) AS total FROM customers' });
    assert.equal(Number(count.rows[0][0]), 1000);
    const sql = 'SELECT * FROM customers WHERE email_verified = 1';
    const readCandidate = (await request(analyze, { sql })).indexRecommendations.candidates[0];
    assert.equal(readCandidate.isRecommendedForReview, true, JSON.stringify(readCandidate.warnings));
    const operationInput = candidate => ({
      requestId: randomUUID(), confirmed: true, sql,
      candidate: {tableName: candidate.tableName, indexName: candidate.indexName, columns: candidate.columns, directions: candidate.directions},
    });
    assert.equal(saved.allow_index_creation, false);
    await request(url + '/index-operations', operationInput(readCandidate), 403);
    await request(url + '/index-policy', { enabled: true }, 200, 'PATCH');
    const denied = await request(url + '/index-operations', operationInput(readCandidate));
    assert.equal(denied.operation.status, 'failed');
    const optimizer = await request(root, { ...target, username: 'optimizer', name: 'optimizer fixture' }, 201);
    const optimizerUrl = root + '/' + optimizer.id;
    await request(optimizerUrl + '/index-policy', { enabled: true }, 200, 'PATCH');
    await request(optimizerUrl + '/schema/discover', {});
    const recommendation = (await request(optimizerUrl + '/query-performance/analyze', { sql })).indexRecommendations.candidates[0];
    assert.equal(recommendation.isRecommendedForReview, true);
    const input = operationInput(recommendation);
    await request(optimizerUrl + '/index-operations', { ...input, confirmed: false }, 400);
    const applied = await request(optimizerUrl + '/index-operations', input);
    assert.equal(applied.operation.status, 'applied', applied.operation.message);
    assert.equal(applied.schemaRefreshed, true);
    const replay = await request(optimizerUrl + '/index-operations', input);
    assert.equal(replay.replayed, true);
    const history = await request(optimizerUrl + '/index-operations');
    assert.equal(history.length, 1);
    assert.equal(history[0].status, 'applied');
    await request(optimizerUrl + '/index-operations', operationInput(recommendation), 409);
    const newPlan = await request(optimizerUrl + '/query-performance/analyze', { sql });
    assert.equal(newPlan.executionPlan.tableAccesses[0].chosenKey, recommendation.indexName);
    const plans = await request(optimizerUrl + '/query-performance/history');
    assert.equal(plans.length, 2);
    assert.equal(plans[0].id, newPlan.historyId);
    assert.equal(plans[0].query_id, plans[1].query_id);
    assert.equal(plans[1].summary.tables[0].accessType, 'ALL');
    assert.equal(plans[0].summary.tables[0].chosenKey, recommendation.indexName);
    const privateSql = "SELECT 'private-literal' AS sample";
    const privateResult = await request(url + '/query-performance/execute', { sql: privateSql });
    const observations = await request(url + '/query-performance/history');
    assert.equal(observations[0].id, privateResult.historyId);
    assert.equal(observations[0].summary.returnedRows, 1);
    assert.equal(observations[0].summary.kind, 'execution');
    assert.ok(!JSON.stringify(observations).includes('private-literal'));
    assert.notEqual(observations[1].query_id, plans[0].query_id);
    const edit = {name: 'Updated fixture', username: 'reader'};
    await request(optimizerUrl, edit, 400, 'PATCH');
    await request(optimizerUrl, { ...edit, password: 'wrong-password' }, 422, 'PATCH');
    const original = await request(optimizerUrl);
    assert.equal(original.username, 'optimizer');
    assert.equal(original.allow_index_creation, true);
    const updated = await request(optimizerUrl, { ...edit, password: target.password }, 200, 'PATCH');
    assert.equal(updated.allow_index_creation, false);
    assert.equal(updated.username, 'reader');
    assert.equal(updated.password_encrypted, undefined);
    assert.equal(updated.password, undefined);
    await request(optimizerUrl + '/test', {});
    await request(optimizerUrl, { ...edit, host: 'different-host' }, 400, 'PATCH');
    await request(optimizerUrl, { ...edit, name: 'Renamed' }, 200, 'PATCH');
    assert.equal((await request(optimizerUrl + '/query-performance/history')).length, 2);
    const pg = await request(
      root,
      {
        name: 'Postgres fixture',
        engine: 'postgresql',
        host: '127.0.0.1',
        port: Number(process.env.PGPORT),
        database: 'adb_customer',
        username: process.env.PGUSER,
        password: process.env.PGPASSWORD,
      },
      201
    );
    const pgUrl = root + '/' + pg.id;
    await request(pgUrl + '/test', {});
    const discovery = await request(pgUrl + '/schema/discover', {});
    assert.equal(discovery.objectCount, 3);
    const plan = await request(pgUrl + '/query-performance/analyze', {
      sql: 'SELECT * FROM child WHERE parent_id=1',
    });
    assert.equal(plan.executionPlan.tableAccesses[0].tableName, 'child');
    const pgResult = await request(pgUrl + '/query-performance/execute', { sql: 'SELECT COUNT(*) AS total FROM child' });
    assert.deepEqual(pgResult.columns, ['total']);
    assert.equal(pgResult.returnedRows, 1);
    await request(pgUrl + '/workload/collect', {}, 400);
    await register();
    await request(url + '/optimization', undefined, 404);
    await request(url + '/workload/collect', {}, 404);
    await request(url + '/query-performance/execute', { sql }, 404);
    await request(optimizerUrl + '/index-operations', undefined, 404);
    await request(optimizerUrl + '/query-performance/history', undefined, 404);
    await request(optimizerUrl, edit, 404, 'PATCH');
  }
);
