# AnalyzeDB frontend

The application shell provides shared navigation, responsive layouts, an overview preview, quick navigation and theme preferences. Example database metrics are explicitly illustrative. Each planned backend feature has a route and an empty-state scaffold.

## Run locally

Use Node.js 24 or newer.

```sh
npm ci
npm run dev
```

Vite proxies API requests to the backend on port 3000 during development.

```sh
npm run build
npm run typecheck
npm test
```

The browser tests require Google Chrome. They cover navigation, keyboard search, theme persistence, sidebar collapse and mobile layout. Deploy the production build with an SPA fallback to index.html.

## Design system

- Color tokens in src/styles.css support light and dark themes.
- DM Sans is the UI font and IBM Plex Mono is used for technical labels.
- The sidebar groups features by workspace, schema intelligence, performance, and optimization.
- Shared buttons, badges, cards, section headings and metric cards live in src/components/ui.tsx.
- Add feature routes to src/navigation.ts and render each feature through the application shell.

Authentication, live database connections, and data fetching are planned for the next frontend milestone. The AI assistant is planned separately.
