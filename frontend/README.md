# AnalyzeDB frontend

The authenticated application uses React, TypeScript, Vite, TanStack Query, CodeMirror and React Flow. The dashboard and all database intelligence pages consume the Express backend. Empty states indicate when data has not yet been discovered or collected.

## Run locally

Use Node.js 24 or newer. Set up the repository's root .env using the backend guide. Keep your existing encryption key and credentials secure.

In one terminal, start the internal PostgreSQL-backed API.

```sh
cd backend
npm ci
npm run migrate
npm run dev
```

In a second terminal, start the frontend.

```sh
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Vite forwards /api requests to http://localhost:3000. Configure BETTER_AUTH_URL and FRONTEND_ORIGIN in the root .env to match those local origins. Confirm the backend's /api/health returns 200 before signing in. If it returns 503, check connectivity and credentials for the internal PostgreSQL service. The frontend does not store database passwords or authentication tokens in browser storage.

Set VITE_API_URL in the frontend environment only when a separate API origin is needed. The backend must trust that frontend origin and allow credentialed requests. For production, prefer serving the built frontend and /api routes through a single HTTPS origin. Route /api to Express before applying an SPA fallback to index.html.

## Workflow

1. Register or sign in, then create a project.
2. Save a MySQL or PostgreSQL connection using a dedicated read-only user. Configure the server-side customer allowlist before testing it.
3. Open Schema explorer and discover metadata. Discover again to create another snapshot for comparison.
4. Use Relationships to inspect the interactive foreign-key graph and Schema history to compare snapshots.
5. Open SQL analyzer, enter a supported SELECT, and choose Run SELECT for a result preview or Analyze query for an execution plan. The SQL editor offers syntax highlighting and autocomplete from discovered schema metadata.
6. For MySQL, configure an account with INDEX permission on approved tables, then enable index creation in Connections. Open Recommendations, review an eligible candidate and confirm Apply index. The operation history records the outcome, and successful creation refreshes schema and plan evidence.
7. Collect at least two MySQL workload samples around real application activity. Workload analytics and Database health display recorded evidence, estimates and recommendations.

Project selection and database selection persist per account. Query-analysis results belong to the selected connection and remain in browser memory during the current session. The API retains schema snapshots, workload samples and index operation history. PostgreSQL supports schema discovery, SELECT execution and plan analysis. MySQL-specific workload collection, index scoring and reviewed index creation are disabled or explained for PostgreSQL.

## Implemented routes

| Route | Purpose |
| --- | --- |
| /login and /register | Better Auth cookie-based authentication |
| / | Live database dashboard |
| /projects | Create, edit and delete projects |
| /connections | Test, add, rename and remove connections, replace credentials and enable reviewed MySQL index creation |
| /schema | Discover metadata, search objects and explore columns, indexes and relationships |
| /relationships | Interactive relationship graph and relationship details |
| /history | List and compare saved schema snapshots |
| /sql | SQL editor with autocomplete, bounded SELECT results and EXPLAIN analysis |
| /plans | Latest execution plan, query history and comparisons of matching plans and SELECT timings |
| /indexes | Index intelligence, coverage by table and index operation history |
| /recommendations | Ranked index candidates, evidence, copyable SQL and confirmed index creation |
| /workload | MySQL workload capture, digest statistics and trends |
| /health | Health score, findings, growth and limitations |
| /settings | Account, sign-out and theme |

The AI assistant remains a separate future phase.

## Tests

```sh
npm run build
npm run typecheck
npm test
```

The browser suite uses mocked API contracts and Google Chrome locally, or Playwright Chromium on CI. It covers authentication, project and connection workflows, every intelligence page, scoped caching, navigation, themes and mobile layout. It runs on a separate production-preview port so a developer's Vite server can continue running.

`npm run test:integration` runs the actual browser, Express API and disposable MySQL 8.4 and PostgreSQL fixtures. The frontend workflow in .github/workflows/frontend.yml defines the required fixture setup, database ports and environment. Never point this test at a live database. The tests use loopback only and create temporary test users and projects.

## Design system

- Color tokens in src/styles.css support a light-first workspace and an optional dark theme.
- DM Sans and IBM Plex Mono are bundled locally.
- Shared buttons, badges, cards, headings and metrics live in src/components/ui.tsx. IconTile provides consistent semantic colors and sizes.
- Feature routes share the workspace selectors, authentication boundary and scoping in src/App.tsx and src/workspace.tsx.
- src/api.ts contains typed API contracts and request handling. Data states and tables live in src/components/data.tsx.
- src/live.css defines forms, report layouts, SQL editor and relationship styles. Add new features through the shared navigation rather than creating a separate shell.
