# Ascent web app

The React 19 client uses TypeScript, Vite, React Router and Tailwind CSS 3. Start with the [local setup](../README.md#local-setup).

## Checks

Run these commands from `frontend/`.

```bash
npm ci
npm run lint -- --deny-warnings
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts its own Vite server on port 5194 and supplies API responses from test fixtures. It needs no running database or OAuth credentials. To use installed Google Chrome instead of downloading Chromium, run `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e`.

## Search behavior

A URL such as `/jobs?job_type=internship&is_remote=true&sort=salary&page=2` restores the search. Each page requests 12 results. Changing a filter starts on page one. Search requests are cancelled when the query changes. The total comes from the API's `X-Total-Count` response header.
