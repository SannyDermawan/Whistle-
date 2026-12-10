# Deploying Whistle (hosted, no machine left running)

Whistle runs in two modes with the same code:

| | Self-hosted | Hosted (this guide) |
|---|---|---|
| Web | `npm start` | Vercel |
| Database | local libSQL file (`data/whistle.db`) | Turso (libSQL over HTTPS) |
| Telegram | long polling in `npm run agent` | webhook: `POST /api/telegram` |
| Scheduler | loop every 20 s in `npm run agent` | external cron calls `GET /api/cron` every minute |

Both modes run `runCycle()` (`src/agent/cycle.ts`). Every step is idempotent: status changes are atomic
transitions and Telegram notices are claimed in an outbox table, so overlapping or repeated cron calls are safe.
All three services below have free plans that need no card.

## 1. Database (Turso)

1. Sign up at turso.tech and create a database (any region close to Vercel's, e.g. Singapore).
2. Copy the database URL (`libsql://...`) and create a token.
3. Optional, to start with the existing challenges: put both in your local `.env` as
   `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` and run `npm run db:push`. It copies the local file's rows
   (not the HTTP cache) and is safe to run twice. Remove the two lines from `.env` afterwards if you want
   local development to keep using the file.

## 2. Web + bot (Vercel)

1. Import the GitHub repository in Vercel (framework: Next.js, defaults are fine).
2. Environment variables: everything from `.env.example` you use, plus
   `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CRON_SECRET`, `TELEGRAM_WEBHOOK_SECRET`
   (two long random strings), and `PUBLIC_BASE_URL=https://<project>.vercel.app`.
3. Deploy. `GET /api/health` answers once it is up.
4. From your machine, with the same `PUBLIC_BASE_URL`, `TELEGRAM_BOT_TOKEN` and
   `TELEGRAM_WEBHOOK_SECRET` in `.env`: `npm run webhook`. It registers the webhook and the command list.
   `npm run webhook -- off` hands the bot back to local polling. While a webhook is set, `npm run agent`
   runs the scheduler only and does not poll.

## 3. Scheduler (cron-job.org)

Vercel's free cron runs once a day; deadlines need about a minute. Create a job at cron-job.org:

- URL: `https://<project>.vercel.app/api/cron`, every minute
- Header: `Authorization: Bearer <CRON_SECRET>`

The route answers `401` without the header. Its JSON reply counts what the pass did;
`/status` shows the heartbeat it writes.

## Limits worth knowing

- A verdict is posted within about a minute of being due (cron interval), plus the usual few minutes
  for CoinGecko's minute candles to settle.
- Each Telegram update and each cron pass must finish inside the function limit (60 s set in the routes).
  A challenge that needs CoinGecko lookups and the language model typically takes 3-15 s.
- Secrets live only in Vercel's environment settings and your local `.env`. Webhook errors are logged
  by message only, because grammY's error objects include the bot token.
