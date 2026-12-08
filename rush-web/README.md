# rush-web

The rushee site for rush.gtakpsi.org: sign in with an emailed code, register, add a photo, mark when they can interview, see their PIS time once it is scheduled, and show a check-in QR at the door. It talks only to `rush-public` and has no brother features. It must never import from `../src`, `../backend` or `../rush-public` (ESLint enforces this).

The API it calls is in [`docs/RUSH_CONTRACT.md`](../docs/RUSH_CONTRACT.md).

## Env

Copy `.env.example` to `.env.local`.

| Variable | What |
|---|---|
| `NEXT_PUBLIC_RUSH_API_URL` | Origin of `rush-public`, e.g. `https://rush-public-xxxx.a.run.app`. Also added to the CSP `connect-src`. |
| `NEXT_PUBLIC_CHECKIN_BASE` | Prefix for the QR, `https://brothers.gtakpsi.org/rush/checkin/` |

Both are baked in at build time, so redeploy after changing them.

## Run

```
npm install
npm run dev      # http://localhost:3100
npm run lint
npm run build && npm start
```

`rush-public` must allow `http://localhost:3100` in `RUSH_WEB_ORIGINS` for local work.

## Deploy

Its own Vercel project, separate from the brothers app:

1. New Vercel project from this repo, Root Directory `rush-web`, framework Next.js.
2. Set both env vars for Production and Preview. Do not add any brother-side variables.
3. Add the domain `rush.gtakpsi.org`.
4. Optional: Ignored Build Step `git diff HEAD^ HEAD --quiet -- .` so it only builds when `rush-web/` changes.

Every page is rendered per request because the CSP uses a fresh nonce each time (`src/middleware.js`).
