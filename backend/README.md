# AnalyzeDB backend v2

AnalyzeDB uses PostgreSQL for users, projects, encrypted connection passwords, schema snapshots, workload history and index operation history. It connects separately to customer databases for SELECT execution, plan analysis and explicitly enabled MySQL index creation.

## Running locally

1. Use Node.js 24 or newer and an empty internal PostgreSQL database. The migration role must own the database objects and be able to create the `analyzedb_auth` schema. For an existing installation, back up PostgreSQL and the current encryption key first.
2. Copy the repository's `.env.example` to `.env` only if you do not already have one. Set `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER` and `PGPASSWORD`. TLS verifies the bundled CA by default. Set `PGSSLROOTCERT` to your CA file when using a different issuer. Use `PGSSLMODE=disable` only for an isolated trusted test database.
3. Set `BETTER_AUTH_URL` to the API origin and `FRONTEND_ORIGIN` to the exact web origin. Generate separate random secrets for `BETTER_AUTH_SECRET` and `DB_ENCRYPTION_KEY`. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` separately for each. Preserve existing keys until you have completed a rotation.
4. Configure allowed customer connections below. The old `MYSQL_*` settings are for the optional sample database and scripts.
5. From this backend directory run `npm ci`, `npm run migrate`, `npm test`, then `npm start`. Check `GET /api/health`. Migration 006 adds index permissions and operation history. Migrations are explicit and safe to rerun.

### Customer access

Customer access is deny-by-default. Use dedicated, minimally privileged read-only accounts and restrict network egress. Configure comma-separated exact `CUSTOMER_DB_TARGETS` such as `db.example.org:3306`. For private networks, also list each allowed resolved IP in `CUSTOMER_DB_PRIVATE_IPS`. All DNS answers must pass policy. Connections use a validated address. TLS is required for public hosts. For MySQL TLS use a DNS hostname and a trusted certificate. Keep internal PostgreSQL and infrastructure services off the customer list.

For an isolated development MySQL instance on the same host as Node, these settings allow loopback without TLS.

```dotenv
CUSTOMER_DB_TARGETS=127.0.0.1:3306
CUSTOMER_DB_PRIVATE_IPS=127.0.0.1
CUSTOMER_DB_ALLOW_LOCAL_PLAINTEXT=true
```

Use the same host string in the API. In containers, loopback points to the container itself. The local plaintext switch applies to all approved private and loopback targets. Keep it off in production.

Grant MySQL SELECT on the target schema and SHOW VIEW if needed. Workload collection requires SELECT on `performance_schema.events_statements_summary_by_digest` and uses `performance_schema.table_io_waits_summary_by_index_usage` when available. Performance Schema can expose server-wide information. Grant these rights only where the customer authorizes them. PostgreSQL customers need CONNECT, USAGE on public and SELECT on the desired objects.

For reviewed MySQL index creation, grant INDEX on the specific approved tables or schema to a dedicated account. This privilege also permits dropping indexes using a direct MySQL client. Enable index creation on the saved connection in AnalyzeDB. The application accepts only a confirmed recommendation and verifies it against live metadata and EXPLAIN before issuing online CREATE INDEX.

## API guide

Use JSON and a Better Auth session cookie. Sign up at `POST /api/auth/sign-up/email` with name, email and password, or sign in at `POST /api/auth/sign-in/email`. Use `GET /api/me` to check the session. Create a project with `POST /api/projects` and a body such as `{"name":"Shop"}`. Send this example to `POST /api/projects/:projectId/connections` with an actual read-only password.

```json
{"name":"Shop reporting","engine":"mysql","host":"127.0.0.1","port":3306,"database":"shop","username":"reader","password":"<customer password>"}
```

Engine defaults to `mysql`. Use `postgresql` for PostgreSQL. All paths below are relative to `/api/projects/:projectId/connections/:connectionId`. Use the IDs in the creation responses. Successful operations return `data`. Errors include a message and an X-Request-ID response header for log correlation.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | /test | Check saved credentials |
| PATCH | / | Rename a connection or replace its verified account credentials |
| POST | /schema/discover | Refresh metadata and save a numbered snapshot |
| GET | /schema | Read cached metadata |
| GET | /schema/summary or /schema/relationships | Inspect structure and foreign keys |
| GET | /schema/snapshots or /schema/changes | List snapshots or compare fromSnapshotId and toSnapshotId |
| GET | /schema/index-intelligence | Inspect duplicates, prefixes and foreign key coverage |
| POST | /query-performance/analyze | Analyze one supported SELECT using EXPLAIN |
| POST | /query-performance/execute | Execute a supported SELECT in a read-only transaction |
| GET | /query-performance/history | List the latest 100 plan and execution summaries for this connection |
| PATCH | /index-policy | Enable or disable reviewed MySQL index creation with `{"enabled":true}` |
| POST | /index-operations | Verify and apply a confirmed index recommendation |
| GET | /index-operations | List the latest 100 index operations and outcomes |
| POST | /workload/collect | Capture MySQL counters on demand |
| GET | /workload?limit=10 | Compare recent captures. Accepts 2–100 and an optional 64-hex fingerprint |
| GET | /optimization | Rank structural and workload findings using the latest ten captures and two snapshots |

### Reading a recommendation

Discover first. Send `{"sql":"SELECT * FROM customers c WHERE email_verified = 1 ORDER BY created_at DESC"}` without a trailing semicolon. SQL is limited to 20,000 characters. The validator accepts a conservative MySQL SELECT subset on both engines. Comments, variables, multiple statements, writes and locking reads are rejected. Unsupported syntax can be rejected even if the database accepts it. Use read-only roles regardless of parser validation.

MySQL returns `executionPlan`, `advancedIntelligence` and `indexRecommendations`. Check `isRecommendedForReview`, confidence, warnings and the score breakdown. The score weights selectivity 25%, predicate type 20%, existing coverage 20%, table size 15%, optimizer evidence 10% and compatibility 10%. The engine considers equality columns, join keys, ranges and sorting in that order. No DDL is returned for covered candidates, estimated tables under 100 rows, efficient point lookups, missing plan evidence or scores under 50. Verify key length, write cost and representative execution plans before changing indexes. Derived tables, CTEs and unions skip index inference. PostgreSQL supports public schema discovery and plan summaries. Its index scoring, workload collection and view dependency analysis are unavailable.

### Executing and applying

Migration 007 adds query history. Each successful analysis stores only table names, access methods, chosen indexes and estimated rows. A successful run stores duration, returned row count and truncation status. A connection-scoped HMAC groups identical statements and parameters without storing query text or result values. Changing the auth secret starts a new set of comparison IDs. If recording fails, the response still includes the result with a null `historyId`.

Send the same SELECT body to the execute endpoint. Results include ordered column names, arrays of row values, duration, returned row count and truncation status. Previews are limited to 500 rows, 1 MB of row data and 4,000 characters per cell. Execution uses a read-only transaction and a five-second database execution limit. The supported syntax and built-in functions are deliberately restricted.

To apply a recommendation, send a unique UUID as `requestId`, `confirmed:true`, the analyzed `sql`, and the returned candidate's `tableName`, `indexName`, `columns` and `directions` inside `candidate`. The backend regenerates the candidate and checks the opt-in before creating an index. MySQL must support `ALGORITHM=INPLACE LOCK=NONE` on the InnoDB table. Brief metadata locks and resource consumption are possible. The same request ID returns its recorded operation. Successful creation refreshes metadata and snapshots. An unknown outcome requires checking the discovered schema before retrying.

### Reading workload and optimization results

Capture at least twice around real application activity. Collection is on demand. No background scheduler is installed. Up to 100 samples are retained per connection. Each contains at most 500 digests ranked by cumulative time and 1,000 index counters. Raw SQL is not stored in workload samples. MySQL digest IDs are independent of AnalyzeDB's query-shape hashes. Find the digest in MySQL to select a representative query for analysis.

New digests need a baseline. Decreasing counters and changed first-seen timestamps skip the affected interval. Inspect `missingBaseline` and `truncated`. A slow digest averages at least one second. Observed time share represents cost, not projected speedup. Zero reads alone never justify dropping an index. Health is the mean of available structural and timing scores, with null for missing evidence. Growth uses estimated rows and bytes. Schema snapshots may include sensitive column defaults, view definitions and histogram values. Protect backups accordingly.

## Operations

Build with `docker build -t analyzedb-backend .`. Supply a runtime environment file with container-reachable hosts and certificates. Run `docker run --rm --env-file ../.env analyzedb-backend npm run migrate` once, then `docker run --rm --env-file ../.env -p 127.0.0.1:3000:3000 analyzedb-backend`. The image excludes local environment files and runs as a non-root user. Use a TLS reverse proxy and enforce request quotas before exposing the API.

### Credential rotation

If environment files or cookies entered Git history, revoke sessions and rotate exposed passwords and auth secrets. Removing tracking does not revoke credentials or erase old versions. Coordinate any history rewrite separately.

Back up the internal database and retain the current DB_ENCRYPTION_KEY securely. Stop writers. Provide the old key as DB_ENCRYPTION_KEY and a distinct 64-hex key as NEXT_DB_ENCRYPTION_KEY through your secret manager. Run `npm run credentials:rotate` to check every saved password without writing. Then run `npm run credentials:rotate -- --apply`. The command locks the connection table and rolls back on error. After success, set DB_ENCRYPTION_KEY to the new value, unset NEXT_DB_ENCRYPTION_KEY and restart all instances together. Re-encryption does not change the underlying customer passwords.

### Tests

`npm test` uses local fixtures only. `npm run test:integration` creates users, projects and connections in disposable databases. Never use a live database. See the backend CI workflow for exact environment setup, MySQL grants, PostgreSQL fixture and ports. The integration test covers auth, isolation, discovery, SQL errors, real histogram estimates, workload deltas, growth, PostgreSQL plans and rotation rollback.
