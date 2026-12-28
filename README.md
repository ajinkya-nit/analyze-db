# AnalyzeDB

**A database intelligence and performance workspace for developers.**

[![Backend CI](https://github.com/ajinkya-nit/analyze-db/actions/workflows/backend.yml/badge.svg?branch=analyze-db-v2)](https://github.com/ajinkya-nit/analyze-db/actions/workflows/backend.yml)
[![Frontend CI](https://github.com/ajinkya-nit/analyze-db/actions/workflows/frontend.yml/badge.svg?branch=analyze-db-v2)](https://github.com/ajinkya-nit/analyze-db/actions/workflows/frontend.yml)

AnalyzeDB brings schema exploration, SQL execution, query performance analysis, and index optimization into a single web application. Connect your database, understand how the optimizer executes a query, review evidence-based recommendations, and apply eligible MySQL indexes directly from the workspace.

[Features](#features) · [Architecture](#architecture) · [Getting started](#getting-started) · [Using AnalyzeDB](#using-analyzedb) · [Documentation](#documentation)

![AnalyzeDB dashboard showing database health, schema metrics, workload activity and optimization findings](docs/screenshots/dashboard.png)

*AnalyzeDB connected to a disposable MySQL integration-test database.*

## Why AnalyzeDB?

Investigating a slow query often involves switching between a SQL client, execution plans, schema definitions, statistics, and database documentation. AnalyzeDB connects those pieces in one workflow, so developers can trace a performance problem back to its queries, tables, and indexes, then review a proposed change with the evidence that supports it.

## Features

| Area | Capabilities |
| --- | --- |
| **Workspace** | Organize connections into projects, switch databases, and verify replacement credentials before saving. |
| **Schema intelligence** | Discover tables, views, columns, keys, indexes, and database statistics. Explore foreign-key relationships visually and compare numbered schema snapshots. |
| **SQL analyzer** | Run supported SELECT statements, preview results, and inspect optimizer estimates with EXPLAIN. Compare the latest 100 runs and plans per connection without saving raw SQL or result values. |
| **Index intelligence** | Identify duplicate and redundant indexes, coverage gaps, and foreign-key indexing issues. |
| **Index recommendations** | Review ranked MySQL index candidates, confidence, predicate selectivity, existing coverage, and suggested SQL. Confirm an eligible index creation in the app and track its outcome. |
| **Workload analytics** | Capture MySQL Performance Schema counters on demand. Compare query frequency, cumulative execution time, rows examined, and observed index usage. |
| **Database health** | Investigate structural and workload findings with a health score, priorities, and table growth estimates. |
| **User experience** | Responsive, authenticated workspace with light and dark themes, searchable navigation, and consistent loading and error states. |

<details>
<summary><strong>SQL editor, query results and execution plan</strong></summary>

![SQL analyzer running a SELECT query and displaying results, a table scan finding and execution plan](docs/screenshots/sql-analyzer.png)

</details>

<details>
<summary><strong>Index recommendations and operation history</strong></summary>

![Index recommendation page showing that MySQL confirmed index creation and the candidate is now covered](docs/screenshots/index-recommendations.png)

</details>

<details>
<summary><strong>Interactive schema relationships</strong></summary>

![Relationship diagram with PostgreSQL tables and foreign-key details](docs/screenshots/relationships.png)

</details>

### Database support

| Capability | MySQL | PostgreSQL |
| --- | --- | --- |
| Connection management and schema discovery | Supported | Supported for the public schema |
| Relationships and schema snapshot history | Supported | Supported |
| SELECT execution and EXPLAIN analysis | Supported | Supported for the implemented SQL subset |
| Structural index intelligence | Supported | Supported for discovered indexes |
| Ranked query-specific index recommendations | Supported | Future scope |
| Reviewed index creation | Supported for eligible InnoDB tables | Future scope |
| Workload analytics | Supported with Performance Schema access | Future scope |
| Health and structural findings | Schema and workload evidence | Schema evidence |

The current version is developed and integration-tested with MySQL 8.4 and PostgreSQL 18.

## Architecture

AnalyzeDB is a full-stack application with an internal PostgreSQL database for application state and independent connections to the databases being analyzed.

```mermaid
flowchart LR
    Browser["Web workspace<br/>React + TypeScript"]
    API["AnalyzeDB API<br/>Express + Better Auth"]
    Intelligence["Analysis services<br/>Schema, SQL, indexes, workload"]
    State[("Internal PostgreSQL<br/>Users, projects, credentials,<br/>snapshots and operation history")]
    MySQL[("Customer MySQL")]
    PostgreSQL[("Customer PostgreSQL")]

    Browser <-->|"JSON API + session cookie"| API
    API <--> State
    API <--> Intelligence
    Intelligence <-->|"MySQL adapter"| MySQL
    Intelligence <-->|"PostgreSQL adapter"| PostgreSQL
```

### Tech stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, TanStack Query, CodeMirror, React Flow, Lucide |
| Backend | Node.js, Express, Better Auth, node-sql-parser, Pino |
| Database access | MySQL (mysql2), PostgreSQL (pg), encrypted credentials |
| Infrastructure and testing | Docker, Docker Compose, Node.js test runner, Playwright, GitHub Actions |

### Repository structure

```text
analyze-db/
├── backend/
│   ├── src/
│   │   ├── controllers/       HTTP request handling
│   │   ├── routes/            Project and database APIs
│   │   ├── services/          Analysis and optimization logic
│   │   ├── repositories/      Internal PostgreSQL persistence
│   │   ├── database/          Connection adapters and migrations
│   │   └── validators/        Request and SQL validation
│   └── test/                  Unit and database integration tests
├── frontend/
│   ├── src/                   React workspace and shared components
│   └── tests/                 Playwright browser tests
├── database/init/             Sample MySQL schema and seed data
├── docs/screenshots/          Product screenshots from integration tests
├── .github/workflows/         Backend and frontend CI
├── .env.example               Shared environment configuration
└── docker-compose.yml         Optional sample MySQL database
```

## Hosting

The [full-stack Dockerfile](Dockerfile) builds the React application and serves it from Express on the same origin as the API. It applies pending migrations before starting. The [backend Dockerfile](backend/Dockerfile) remains available for API-only deployments.

### Self-hosted Docker

Create a separate `.env.hosted` file in the repository root. Set `PGPASSWORD`, `BETTER_AUTH_SECRET` and `DB_ENCRYPTION_KEY` to independent random 64-character hex values. Keep the encryption key stable. For the optional private MySQL demo also set `MYSQL_ROOT_PASSWORD` and `CUSTOMER_DB_ALLOW_LOCAL_PLAINTEXT=true`.

```bash
docker compose --env-file .env.hosted -f compose.hosted.yml --profile demo up -d --build
```

Open [localhost:3000](http://localhost:3000). The web service binds to loopback. PostgreSQL and MySQL use separate persistent volumes and private network addresses. The demo uses `demo:3306` and initializes the bundled sample on its first start. Create the reader account from step 6 below using `docker compose --env-file .env.hosted -f compose.hosted.yml exec demo mysql -uroot -p`. Use **demo** as the hostname in AnalyzeDB.

For an external database, omit `--profile demo` and set the exact `CUSTOMER_DB_TARGETS` and permitted private addresses in `.env.hosted`. Keep plaintext disabled for hosted connections. Behind an HTTPS reverse proxy, set `APP_ORIGIN` to the public origin. Change the demo subnet and its allowed address together if they overlap your network.

### Render and Supabase

Use the [Render Blueprint](render.yaml) with a dedicated internal PostgreSQL database. Supply the Supabase session pooler host, user and password, a stable 64-character hex encryption key, the exact public HTTPS origin for both auth and frontend, and the approved customer endpoints. Use the customer database's DNS name and verified TLS. For a private MySQL service, include its resolved private IP in the allowlist. The Blueprint deploys the web application. A hosted MySQL database requires separate provisioning and data import.

## Getting started

### Prerequisites

- Node.js 24 or newer and npm
- PostgreSQL for AnalyzeDB's internal application database
- A MySQL or PostgreSQL database to analyze
- Docker and Docker Compose if you want to run the bundled MySQL demo

### 1. Clone the project

```bash
git clone --branch analyze-db-v2 https://github.com/ajinkya-nit/analyze-db.git
cd analyze-db
```

### 2. Prepare the internal PostgreSQL database

Use an existing PostgreSQL instance, a hosted PostgreSQL database, or start a dedicated development container. The application role must own the internal database and be able to run the migrations.

```bash
docker run -d --name analyzedb-postgres -p 127.0.0.1:5432:5432 -e POSTGRES_USER=analyzedb -e POSTGRES_PASSWORD=replace-with-local-password -e POSTGRES_DB=analyzedb postgres:18
```

Choose a password for this local container and use the same value in the environment file below. This container is optional if you already have an internal PostgreSQL database.

### 3. Configure the environment

For a fresh checkout, copy [`.env.example`](.env.example) to `.env` at the repository root.

```bash
cp .env.example .env
```

On PowerShell, use `Copy-Item .env.example .env`.

Generate two independent secrets using the following command twice.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

The backend reads the root `.env`. This example configures the local PostgreSQL container and allows access to a local MySQL demo.

```dotenv
# Internal application database
PGHOST=127.0.0.1
PGPORT=5432
PGUSER=analyzedb
PGPASSWORD=replace-with-local-password
PGDATABASE=analyzedb
PGSSLMODE=disable

# Authentication and encryption
PORT=3000
FRONTEND_ORIGIN=http://localhost:5173
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=<first-generated-secret>
DB_ENCRYPTION_KEY=<second-generated-secret>

# Allowed database targets for local development
CUSTOMER_DB_TARGETS=127.0.0.1:3306
CUSTOMER_DB_PRIVATE_IPS=127.0.0.1
CUSTOMER_DB_ALLOW_LOCAL_PLAINTEXT=true

# Optional bundled MySQL demo
MYSQL_DATABASE=analyzedb_demo
MYSQL_PORT=3306
MYSQL_ROOT_PASSWORD=<choose-a-root-password>
```

Replace the placeholders with actual values. The local plaintext and disabled PostgreSQL TLS settings apply to isolated development databases. For hosted databases, configure certificate verification and exact approved endpoints using the [backend configuration guide](backend/README.md).

### 4. Start the backend

Run these commands in the first terminal.

```bash
cd backend
npm ci
npm run migrate
npm run dev
```

The migration command initializes the internal PostgreSQL schema and tracks each applied migration. The API health endpoint is available at [localhost:3000/api/health](http://localhost:3000/api/health).

### 5. Start the frontend

From the repository root in a second terminal, run the following.

```bash
cd frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173), create an account, and start your first project. During local development, Vite proxies API requests to port 3000.

### 6. Connect a database

You can use an existing database or start the optional sample MySQL database from the repository root.

```bash
docker compose up -d mysql
docker compose ps
```

On the first initialization, Docker loads the bundled `analyzedb_demo` schema, containing customers, products, categories, orders, and order items.

For a newly created demo instance, create a dedicated reader account by opening the MySQL client as administrator.

```bash
docker compose exec mysql mysql -uroot -p
```

```sql
CREATE USER 'analyzedb_reader'@'%' IDENTIFIED BY 'replace-with-reader-password';
GRANT SELECT, SHOW VIEW ON analyzedb_demo.* TO 'analyzedb_reader'@'%';
```

In AnalyzeDB, create a connection with engine **MySQL**, hostname `127.0.0.1`, port `3306`, database `analyzedb_demo`, and your reader account credentials. Test the connection, save it, then discover the schema.

The bundled demo is small and suitable for exploring the application. For realistic index recommendations and workload analysis, connect a representative database with larger tables.

Use the pencil button in **Connections** to rename a saved connection or change its database account. Enter a new password to verify and save replacement credentials. A failed verification preserves the existing account. A successful replacement disables index creation until you explicitly enable it again. Create a new connection for a different database endpoint so each database has its own history.

## Using AnalyzeDB

1. **Connect** — create a project and save a verified database connection.
2. **Discover** — load metadata in Schema explorer and inspect relationships, indexes, and schema history.
3. **Analyze** — open SQL Analyzer, run a SELECT, and request an execution plan.
4. **Optimize** — review recommended MySQL indexes and their evidence. Enable index creation for an authorized connection, then confirm an eligible recommendation.
5. **Verify** — open Execution plans and compare the refreshed plan with the previous analysis of the same statement. Use Run SELECT again to compare elapsed times separately.
6. **Monitor** — collect MySQL workload samples around database activity and review the latest health findings.

Try this query against the bundled demo.

```sql
SELECT c.first_name, c.last_name, o.order_date, o.total_amount
FROM customers AS c
JOIN orders AS o ON o.customer_id = c.id
WHERE o.status = 'delivered'
ORDER BY o.order_date DESC
```

### Applying an index

Index creation is disabled by default for saved connections. To enable it, an administrator must grant the database account the necessary MySQL `INDEX` privilege on the approved tables or schema. This permission also allows index removal in a direct MySQL client.

In AnalyzeDB, open **Connections**, enable index creation, run an analysis, and select **Apply index** on an eligible recommendation. The backend checks the permission policy and live database metadata, regenerates the candidate, and issues the verified online CREATE INDEX statement. Successful operations refresh the schema, and the frontend requests a new execution plan.

### Reading performance evidence

- SELECT results are bounded previews of up to 500 rows and 1 MB of row data, with an execution time limit.
- EXPLAIN reports the database optimizer's estimates. Candidate scores measure suitability for review and require representative workload validation.
- Workload metrics come from captured MySQL counters. Collect at least two samples to calculate changes over an interval. Appropriate Performance Schema permissions are required.
- Database health uses available structural and workload evidence. Missing evidence and estimated table sizes are reflected in the report.

## Security model

- Better Auth session-based authentication and project ownership checks.
- AES-256-GCM encryption for saved database passwords.
- Server-side customer host and IP allowlists, with TLS verification for public connections.
- Read-only SELECT execution with SQL validation, result size limits, and timeouts.
- Explicit per-connection opt-in and user confirmation for verified MySQL index creation.
- Persistent index operation outcomes and schema snapshots for review.

Keep `.env`, encryption keys, and database credentials private. Use dedicated, least-privileged customer accounts and preserve the encryption key across application restarts. See the [backend guide](backend/README.md#customer-access) for database permissions and production configuration.

## Testing

Run the backend unit tests and frontend build and browser tests from the repository root.

```bash
cd backend
npm test

cd ../frontend
npm run build
npm test
```

The GitHub Actions workflows also provision disposable MySQL and PostgreSQL databases for real integration testing. They verify authentication, schema discovery, SELECT execution, index creation, persistence, and end-to-end browser workflows.

- [Backend workflow](.github/workflows/backend.yml)
- [Frontend workflow](.github/workflows/frontend.yml)

Both packages provide an `npm run test:integration` command. Follow the fixture configuration in the workflows when running these tests locally, using disposable databases.

## Project status

AnalyzeDB v2 implements the authenticated application, database intelligence, SQL execution, and reviewed MySQL index optimization workflow.

The AI database assistant is planned for a future phase. Broader PostgreSQL workload collection and query-specific index recommendation support are also future scope.

## Documentation

- [Backend guide](backend/README.md) — environment variables, API endpoints, database permissions, credential rotation, and deployment.
- [Frontend guide](frontend/README.md) — local development, implemented pages, design system, and browser testing.
- [Environment template](.env.example) — shared application configuration.

---

Developed by [Ajinkya Jadhav](https://github.com/ajinkya-nit).
