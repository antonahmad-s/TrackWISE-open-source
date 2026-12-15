# TrackWISE

[![CI](https://github.com/antonahmad-s/TrackWISE-open-source/actions/workflows/ci.yml/badge.svg)](https://github.com/antonahmad-s/TrackWISE-open-source/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A bug tracking and project management system for software teams. React + Vite frontend, Hono backend (Node or Cloudflare Workers), PostgreSQL via Drizzle ORM.

## Features

- Bug management: create, assign, comment, attach files, track history
- Configurable parameters: statuses, priorities, severities, environments, services and custom fields are managed from the admin UI
- Role-based access control with editable roles and permissions
- Dashboard, reports and advanced filtering
- Notifications: in-app, email (SendGrid / MailerSend / SMTP) and Telegram
- Security tooling: audit logs, auth logs, security dashboard, upload scanning, rate limiting
- Built-in API documentation page and a spreadsheet integration API (see `SHEET_INTEGRATION_API.md`)

## Tech stack

| Layer    | Technology                                                    |
| -------- | ------------------------------------------------------------- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Recharts |
| Backend  | Hono, Node.js or Cloudflare Workers                           |
| Database | PostgreSQL (e.g. Supabase), Drizzle ORM                       |
| Auth     | JWT in HTTP-only cookies, bcrypt                              |
| Tests    | Vitest, Jest, Playwright                                      |

## Getting started

### Prerequisites

- Node.js (see `.node-version`) and npm
- A PostgreSQL database
- Optional: Cloudflare account, email provider, Telegram bot token

### Setup

```bash
git clone https://github.com/antonahmad-s/TrackWISE-open-source.git
cd TrackWISE-open-source
npm install
cp .env.example .env            # Node dev server
cp .dev.vars.example .dev.vars  # Cloudflare Workers (wrangler dev)
```

Edit `.env` and set at least `DATABASE_URL` and a strong `JWT_SECRET` (32+ random characters).

```bash
npm run db:push   # create tables
npm run dev       # frontend on :5173, API on the port set in .env
```

### Run everything with Docker

```bash
export POSTGRES_PASSWORD='choose-a-password'
export JWT_SECRET='choose-32-or-more-random-characters'
docker compose --profile app up --build
```

This starts PostgreSQL, Redis and the app in development mode (frontend on http://localhost:5173, API on http://localhost:5000) and creates the tables on start. Without `--profile app` only PostgreSQL and Redis start.

### Demo data

Demo users are not created by default. To create them, set a password and run the seed script:

```bash
SEED_DEMO_PASSWORD='choose-a-strong-password' node scripts/seed-database.js
```

If `SEED_DEMO_PASSWORD` is empty, a random password is generated and printed once. Never seed demo users in production.

## Configuration

| Variable             | Purpose                                                         |
| -------------------- | --------------------------------------------------------------- |
| `DATABASE_URL`       | PostgreSQL connection string                                    |
| `JWT_SECRET`         | Secret used to sign tokens                                      |
| `ALLOWED_ORIGINS`    | Comma-separated list of frontend origins allowed by CORS        |
| `APP_URL`            | Public frontend URL, used for links in emails and notifications |
| `TRUST_PROXY`        | `true` only behind a proxy that overwrites `X-Forwarded-For`    |
| `SEED_DEMO_PASSWORD` | Password for demo users created by the seed scripts             |

See `.env.example` and `.dev.vars.example` for the full list.

### Telegram webhook (Cloudflare Workers)

The Worker only accepts Telegram updates that carry your secret. Set it, then register the same value with Telegram:

````bash
wrangler secret put TELEGRAM_WEBHOOK_SECRET --config wrangler.workers.toml
curl "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -d "url=https://<your-worker-host>/api/telegram/webhook" \
  -d "secret_token=<same value>"
```n
Without TELEGRAM_WEBHOOK_SECRET the webhook endpoint returns 503.

## Scripts

| Command                 | Description                           |
| ----------------------- | ------------------------------------- |
| `npm run dev`           | Start frontend and API in development |
| `npm run build`         | Build the frontend                    |
| `npm run check`         | Type-check with TypeScript            |
| `npm run lint`          | Run ESLint                            |
| `npm run test`          | Run Vitest                            |
| `npm run test:e2e`      | Run Playwright tests                  |
| `npm run db:push`       | Push the schema to the database       |
| `npm run deploy:worker` | Deploy the API to Cloudflare Workers  |

## Security

Report vulnerabilities privately, see [SECURITY.md](SECURITY.md). Do not commit `.env`, `.dev.vars` or any credentials.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
````
