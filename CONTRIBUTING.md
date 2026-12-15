# Contributing

Thanks for your interest in TrackWISE.

## Workflow

1. Fork the repository and create a branch from `main`.
2. Install dependencies with `npm install` and copy `.env.example` to `.env`.
3. Make your change. Keep it focused on one topic.
4. Run `npm run check`, `npm run lint` and `npm run test` before opening a pull request.
5. Open a pull request that explains what changed and why.

## Guidelines

- Follow the existing code style (ESLint and Prettier settings are in the repo).
- Do not commit secrets, `.env` files or real user data.
- Add or update tests when you change behavior.
- Database changes need a new migration in `migrations/`. Do not edit migrations that already shipped.
