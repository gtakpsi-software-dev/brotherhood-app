# rush-public

Rushee-only API for rush.gtakpsi.org. Contract: `../docs/RUSH_CONTRACT.md`. Connects only to the intake database; never imports `../backend` or `../src`.

## Run

```
npm install
RUSH_MONGODB_URI=mongodb://127.0.0.1:27017 npm start
```

Without Gmail settings and outside production, sign-in codes are printed to the console.

## Test

```
npm test
```

Uses `node:test`, supertest and mongodb-memory-server (downloads mongod on first install). If the download fails on a new Debian release, run with `MONGOMS_DISTRO=debian-12`.

## Environment

| Variable | Required | Default |
|---|---|---|
| `RUSH_MONGODB_URI` | production | `mongodb://127.0.0.1:27017` |
| `RUSH_DB_NAME` | | `rush_public` |
| `RUSH_JWT_SECRET` | production, 32+ chars | random per process |
| `RUSH_CODE_KEY` | production, 32+ chars | random per process |
| `RUSH_WEB_ORIGINS` | production | comma list; `http://localhost:3000,3001` added outside production |
| `RUSH_EMAIL_DOMAINS` | | empty = any domain |
| `RUSH_MAIL_DAILY_CAP` | | `400` |
| `RUSH_SEASON_CAP` | | `1000` registrations per season |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | production | |
| `MAIL_FROM` | | `AKPsi Georgia Tech` |
| `PORT` | | `5100` |
| `NODE_ENV` | | `production` in the image |

Startup fails in production if `RUSH_JWT_SECRET`, `RUSH_CODE_KEY` or `RUSH_MONGODB_URI` is missing.

## Notes for rush-web

- Requests from an origin not in `RUSH_WEB_ORIGINS` get 403.
- `GET /v1/me/photo` needs the bearer token, so fetch it and show it as a blob URL.
- `POST /v1/auth/code` always answers `202 { ok: true }`, including for addresses outside `RUSH_EMAIL_DOMAINS`.
