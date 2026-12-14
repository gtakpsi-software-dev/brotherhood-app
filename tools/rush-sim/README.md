# rush-sim

A local simulator for a full rush and the pledge program at chapter scale. You take part live in three tabs (admin, brother, rushee) while about 80 sim brothers and 200 sim rushees act around you through the real APIs.

It is a standalone package: the app never imports it and it is never deployed. It talks to a **staging** copy of the app (separate Cloud Run services and Atlas cluster) or to a throwaway local stack, and refuses to run against production.

## Run it

```
cd tools/rush-sim
npm install
cp .env.example .env      # fill in the target, secrets and your owner emails
npm start                 # control panel on http://localhost:4400
```

`npm start -- --env .env.staging` reads another env file first; `.env` still fills in anything it doesn't set (handy for keeping `SIM_OWNER_*` in one place).

### Throwaway local stack

`npm run local-stack` starts an in-memory Mongo on 27217, a second brother API on 5055 (intake DB `rush_public_sim`) and rush-public on 5155, all from this checkout, with fresh secrets and email/AI keys blanked. It writes `.env.localstack`. Then:

```
npm start -- --env .env.localstack
```

Everything disappears when you stop it. This is the way to develop locally without touching the preview: the brother API forces the database name `resume_db` in `backend/src/config/database.js`, so a second API can't point at a `resume_db_sim` on the preview's Mongo, and the preview's seeded accounts trip the safety check anyway.

### Your three tabs

- **Admin and brother:** Setup creates `SIM_OWNER_ADMIN_EMAIL` (admin) and `SIM_OWNER_BROTHER_EMAIL` (brother, on the bid committee) with `SIM_OWNER_PASSWORD`, unless they already exist. Sign in on the brother site as usual.
- **Rushee:** press **Code for my rushee tab**. The sim writes a sign-in code for `SIM_OWNER_RUSHEE_EMAIL` straight into rush-public's `emailcodes` and shows it in the panel. No email is sent.

## Environment

| Variable | Default | What it is |
|---|---|---|
| `SIM_BROTHER_API_URL` | `http://localhost:5000` | Brother API base URL |
| `SIM_RUSH_API_URL` | `http://localhost:5100` | rush-public base URL |
| `SIM_MONGODB_URI` | `mongodb://127.0.0.1:27117/?replicaSet=testset` | The cluster both services use |
| `SIM_RESUME_DB` / `SIM_INTAKE_DB` | `resume_db` / `rush_public` | App DB and the intake DB (`RUSH_DB_NAME`) |
| `SIM_JWT_SECRET` | required | The brother API's `JWT_SECRET`; sim actors get tokens minted exactly like `utils/jwt.js` (`{ id, email, role, v }`, HS256, 24 h) |
| `SIM_RUSH_CODE_KEY` | required | rush-public's `RUSH_CODE_KEY`; codes are stored as HMAC-SHA256 of `email:code` |
| `SIM_RUSH_JWT_SECRET` | optional | rush-public's `RUSH_JWT_SECRET`, to re-sign rushees in after a restart without a new code |
| `SIM_OWNER_ADMIN_EMAIL`, `SIM_OWNER_BROTHER_EMAIL`, `SIM_OWNER_RUSHEE_EMAIL`, `SIM_OWNER_PASSWORD`, `SIM_OWNER_FIRST_NAME`, `SIM_OWNER_LAST_NAME` | | Your accounts |
| `SIM_BROTHERS`, `SIM_BIDCOM`, `SIM_RUSHEES` | 80, 18, 200 | Scale |
| `SIM_SEASON_TERM`, `SIM_SEASON_YEAR`, `SIM_TIMEZONE` | Spring, 2027, America/New_York | The season the sim creates (term and year must be free) |
| `SIM_DENYLIST` | `gtakpsi-db.fuousxc,brothers.gtakpsi.org,rush.gtakpsi.org` | Refused hosts; add the production API hosts |
| `SIM_MAX_FOREIGN_USERS` | 5 | Most non-sim, non-owner accounts allowed in the target |
| `SIM_SPOOF_IPS` | `auto` | Per-actor `X-Forwarded-For` (on when both APIs are on localhost) |
| `SIM_PORT` | 4400 | Panel port (bound to 127.0.0.1) |

`.env`, `.env.*` (except the example) and `node_modules` are gitignored.

## Safety

- Before connecting to anything, every URI and URL is checked against `SIM_DENYLIST`. A match stops the process.
- After connecting, it counts accounts in `users` whose email isn't `@sim.invalid` and isn't one of your owner emails. More than `SIM_MAX_FOREIGN_USERS` stops the process. Setup, Reset and every panel action re-run the check.
- Setup checks the pairing: the brother API must accept a token minted for a user in this database, and rush-public must accept a code written into this intake database. Otherwise it stops with a message rather than writing to the wrong place.
- Every fake person has a fake name and an `@sim.invalid` email. The sim never calls `/v1/auth/code`, sign-up, password reset or AI summaries, so nothing emails anyone and no AI call is made.
- The panel only listens on 127.0.0.1, checks the Host header, and needs a custom header plus a local Origin for every write.

## Phases

Each card in the panel is a phase. Buttons run one step; buttons marked as services (members, voters, pledges, scribes, auto-run) keep running until you press them again. Everything reads current state from the API or database first, so you can act in your own tabs in between.

1. **Setup.** Writes the sim admin (an admin with `owner: true`), 80 brothers (first 18 on bid committee) and your two owner accounts into `users` with the User model's shape. Turns `rush`, `points`, `events` and `pledgeProgram` on for everyone through `PATCH /api/features/:key` (old values are saved for Reset). Then, as the sim admin through the API: creates the season, saves nights (a pre-rush event, Night 1, Night 2, Closed Night), the rubric, the default form and PIS settings and questions, generates the PIS window (12 slots plus 4 fallback slots), sets the bid committee and publishes.
2. **Registration wave.** N rushees spread over a window: the sim writes an `emailcodes` document (10-minute expiry, 0 attempts), calls `POST /v1/auth/verify`, `POST /v1/me`, then `PUT /v1/me/photo` with an initials JPEG made by `sharp` (about 4 KB).
3. **Open nights.** Moves the night to now (and closes comments on earlier nights), republishes, then door brothers check rushees in by QR token (`GET /checkin/token/:token`, `POST /checkin`) or by name search. Every sim brother loads the roster and comments on rushees who checked in, with ratings from each rushee's hidden quality plus noise; about 8% of comments are vague and 5% contradict their scores. Comments are released to bid committee at the end. **Authors revise flagged comments** has each flagged author load `GET /me/flags` and rewrite through `PATCH /comments/:id`. Failed requests are logged as warnings with their status, and it warns when the API shows authors fewer flags than are open.
4. **Bid committee night.** Sets up both rooms for tonight's meeting date (Bid Comm 1 led by your brother account when the toggle is on). **Members watch rooms** polls `/bidcom/room` every 1.5 s per member and casts quick votes after 1 to 8 s. The **fast** toggle makes members poll about every 0.35 s and vote within 0.2 to 1 s, and the sim lead skips its pauses between rushees; it's off by default. **Bid Comm 2 lead works** goes bottom-up through the list: marks each rushee discussed, writes the cloud summary section under a lease, runs a PIS-invite vote (plus a move vote every third rushee, applied to the sorting board), and ends votes after 25 s if someone hasn't voted. **Flag** has members flag short or contradictory comments. **Mark PIS invites by score** marks clear yes and no cases (average ≥ 3.15 with an open night, or below 2.85) and leaves borderline ones for you; publishing is yours unless the toggle is on.
5. **PIS.** Invited rushees pick 2 to 6 slots on rush-public (sometimes a fallback slot, 40% flexible). Brothers mark about 45% of slots. Build and publish runs only with the toggle on (otherwise it's yours). Interviewers fill every question, typing long answers in two saves under a lease and dropping it, give their verdicts, and the first sim interviewer marks it complete (3% no-shows). Bucket questions only appear once a slot is within its reveal lead, so with the default future PIS window only fixed questions are filled.
6. **Closed night.** Marks closed-night invites from score and completed PIS (borderline left for you), optionally publishes, then runs the night with invited rushees plus three walk-ins who get the "not invited" warning.
7. **Sorting.** Moves cards to In (average ≥ 3.6), Mid (≥ 2.8) or Out through `PATCH /sorting/:code`, spread across committee members. About one in eight stays put for you.
8. **Bid vote.** You run it. **Brothers poll + vote** has every sim brother poll `/vote/state` every 2 s like a phone; when a ballot opens they vote within a few seconds (yes odds from the rushee's quality, 5% abstain, 6% change their vote, 3% sit out). **Set headcount** sets it to the sim count plus you. **Auto-run** (only with its toggle on) opens and closes bid ballots for Mid then Out; stopping it closes the ballot it opened. Reveal and finalize are always yours.
9. **Close + pledges.** **Check close routes** calls `GET /api/rush/seasons/:id/close` and says whether it exists. **Convert** reads the close preview and posts `{ pledgeClass: "Spring 2027", emails: { [rusheeId]: "personal.<gt local part>@sim.invalid" } }` for every sim bid without an account (it needs the outcomes finalized after the reveal); running it again converts only new bids, **Purge** posts `{ confirm: <season name> }` (tick "without converting" for a test season). If the routes aren't there, **Seed pledges directly** creates pledge accounts from rushees with a bid, else the In cloud. **Claim pledge accounts** gives sim pledges a password hash so they can sign in, the way the email-code claim would.
10. **Pledge program.** Sets up a pledge semester, a 1:1 week ending in 6 days and a points semester with categories when none is active. Sim pledges check their home every ~20 s and hand in your open tasks (link, text, PDF or check-off). Sim brothers log 1:1s with the real rubric. **Start feedback session** creates a live session with four sim scribes; **Scribes type** follows the current pledge (you pick it, or turn on the toggle) and types into sections under the lease protocol in `utils/sheetLease.js`. **Mock round** creates random pairings (or paste your own in the admin tab) and **Brothers send feedback** fills the round's form. **Chapter event** creates an event and has most members exchange the screen's QR token for a pass and check in. **Manual points** adds a few adjustments, including a negative one. AI summaries are never triggered.
11. **Load bursts.** All brothers vote within 10 s (on your open ballot, or a custom load-test ballot that isn't part of the reveal), N rushees register within 2 minutes, everyone opens the rush home at once (season, me and photo for every rushee; live, roster and me for every brother), and the bid committee polls its rooms for 5 minutes. Each burst is measured on its own requests only and warns when p95 is over 1 s or anything returns 5xx.
12. **Reset.** Purges through `close/purge` when it exists, then deletes the sim season's rows in every rush collection and the intake DB (registrations, slots, photos, the published season), the pledge-program, 1:1 and points records the sim created or that belong to sim accounts, sim accounts and your owner accounts if the sim created them, sim email codes and rate counters, and restores the feature switches. The API caches switches for 30 s.

## Rate limits

The panel's **Rate limits** table works out which limits a run will trip. None of the limit numbers have env overrides; what the services do read:

- `TRUST_PROXY` (both services, default 1) decides what counts as the client IP. Locally nothing sits in front, so each sim actor's `X-Forwarded-For` is its IP and per-IP limits don't bite. On Cloud Run all sim traffic shares one IP, so `POST /v1/auth/verify` (20 per 15 min per IP) allows about 20 registrations per 15 minutes and `GET /v1/season` (120 per min per IP) trips in the home burst. Setting `TRUST_PROXY=2` on the **staging** services should make them key on the sim's header, assuming Cloud Run appends the caller's address after it; check with one request before a big run. Never set that in production.
- `RUSH_SEASON_CAP` (default 1000) caps registrations per season.
- `RUSH_EMAIL_DOMAINS` is only checked by `/v1/auth/code`, which the sim never calls, so `@sim.invalid` works on a gatech.edu-only staging.
- Brother API limits are per user (60 writes and 120 reads a minute, 600 live polls), so the sim spreads writes: door brothers are sized to the check-in window and sorting and invite marks are shared across committee members.

## Layout

```
src/index.js          start-up, safety check, panel
src/config.js         env
src/safety.js         denylist, foreign-account check
src/world.js          shared state: actors, token minting, rushee tokens, roster, qualities
src/http.js           fetch client that times every request
src/stats.js          per-endpoint p50/p95/max and error counts; burst scopes
src/db.js             Mongo connection and the sim's state document
src/tasks.js          running steps and services, stop
src/fake.js           names, comment and note templates
src/avatar.js         initials JPEG, tiny PDF
src/limits.js         rate-limit report
src/actions.js        panel buttons → phase functions
src/phases/*.js       one module per phase
src/panel/            the control panel
scripts/local-stack.js throwaway local stack
```

The sim keeps its bookkeeping (season id, ids it created, old feature switches) in `rushsim_state` and rushee tokens in `rushsim_tokens`, both in the target app database and both removed by Reset.
