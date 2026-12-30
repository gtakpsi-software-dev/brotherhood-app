# Rush rebuild plan

Status: plan only, nothing built. Written 2026-12-06 from a read-only look at the old rush app (React, Rust/Axum, three websocket services, Redis, Firebase) and this repo.

## 0. Decisions (owner, 2026-12-06)

- Match the old app's workflows; no extra anonymizing of brothers. Bid committee sees comment authors by name. Bid committee mode hides rushee name, major and class behind shuffled numbers, as the old app does, but enforced on the server.
- Checkpoint: **Dec 23** (replaces Jan 10) for the rushee app and season settings.
- One Gmail app password, shared with brothers-api (no second one).
- Keep housing (used for bid pranks). Fields match the old form: first/last name, email, housing, phone, major, pronouns, class year, how they heard (exposure), photo, PIS availability, flex window (+/-30 min). No GTID; check-in is by QR.
- After every rush, once the new pledge class is created, **all rush data is deleted** (both databases: registrations, photos, comments, PIS, sorting, votes, attendance). Nothing is kept except the pledge accounts created by conversion.
- DNS for rush.gtakpsi.org is done later, at deploy time. The scoped Atlas user is also only needed at deploy time.

- **PIS (2026-12-07):** rushees and brothers both mark every slot they can make; nobody books. A PIS manager clicks Build schedule, which places each rushee in one slot (capacity and flex window respected) with N interviewers (default 2), then Publish pushes each rushee's time to the rush site. Questions are entered per season: fixed (long or multiple choice), buckets (one drawn per bucket per interview at reveal) and per-interviewer verdict questions. Eligibility for bids: at least one open night and a completed PIS, shown as a badge only.

- **Invites (2026-12-08):** PIS and closed night are invite only, as two separate invites. After the open nights bid committee sorts everyone and votes on PIS invites; after PIS night it votes on closed night invites. Each invite is marked by bid committee (with an optional reason, bid committee only), and published separately by a bid committee chair (`rush.bidcom.manage`) or an admin. Uninvited rushees notice nothing: no closed night on the public schedule, no interview card, no "not invited" message.
- **PIS availability at registration (2026-12-08, reverses the invite-only availability above):** everyone picks PIS times at registration (info, photo, interview availability; "Pick times later" skips the last step). PIS interviews stay invite only: the scheduler only places PIS invitees, and a rushee sees an interview card only once a time is published for them.
- **Night kinds (2026-12-08):** each night is an open night, a closed night or a pre-rush event (cookie decorating, tabling at org fairs). Events are public schedule items only: no comments, check-in or eligibility. Closed nights are never published to the intake season.

## 1. Goals and dates

Brother-side rush moves into brothers.gtakpsi.org. A separate rushee app, rush.gtakpsi.org, gets its own deployment, service, secrets and database user, so it cannot reach brother data even if fully compromised. Everything is hosted (Vercel, Cloud Run, Atlas M0, GridFS), configured per season in the UI, and stores no GTIDs.

Next season, from the old repo's `data/season_seed/` (times in ET):

| Event | Date |
|---|---|
| Night 1 / Night 2 | Mon Feb 1 / Tue Feb 2, 2027, 5:00 PM |
| PIS | Fri Feb 5, 12:00–6:00 PM, 12 slots × 12 rushees; Sat Feb 6, 6:00–10:00 PM, 8 slots × 2 |
| Closed Night | Sun Feb 7, 2027, 5:00 PM |

That is eight weeks from today, and winter break falls inside them.

## 2. Architecture

```
          RUSHEES (public internet)                       BROTHERS (verified accounts)
                    |                                                 |
   +----------------v-----------------+            +------------------v------------------+
   | rush.gtakpsi.org                 |            | brothers.gtakpsi.org                |
   | Vercel project "rush-web"        |            | Vercel project "brotherhood-app"    |
   | rush-web/ (own Next app; no      |            | src/ (+ /rush/* pages)              |
   | brother code in the bundle)      |            |                                     |
   +----------------+-----------------+            +------------------+------------------+
                    | Bearer rushee JWT (aud=rush)                    | Bearer brother JWT
 ===== BOUNDARY A: separate service, SA, secrets =====                 |
   +----------------v-----------------+            +------------------v------------------+
   | Cloud Run "rush-public" us-east4 |            | Cloud Run "brothers-api" us-east4   |
   | rush-public/ (own package.json + |            | backend/ (+ backend/src/rush/)      |
   | Dockerfile; never imports        |            | SA brothers-api                     |
   | backend/)                        |            | MONGODB_URI, JWT_SECRET, ...        |
   | SA rush-public                   |            |                                     |
   | RUSH_MONGODB_URI, RUSH_JWT_SECRET|            |                                     |
   | RUSH_CODE_KEY, RUSH_GMAIL_*      |            |                                     |
   +----------------+-----------------+            +------+-----------------------+------+
                    | user rush_public_app                | user brothers_api     |
                    | readWrite@rush_public ONLY          | readWrite@rush_public | readWrite@resume_db
 ===== BOUNDARY B: Atlas database user =====              |                       |
   +----------------v-------------------------------------v--+   +---------------v--------------+
   | Atlas M0 · db rush_public (intake)                       |   | Atlas M0 · db resume_db      |
   | seasonPublic, pisSlots, registrations, emailCodes,       |   | users, ... + rushSeasons,    |
   | rateCounters, photos.* (GridFS)                          |   | rushees, rushComments,       |
   +----------------------------------------------------------+   | rushPis*, rushBallots, ...   |
                                                                  +------------------------------+
```

Data flows between the two databases. rush-public never reads from or writes to resume_db.

| Direction | What | When |
|---|---|---|
| brothers-api → rush_public | `seasonPublic` (name, nights, registration window, form options, PIS rules), `pisSlots` (time, capacity) | When the rush chair clicks Publish |
| brothers-api → rush_public | Published PIS times (`registrations.pisAssigned`), reopened availability (`pisReopenedAt`), freezing the season, purge | PIS manager publishes or reopens; season-close job |
| brothers-api → rush_public | Published invites (`registrations.invites.pis`, `registrations.invites.closedNight`), only on invitees and on rushees whose invite was removed | Bid committee chair or admin publishes a stage |
| rush_public → brothers-api (brothers-api reads) | Registrations (profile, photo, PIS availability, check-in token) | Live reads; brothers-api upserts a thin `rushees` row per registration id |
| rush_public → brothers-api | A rushee's photo, copied into the `photos` bucket in resume_db | Only when a rushee becomes a pledge |

Nothing decision-related flows back to rushees except the two published invites: no comments, sort column, reasons or votes.

**Atlas M0 check.** The Atlas docs confirm that a database user can be given "Specific Privileges", meaning a built-in role such as `readWrite` scoped to a named database. The Free-cluster limits page also mentions custom roles (they take up to 30 s to deploy) rather than ruling them out. I could not test this on our cluster. Phase 0 includes a pass/fail test: log in as `rush_public_app` and confirm that reading `resume_db.users` fails with Unauthorized. Atlas M0 network access is almost certainly `0.0.0.0/0`, because Cloud Run egress IPs change, so the separate credential is the real barrier.

**Other M0 limits to design around:** 100 operations per second, 500 connections and 512 MB of storage, all shared with the brotherhood app.
- brothers-api reaches the intake database with `mongoose.connection.useDb('rush_public')`, which reuses its existing connection pool.
- Rushees take photos in the browser, and the browser downscales them to about 600 px JPEG, around 80 KB. The server rejects anything over 400 KB, so 300 rushees use about 25 MB.
- Check current cluster usage before rush, since resume PDFs already sit in GridFS.

## 3. Feature inventory: old to new

| Old feature | New home | What changes |
|---|---|---|
| Registration + camera photo, GTID as key | Rushee app | Email code, no GTID; housing kept; photo downscaled in browser, magic-byte check |
| Self page `/rushee/:gtid/:access_code` | Rushee app `/me` | Session-based; own fields, PIS availability and assigned time, schedule, QR; delete-my-data |
| Night schedule (hardcoded) | Settings → rushee app | Edited in UI |
| Kiosk by typed GTID | Brother `/rush/checkin` | QR + name search with photo |
| PIS slots, signup, reschedule | Rushee app collects availability; brother app builds and publishes the schedule | Multi-select availability + flex; availability locks once a time is published or at a close time |
| Brother availability (identity from body) | Brother `/rush/pis` | Session identity |
| Auto-assign 2 interviewers (by name) | Brother admin | Schedule builder places rushees and interviewers together; user ids, N per interview, manual edits kept |
| Fixed + per-category random questions, 10-min reveal; bank on a public route | Brother app | In settings; drawn set only to assigned interviewers |
| Collaborative PIS editing (Socket.IO) | Brother app | One shared sheet per interview with per-question leases (§7) |
| Comments + 1–5 ratings ×4, once per night | Brother `/rush` (mobile-first) | Photo-grid lookup, one-screen comment form, rubric in settings |
| "See only your own" (client-side) | Brother app | Server-side `own` / `afterOwn` / `all` |
| Bid committee anonymous mode (client-side) | Brother `/rush/bidcom` | Server strips fields, anon codes |
| Bid committee review (done by hand / in docs) | Brother `/rush/bidcom/[anon]` | Flag a comment and ask its author to revise; shared per-rushee summary limited to tonight's stage; room quick votes, with a move vote feeding the board |
| Sorting board (websocket) | Brother `/rush/sorting` | Columns/tags in settings; polling + optimistic locking |
| Live voting, free-typed question, Pass/Fail (Redis, GTIDs) | Brother `/rush/vote` | Motions from templates; choices name the outcome; Mongo ballots
| Midterm mode | Brother app | Ballot subject can be a pledge |
| CSV exports | Brother admin | Permissioned, rate-limited, audited |
| Season setup/reset (Python), roles via scripts | Brother `/rush/admin` | Settings UI, copy season, close wizard, staff lists |

## 4. Data model

### rush_public (rush-public has readWrite; brothers-api has readWrite)

| Collection | Key fields | Indexes |
|---|---|---|
| `seasonPublic` | seasonId, name, status (`draft`/`open`/`closed`), registrationOpensAt/ClosesAt, nights[{id, name, startsAt, endsAt, location, details}], formOptions{classYears, exposureOptions, majorsFreeText}, pis{intro, locationText, rescheduleCutoffHours, flexWindowMinutes, availabilityClosesAt}, contactEmail, version | seasonId unique |
| `pisSlots` | seasonId, startsAt, endsAt, capacity, booked (informational count written by brothers-api), closed, fallback | (seasonId, startsAt) unique |
| `registrations` | seasonId, email, firstName, lastName, preferredName, pronouns, phone, major, classYear, exposure[], photo{fileId, contentType, updatedAt}, pis{availability[slotId], flexWindow, updatedAt}, pisAssigned{startsAt, endsAt, locationText, publishedAt} (brothers-api only), pisReopenedAt (brothers-api only), checkinToken (128-bit random), tokenVersion, consentAt, createdAt, updatedAt | (seasonId, email) unique; checkinToken unique; updatedAt |
| `emailCodes` | email, codeHash (HMAC), expiresAt, attempts, lastSentAt | email unique; TTL on expiresAt |
| `rateCounters` | key (`email:x`, `ip:x`, `mail:day:YYYY-MM-DD`), count, expiresAt | key unique; TTL |
| `photos.files/chunks` | GridFS | — |

### resume_db (only brothers-api)

| Collection | Key fields | Indexes |
|---|---|---|
| `rushSeasons` | name, term, status (`draft`/`live`/`closed`/`archived`), timezone, nights[{id, kind (`open`/`closed`/`event`), name, startsAt, endsAt, location, commentOpensAt, commentClosesAt}], invitesPublishedAt{pis, closedNight}, rubric{min, max, allowNotSeen, categories[{key, label, help}]}, commentVisibility, pisNotesVisibility, blindFields[], sorting{columns[{key, label}], tags[{key, label, color}], brothersCanView}, nights[].isOpenNight, pis{intro, locationText, rescheduleCutoffHours, flexWindowMinutes, interviewersPerSlot, revealLeadMinutes, availabilityClosesAt, questions{fixed[{id, text, type: long/mc, options}], buckets[{id, name, questions[{id, text}]}], verdict[{id, text, type, options}]}, builtAt, schedulePublishedAt}, voting{choices, eligibleStatuses[], ineligibleUserIds[], allowChange, showTallies, threshold}, staff{rushAdmins[], bidCommittee[], checkin[], pisManagers[]}, boardVersion, currentBallotId, anonSalt | one `live` at a time |
| `rushees` | seasonId, intakeId (registration _id), anonCode, rushNumber, sort{column, rank, tags[], notes, notesBy, version, updatedBy, updatedAt}, invites{pis, closedNight: {invited, reason, by, at}}, outcome (`none`/`bid`/`accepted`/`declined`/`withdrawn`), pledgeUserId | intakeId unique; (seasonId, sort.column, sort.rank) |
| `rushAttendance` | seasonId, rusheeId, nightId, checkedInBy, method (`qr`/`search`), at | (rusheeId, nightId) unique |
| `rushComments` | seasonId, rusheeId, authorId, nightId, text (≤2000), ratings{categoryKey: int or null}, createdAt, editedAt | (rusheeId, authorId, nightId) unique |
| `rushPisAvailability` | seasonId, userId, slotIds[], updatedAt | (seasonId, userId) unique |
| `rushPisInterviews` | seasonId, rusheeId, slotId, startsAt, endsAt, interviewerIds[], manual (bool), drawn[{bucketId, bucketName, questionId, text}] (set once), status (`scheduled`/`completed`/`noShow`), completedAt, completedBy, publishedAt | rusheeId unique per season; interviewerIds; slotId |
| `rushPisSheets` | interviewId, rev, answers{questionId: {value, updatedBy, updatedAt, rev}}, leases{questionId: {userId, until}}, verdicts{userId: {answers{questionId: value}, updatedAt}} | interviewId unique |
| `rushCommentFlags` | seasonId, commentId, rusheeId, authorId, flaggedBy, reason (`vague`/`inconsistent`/`inappropriate`/`other`), note, status (`open`/`revised`/`dismissed`), resolvedAt | (authorId, status); (rusheeId) |
| `rushBidcomReviews` | seasonId, rusheeId, sections{key: {value, updatedBy, updatedAt, rev}}, leases{key: {userId, until}}, discussed[{date, group, by, at}], quickResults[{voteId, date, stage, group, kind, question, counts, cast, outcome, text, at}] | rusheeId unique per season |
| `rushQuickVotes` | seasonId, rusheeId, anonCode, date, stage, group (1/2), kind (`move`/`pisInvite`/`closedInvite`), question, choices, status, eligibleIds, ballots[{voterId, choice}] (emptied on close), eligibleCount, startedBy, closedBy, closedReason, result{counts, cast, outcome, passed, text, prefilled} | one open vote per (season, date, group) |
| `rushBidcomPresence` | seasonId, date, userId, seenAt (room polls, written at most every 10 s) | (seasonId, date, userId) unique |
| `rushBallots` | seasonId, subject{type: `rushee` or `pledge`, id}, motion{template, fromColumn, toColumn, text}, choices[{key, label}] (built from the template, e.g. "Move to In cloud" / "Keep in Mid cloud" / "Abstain"), status (`open`/`closed`), openedBy, openedAt, closedAt, result{counts, eligible, outcomeKey, outcomeText} | (seasonId, status) |
| `rushVotes` | ballotId, voterId, choice, at | (ballotId, voterId) unique |
| `rushAudit` | seasonId, actorId, action (`invite.mark`/`invite.unmark`/`invite.fill`/`invite.publish`/`invite.vote`/`invite.emails`), stage, rusheeIds[], count, at | (seasonId, at) |

## 5. Permissions

Permissions are declared in code so the planned permissions panel can list them. None of them can ever be granted to a pledge; that rule is enforced on the server.

| Permission | Allows | Default holders (interim) |
|---|---|---|
| `rush.view` | Roster, rushee page, my comments, read-only sorting board (if on) | role ≥ brother |
| `rush.comment` | Comment and rate | role ≥ brother |
| `rush.view` (PIS part) | Availability form, own interviews and notes; sheets only for assigned interviewers | role ≥ brother (no separate `rush.pis.interview` yet) |
| `rush.vote` | Cast votes (plus eligibility rules) | role ≥ brother |
| `rush.checkin` | Door kiosk | season `staff.checkin` + rush admins |
| `rush.bidcom` | Anonymous dashboard, edit sorting and notes | season `staff.bidCommittee` + rush admins |
| `rush.bidcom.write` | Bid committee notes, invite marks, sorting card notes | leads and scribes of the latest meeting + `rush.bidcom.manage` |
| `rush.pis.manage` | Slots, questions, assignments | season `staff.pisManagers` + rush admins |
| `rush.vote.run` | Open/close ballots, eligibility | rush admins |
| `rush.manage` | Season settings, publish, close, convert, exports | rush admins: `role=admin` or season `staff.rushAdmins` |
| `rush.pii` | Rushee email/phone, personal-info export | rush admins |

- **Interim:** `rushPermissions(user, season)` combines role, owner and the season's staff lists, which a rush admin edits in the UI. Lists expire with the season, so there is no semester cleanup.
- **When the panel lands:** the staff lists become groups ("Bid Committee S27"), and directorship aliases ("VP Membership", "Rush") map to `rush.manage`.
- **Feature switch:** add `rush` to `utils/features.js`, set to admins-only while the module is being built.

## 6. API surface

### rush-public (`/v1`; CORS allowlist rush.gtakpsi.org only; zod `.strict()` on every body)

Rate limits are of two kinds. Per-IP limits use `express-rate-limit`, which counts in memory on each instance; the service runs with at most 3 instances, so that is acceptable. Per-email and global limits are stored in Mongo (`rateCounters`) and hold across instances.

| Route | Auth | Rate limit |
|---|---|---|
| `GET /health` | none | none |
| `GET /v1/season` (public info + nights) | none | 120/min/IP; 30 s cache |
| `POST /v1/auth/code` {email} | none; same response whether or not the email exists | 10/15 min/IP; per email: 60 s cooldown and 5/hour; global daily mail cap (e.g. 400) |
| `POST /v1/auth/verify` {email, code} | none | 20/15 min/IP; 5 tries per code, then the code is burned |
| `POST /v1/auth/logout-all` | rushee | 10/hour |
| `GET /v1/me` | rushee | 120/min |
| `POST /v1/me` (create registration; email taken from the token) | rushee (no registration yet); season open | 10/hour; season cap (e.g. 1000) |
| `PATCH /v1/me` | rushee; before registration closes | 30/hour |
| `PUT /v1/me/photo` | rushee | 10/hour; 400 KB max |
| `GET /v1/me/photo` | rushee (own photo only) | 120/min |
| `GET /v1/pis/slots` (times + available flag, no counts) | rushee | 60/min |
| `PUT /v1/me/pis/availability` {slotIds, flexWindow} | registered rushee; until availability closes or the schedule is published (unless reopened) | 30/hour |
| `DELETE /v1/me` (withdraw and erase) | rushee | 3/hour |

No route takes a rushee id. Everything is "me", taken from the token, so there is nothing to enumerate.

### brothers-api (`/api/rush`; `authenticate` + `requireFeature('rush')` + permission check per group)

| Group | Routes | Permission |
|---|---|---|
| Roster | `GET /rushees` (search, filter), `GET /rushees/:id`, `GET /rushees/:id/photo`, `GET /me/comments` | `rush.view` (+`rush.pii` for contact fields) |
| Comments | `POST /rushees/:id/comments`, `PATCH /comments/:id`, `DELETE /comments/:id` (author only) | `rush.comment` |
| Check-in | `GET /checkin/token/:token`, `GET /checkin/search?q=`, `POST /checkin` | `rush.checkin` |
| PIS (brother) | `GET/PUT /pis/availability`, `GET /pis/mine`, `GET /pis/interviews/:id?since=rev`, `POST/DELETE /pis/interviews/:id/lease/:questionId`, `PUT /pis/interviews/:id/answers/:questionId` {value, rev}, `PUT /pis/interviews/:id/verdict` {answers}, `PUT /pis/interviews/:id/status` {status} | `rush.view`; interview routes: assigned interviewer or `rush.pis.manage`; verdict: assigned interviewer only |
| My flagged comments | `GET /me/flags`, `PATCH /comments/:id` (revising resolves the flag) | `rush.comment`, author only |
| Bid committee review | `POST /bidcom/comments/:id/flag`, `PATCH /bidcom/flags/:id`, `GET /bidcom/reviews/:anonCode?since=rev`, `POST /bidcom/reviews/:anonCode/lease/:section`, `PUT /bidcom/reviews/:anonCode/sections/:section` (409 unless the section is in tonight's stage) | `rush.bidcom` |
| PIS (admin) | `GET /pis/board`, `GET /pis/questions`, `POST /pis/schedule/build` {seed?}, `POST /pis/schedule/publish`, `POST /pis/interviews` {rusheeId, slotId}, `PATCH /pis/interviews/:id` {slotId, interviewerIds, manual: false}, `DELETE /pis/interviews/:id`, `POST /pis/rushees/:id/reopen`, `GET/PUT /pis/seasons/:id/settings` | `rush.pis.manage` |
| Eligibility | `GET /pis/eligibility` (by anon code: openNight, pis) | `rush.sorting.view` |
| Bid committee | `GET /bidcom/rushees`, `GET /bidcom/rushees/:anonCode` | `rush.bidcom` |
| Invites | `GET /bidcom/invites`, `PUT /bidcom/invites/:stage/:anonCode` {invited, reason?}, `POST /bidcom/invites/:stage/fill` (everyone not in Out cloud; marks only) | `rush.bidcom` |
| Invites (publish) | `POST /bidcom/invites/:stage/publish` (`stage` is `pis` or `closedNight`) | `rush.bidcom.manage` (admins hold it) |
| Invitee emails | `GET /bidcom/invites/:stage/emails` (published invitees only; audited) | `rush.pii` (admins hold it) |
| Rooms | `GET /bidcom/room?since=version` (polled every 1.5 s), `GET /bidcom/nights`, `PUT/DELETE /bidcom/nights/:date` {stage, groups[{room, leadId, scribeId, memberIds, standbyIds}]} | read: `rush.bidcom` or `rush.bidcom.manage`; write: `rush.bidcom.manage` |
| Discussed tonight | `POST/DELETE /bidcom/rushees/:code/discussed` {group?} | group lead, `rush.bidcom.manage` |
| Quick votes | `POST /bidcom/votes` {code, kind, group?} (kind must be allowed for tonight's stage, else 409), `POST /bidcom/votes/:id/cast` {choice}, `POST /bidcom/votes/:id/end` | start: that group's lead only, not chairs or admins; end: group lead or `rush.bidcom.manage`; cast: members of that group tonight |
| Cloud criteria | `PUT /seasons/:id/bidcom-criteria` {criteria[{key, label, points}]} | `rush.bidcom.manage` |
| Sorting | `GET /sorting?since=version`; `PATCH /sorting/:rusheeId` {column, beforeId, tags, notes, version} | read: `rush.view` (if enabled) or `rush.bidcom`; write: `rush.bidcom` |
| Voting | `GET /vote/state?since=`, `POST /vote` {ballotId, choice} | `rush.vote` + eligibility |
| Voting (run) | `POST /ballots`, `POST /ballots/:id/close`, `GET /ballots/:id/tally`, `PUT /voting/eligibility` | `rush.vote.run` |
| Season | `GET/PUT /seasons/:id`, `POST /seasons` (copy previous), `POST /seasons/:id/publish`, `GET /seasons/:id/audit` | `rush.manage` |
| Close | `GET /seasons/:id/close`, `POST /seasons/:id/close/match` {text}, `POST /seasons/:id/close/convert` {pledgeClass, emails: {rusheeId: personalEmail}}, `POST /seasons/:id/close/purge` {confirm, skipConvert?} | admins only |
| Exports | `GET /exports/{roster,attendance,pis-schedule,ratings,results}.csv`, `GET /exports/personal-info.csv` | `rush.manage` (+`rush.pii`); `exportLimiter`; audited |
| Jobs | `POST /api/jobs/rush-purge` | `JOB_SECRET` (Cloud Scheduler) |

Every write uses `editLimiter`; reads use `lookupLimiter`. Fields stripped because of blind modes and visibility settings are removed in one projection function, and tests assert those fields are absent from the response.

## 7. Flows

**Rushee sign-in.** Emailed 6-digit code; no passwords, no magic links (GT's mail scanners can pre-open links and use them up).
1. The rushee enters an email. The server always replies "if it's valid, we sent a code."
2. The code is `crypto.randomInt`, stored as an HMAC with `RUSH_CODE_KEY`, and expires after 10 minutes.
3. A correct code returns a JWT signed with `RUSH_JWT_SECRET` (aud `rush`, 14 days, `v`=tokenVersion), kept in localStorage as the brotherhood app does today. A brother token fails on rush-public and a rushee token fails on brothers-api, because the secrets and audiences differ.
4. A new email continues to the registration form, then photo, then PIS availability ("Pick times later" skips it; the profile tab links back to it while it's open). Sign-in sends one email per device, which keeps volume under Gmail's daily limit. The limit is roughly 500/day for a consumer account; I did not verify the account type.

**Check-in.**
1. `/me` shows a QR code for `https://brothers.gtakpsi.org/rush/checkin/<checkinToken>`.
2. The door brother scans it with the phone's own camera. The brothers app shows photo, name, tonight's night (picked by the server from night windows; admins can override) and whether already checked in.
3. Tap Check in; unique per (rushee, night).
4. Fallback: name search (≥2 characters, ≤10 results, with photos). Walk-ins register on their own phone from a door poster. The token is useless without a brother session, and no in-app scanner is needed.

**PIS.**
1. **Setup:** a PIS manager generates slots in bulk (date, start, end, length, capacity; some marked fallback) and enters the season's questions in the admin PIS tab: fixed questions (long answer or multiple choice, e.g. "Are you available Thursdays @ 7PM?"), buckets (a name and several questions), and per-interviewer verdict questions (default "Would you extend this rushee a bid?" Yes/No/Unsure and "Why or why not?"). Settings: interviewers per PIS (2), reveal lead (10 min), availability close time, location. Slots are written straight to `pisSlots`.
2. **Rushee availability:** every registered rushee marks availability, at registration step 3 or later from the profile tab (`/me/pis`). They tap every slot they can make (fallback slots hide behind "I can't make any of these"), plus a flex checkbox (±flexWindowMinutes). They can change it until `availabilityClosesAt` or until the schedule is published (`season.pis.schedulePublishedAt` in the intake), unless a manager reopens them. Once locked, the profile says only "Your times are saved."; nothing on the site mentions invites or the schedule. Non-invitees' picks are kept but never used.
3. **Brother availability:** brothers tick slots on `/rush/pis`; they only see and change their own.
4. **Build schedule (`pisScheduler.js`, a pure function):** only PIS invitees are scheduled; manual placement needs a PIS invite too, and publish never sends a time to an uninvited rushee. Each rushee's candidate slots are their picks plus, if flex, non-fallback slots starting within ±flexWindowMinutes of a pick. Rushees with the fewest candidates go first; placement is a maximum matching (augmenting paths), first into slots that brothers can fully staff, then anywhere with room, preferring picked over flex and regular over fallback. Interviewers are filled scarcest slot first, least-loaded brother first, never two overlapping interviews for one brother. Manual, published and finished interviews stay put on a re-run; others keep their slot and interviewers when nothing changed. A seed (default from the season id) makes it deterministic. It reports unplaced rushees and understaffed interviews. Managers can place, move, swap interviewers (locks the interview), unschedule, or reopen a rushee's availability.
5. **Publish:** writes `registrations.pisAssigned = {startsAt, endsAt, locationText, publishedAt}` for every PIS invitee whose time changed (null for rushees no longer scheduled or no longer invited) and nothing else on registrations, and sets `season.pis.schedulePublishedAt` in the intake, which locks availability for everyone not reopened; later edits show as "not published" until the next publish. Invitees learn their time from the "Your interview" card that then appears under Schedule on `/me`; everyone else never sees an interview card.
6. **Reveal:** before `startsAt − revealLead`, fixed questions only ("Questions appear at 4:50 PM"). The first request after that draws one per bucket with an atomic set-if-absent on `drawn` (text snapshotted), so every viewer sees the same set and reloads keep it. Only assigned interviewers and PIS managers can fetch it; PIS managers see the whole bank in the admin tab.
7. **Shared sheet with per-question leases (replaces Socket.IO co-editing):** both interviewers work on one sheet. Focusing a question takes a 15 s lease on it (renewed while typing), so exactly one person types in a given answer at a time while the other can type in a different one. Saves are per answer (600 ms debounce, `$set` on `answers.<qid>` guarded by `rev`). Everyone polls the sheet every 1 s while the tab is open; the field someone else holds shows their name and their text updating live, read-only. A lost lease or stale `rev` never overwrites: the client keeps the local text and offers "copy mine". This keeps the "we're both in the same doc" feel without merge conflicts, works across Cloud Run instances, and fails safe when the connection drops. The same mechanism backs the bid committee summary (`sheetLease.js` on the PIS side; the client component `SharedText` is shared). Multiple-choice answers save without a lease but still check `rev`. Verdicts are per interviewer: each edits only their own, and only PIS managers and bid committee see all of them.
8. **Finish:** any assigned interviewer or manager marks the PIS complete or no-show (undoable).

**Invites.** After the open nights, bid committee sorts everyone and a lead or scribe marks PIS invites on `/rush/bidcom/invites` (stage switch: PIS invite or closed night invite) or on each rushee's page, with an optional reason ("why invite / no invite"). "Invite everyone not in Out cloud" fills the marks for the current stage; nothing reaches rushees until a chair or admin clicks Publish invites, which writes only the registrations whose invite changed. Closed night invites work the same after PIS night and carry the closed night's name, time, place and details; editing the closed night shows those invites as not published until the next publish. The list counts invited, not invited and undecided (no mark yet) per stage, with an Undecided filter. Holders of `rush.pii` get Copy invitee emails per stage: the published invitees' emails, comma-separated for Gmail BCC, with a one-per-line fallback when the clipboard is blocked. Marks, fills, publishes and email copies are audited in `rushAudit`. At closed night check-in, a rushee without a published closed night invite shows a warning, but can still be checked in.

**Eligibility (chapter rush guide).** To be considered a rushee must attend at least one open night and complete a PIS. Nights have a `kind`: open night, closed night or pre-rush event. Older nights without a kind fall back to `isOpenNight`, then to the name (names with "closed" are closed nights). Events never count, take no comments and have no check-in. The bid committee list, rushee page and sorting board show an "Ineligible so far" badge when either is missing; cards are never moved automatically.

**Comments (the part every brother uses during rush; mobile-first).**
- `/rush` opens on a photo grid of tonight's rushees, with a search box that filters by name instantly. The whole roster (~150–300 rows with small thumbnails) loads once per session and is cached, so lookup is local and instant; no scrolling hunt needed.
- Tapping a face opens one screen: big photo and name, rubric sliders or tap-scales sized for thumbs, the comment box, Save. Drafts autosave locally so a dropped connection loses nothing. "My comments tonight" lists who you've already done.
- Server picks the open night from its comment window; one comment per brother per rushee per night, locked once posted: no edits or deletes unless bid committee flags it. Ratings are integers in the rubric range or null ("not seen"). `own` returns only the caller's comments; `afterOwn` returns all once the caller has commented on that rushee.
- If bid committee flags a comment, its author gets a banner ("Bid committee asked you to revise 1 comment: too vague") linking straight to the comment; saving a revision marks the flag revised.

**Bid committee review.** Bid committee attends every night and reviews each rushee across all nights, closed night and PIS.
1. `/rush/bidcom` lists rushees by anon code with comment counts, rubric averages, open flags and review status. Server strips `blindFields` (rushee name, major, class by default); comment authors are shown by name, as in the old app. Comments and PIS notes are cleaned on the server to match (`rush/neutral.js`, 2026-12-30): with `name` hidden the rushee's names become their code, with `pronouns` hidden gendered words become they/them/person. The stored text never changes, authors see their own words, and the comment form and scribe notes warn about words that will be swapped. All five fields are blind by default.
2. Each rushee page shows every comment by night, PIS sheet and verdicts, and ratings per category. Any comment can be flagged with a reason and note, which goes to the author as above.
3. The group leads and scribes write a shared summary using the same lease mechanism as PIS; the rest of the committee reads it live. A scribe is optional and defaults to the lead. The last meeting's leads and scribes keep write access until the next meeting, and chairs and admins always have it (`rush.bidcom.write`). The same permission covers invite marks and sorting card notes. Sections follow the chapter's scribing template in three stages (open nights, PIS, closed night). The stage is tonight's meeting stage from Rooms, else by date. The rushee page shows only that stage's sections as editable, earlier stages' notes read only above, and hides later stages; the API refuses edits outside the current stage. The "why invite" sections are the invite marks themselves. Seasons saved with the old flat sections (strengths, concerns, PIS takeaways, summary) get the new template plus their old sections when they hold text; text under a removed section stays readable. A collapsible cloud criteria card (In / Mid / Out, what we discuss) is reference only and editable by chairs.
   - **Two rooms (2026-12-08):** per meeting night (dates roll over at 6 am in the season's time zone) a chair sets Bid Comm 1 and 2 with a lead, members, optional standby brothers (bid committee access for that night only) and a room. Group 1 reads the board top down, group 2 bottom up. A lead marks a rushee discussed tonight; the other group is refused and only that lead or a chair can undo it the same night.
   - **Quick votes:** a lead starts a blind vote on the rushee in front of them. Only that room's lead can start one; a chair or admin who isn't leading can end a vote, mark discussed or change the lead in Rooms. Open nights allow Move (In/Mid/Out) and PIS invite; PIS allows Move and closed night invite; closed night allows only Move, which is the final cloud. The API enforces this. There are no custom questions; anything else goes in the summary's Other section. Invite marks shown on the rushee page follow the same stages (PIS, then closed night, then none). Group members get a sheet on their phone and tap once; the result shows to that group when everyone present (room polled in the last 30 s) has voted or the lead ends it. Voter ids are dropped on close. Results are stored on the review with stage and night. An invite vote sets the invite mark to its outcome (simple majority) without publishing; a move vote offers the lead a one-tap move through the sorting board's PATCH. Separate from the chapter bid vote.
4. Cards move through the quick vote's "Move to …" result button (the sorting board's PATCH) or on the sorting board itself. The old placement vote and chair confirm are removed.

**Real-time: polling, not SSE or websockets.** Cloud Run caps streams at the request timeout (60 min max), doesn't guarantee reconnects reach the same instance, and its docs say state must be synced through an external store anyway. So clients poll a version endpoint while the tab is visible: voting every 2 s, sorting every 3 s, PIS sheets and the bid committee summary every 1 s. An unchanged version returns 304. Each instance caches the version and current ballot for 1 s, so Mongo sees about 1 read/s per instance however many brothers watch; this matters because M0 allows 100 ops/s. 80 voters is about 40 req/s, which 1–2 instances handle.

**Bid vote (deliberation), from the chapter's Fall 2025 flow chart.** Old pain points: the EVP typed each question by hand (slow, typos), and "Pass/Fail" was ambiguous.

The meeting walks the board column by column, skipping anyone already in **Voted On**:
- **In cloud:** if a brother says "mid", the rushee moves to Mid cloud immediately (no vote). No motion: move on; they stay In.
- **Mid cloud and Out cloud:** a brother moves "I move to extend Rushee X a bid". With no second, move on. Seconded: 7-minute discussion (timer), ended early by a motion to end discussion or when time runs out. Then a vote on Rushee X, and the rushee moves to **Voted On**.
- **Blind results:** nobody, including the runner, sees an outcome during the meeting. At the end the VPO reads out, for every rushee voted on, whether the motion to extend a bid passed or failed.
- **Last motion:** "I motion to place the In cloud into the pledge class", a single vote covering everyone left in In cloud. If it fails it can be run again from the reveal page until outcomes are saved. Outcomes can't be saved while the In cloud is waiting on a vote.
- **Before the vote (2026-12-30):** Rush admin → Bid vote → Before the bid vote has three separate releases (`PUT /seasons/:id/releases` {comments?, bidcom?, names?}, `rush.release`): rush comments and scores, and bid comm notes, to every brother on the rushee page, the vote screen and the projector (the runner always sees both); and names to bid committee and the sorting board. Room votes and invite reasons are never released. Copied seasons start with all three off.

How the app runs it (`/rush/vote`, run by the VPO/EVP; everyone else on their phones):
1. **Queue:** the runner's screen lists the current column with photos; tap a rushee to make them current. Every brother's phone shows that rushee's card (photo, name, bid committee summary).
2. **"Mid" in In cloud:** one tap moves the card to Mid cloud.
3. **Motion and second happen out loud, as today.** The app doesn't track seconds or take minutes; notes and transcription stay in the chapter's Google Doc. Once a motion is seconded, the runner taps "Motion to extend a bid".
4. **Discussion timer:** that tap starts a shared countdown (7:00, a setting) on every screen; the runner can end it early or skip it.
5. **Vote:** opens automatically when discussion ends. Buttons name the outcome: **Extend Alex a bid** / **Don't extend** / Abstain. Live count of how many have voted, never how they voted.
6. **Close:** the result is stored sealed; the card moves to Voted On.
7. **Reveal:** at the end, the runner opens "Read results" and steps through each rushee: "Alex: bid extended". Then the final In-cloud motion, then results feed the bid list.
- Thresholds are settings per motion type (pass threshold for bids: open question). One vote per brother per ballot; votes are unlinked from voters when the ballot closes.

**Midterm (pledges), same engine, from the Midterm flow charts.**
- **Resumes:** resume committee reviews for PIP (pledge improvement plan) or PTP. If 2/3 of reviewers recommend PTP, it's assigned and bigs are notified. If flagged for PIP: 3 minutes to review the resume, then a vote to extend PIP; 2/3 yes assigns it with no discussion. Otherwise 4 minutes of feedback discussion, during which a brother can move "I move to extend Pledge X a resume PIP on the stipulations ___" with 2 seconds. Then a 50%+1 vote to open a 3-minute "why PIP" discussion, then a 2/3 vote to extend. If it fails, back to the 4-minute discussion, and brothers can move again.
- **Interview:** 7 minutes of discussion split into "things done well" and "things to improve". A motion to extend a content/delivery PIP with stipulations from the cheat sheet needs 2 seconds, then 50%+1 to open a 3-minute "why PIP" discussion, then 2/3 to extend. Either way it returns to the 7-minute discussion.
- So the engine needs: motion templates with free-text stipulations (seconds happen out loud), chained votes (open discussion at 50%+1, then extend at 2/3), timers that can return to a parent discussion, and results visible immediately (midterm) or sealed until reveal (bid vote).

**Sorting.** Cards live in `rushees.sort` with fractional `rank` strings, so a move writes one document. Each `PATCH` carries `version`; a stale one gets 409 and the client refetches. Writes bump `boardVersion`. Drag presence is dropped in favour of "moved by X". Rush numbers stay hidden on the brothers' read-only board.

**Bid to pledge.** Built 2026-12-08 as step 2 of Close season.
1. Outcomes come from the reveal: saving outcomes sets `rushees.outcome` to `bid` or `none`.
2. "Create pledge accounts" makes a `User` for each bid: {email, firstName, lastName, role `pledge`, pledgeClass {term, year}, directory.phone, directory.major}, no password, and sets `rushees.pledgeUserId`. Accounts are matched by email ignoring case; anyone who already has one is skipped and reported, never merged or changed. Running it again creates nothing new. Photos are not copied.
3. The pledge signs in later through the normal email-code sign-in. Nothing is emailed at conversion.

**Season close.** Decided 2026-12-08: after every rush, once the pledge class exists, **all rush data is deleted**. Built as the Close season tab in Rush admin (`rush.manage` and `rush.pii`, so admins; never pledges):
1. Review bids: who becomes a pledge and who already has an account (`GET /seasons/:id/close`).
2. Create pledge accounts with a pledge class name and each new pledge's personal email (`POST /seasons/:id/close/convert` `{ pledgeClass, emails: { [rusheeId]: personalEmail } }`). The VPM sends bids by email and collects personal emails; the tab has one row per bid (photo, name, GT email, personal email box) and a "Paste from the VPM's list" box (`POST /seasons/:id/close/match` `{ text }` → `{ matched: [{ line, rusheeId, name, email, via }], unmatched: [{ line, reason }] }`, names matched with `points/match.js`). Needs saved outcomes. Following the chapter convention, the login `email` is the personal email and the registration's GT address goes in `directory.gtEmail`. Emails are trimmed and lowercased; a request with a malformed email, a `gatech.edu` address (or a subdomain, or a domain in the backend's `RUSH_EMAIL_DOMAINS`) or the same email twice is refused whole with a message naming the rushee. Bids with no email come back in `skipped` as `noEmail`; an existing user whose `email` or `directory.gtEmail` is the GT address, or whose `email` is the personal email, is `existingAccount` and left alone. Runs in batches: each run converts only the new ones, and `convertedAt` and `conversion{pledgeClass, created, existing}` on the season are recomputed so they accumulate.
3. Delete all rush data (`POST /seasons/:id/close/purge` with `confirm` = the exact season name). Refused until step 2 ran, unless `skipConvert: true` (test seasons). Closes the season first (status `closed`, intake season closed), then deletes in batches of 500 with a short pause:
   - resume_db: every model in `backend/src/rush/models` except `RushSeason`, by `seasonId` (votes by the season's ballot ids, before ballots). The list is read from the folder, a model without `seasonId` or a special rule throws, and `test/rush/close.test.js` fails if any rush model or rush-public collection is not covered.
   - intake: the season's `registrations` and `pisslots`, the `season` doc if it is this season's, and its `rushphotos` files and chunks. When no other season is live or published, also every unreferenced photo, `emailcodes` and `ratecounters`.
   - The season document becomes a closed stub: name, term, year, status `closed`, closedAt, convertedAt, conversion counts, purgedAt and `purged` counts. Staff, bid committee, rooms, criteria, nights and settings are gone. A stub can't be edited, published or copied, so copy the settings into next season before closing. A test season closed with `skipConvert` (never converted) is removed completely instead, so it disappears from lists and frees its term.
   - Running it again is harmless and finishes anything a failed run left.

Final exports and an automatic purge job are not built.

"Copy last season" starts the next season's settings.

## 8. Repo layout and deployment

```
rush-web/              own Next 15 app + package.json; Vercel project "rush-web", root dir rush-web/
  src/app/ page.js, register/, login/, me/, me/pis/, privacy/
  src/lib/api.js       knows only NEXT_PUBLIC_RUSH_API_URL
rush-public/           own Express service + package.json + Dockerfile + .gcloudignore
  src/ server.js, routes/, controllers/, models/ (intake schemas), utils/ (mailer, codes, jwt, photos)
  test/
backend/src/rush/      brother-side module, mounted at /api/rush
  permissions.js, routes.js, controllers/, models/ (resume_db), intake/ (read models via useDb)
src/app/rush/          brother pages: index, [id], comments, checkin/[token], pis, pis/[id],
                       sorting, bidcom, vote, admin (tabs), admin/vote
```

**Recommendation: a separate Next app in its own Vercel project, not host-based routing.** Host routing would put brother pages, the brother API URL and env into the same build, and one middleware mistake would expose them on the public domain. Separate projects get separate env, domains and rollback; an "ignored build step" builds each only when its folder changes.

Keeping rush-public apart:
- It deploys with `gcloud run deploy rush-public --source rush-public`, so `backend/` is not in the image.
- ESLint `no-restricted-imports` and a CI grep ban `../backend` and `../src` in both new folders.
- It gets small copies of the mailer and photo helpers, not shared code.
- `backend/src/rush/intake/` duplicates the intake schemas, with a contract test comparing fields.

Settings:
- **rush-public:** max 3 instances, concurrency 80, 30 s timeout. SA `rush-public` reads only its own secrets, and it uses its own Gmail app password so each can be revoked separately.
- **brothers-api:** max 4 instances during rush week.
- **rush-web:** CSP `connect-src` is the rush-public origin only, and `camera=(self)` only on `/register` and `/me`.

## 9. Phasing (target spring 2027)

Sizes are developer-days for one person.

| Phase | Dates | Scope | Size |
|---|---|---|---|
| 0. Containment + infra | Dec 7–13 | Old app: make the repo private and rotate the leaked Atlas/Redis/AWS credentials (checked 2026-12-06: the leaked Atlas hosts are other clusters, not ours). Create the Atlas users and run the cross-db denial test; set up the `rush-public` SA and secrets, the `rush-web` Vercel project and DNS (deploy time) | 2 |
| 1. Season + rushee app | Dec 7–23 | `rushSeasons` settings UI (nights, slots, questions, form options), publish; rush-public (auth, registration, photo, PIS availability, `/me`, QR, delete); rush-web pages | 9–11 |
| **Checkpoint** | **Dec 23** | If Phase 1 isn't done and tested, run spring on the hardened old app and target fall 2027 | — |
| 2. Brother core | Jan 4–24 | Permissions (interim), roster + rushee page, check-in kiosk + search, comments/ratings + visibility, exports | 6–8 |
| 3. PIS + bid committee | Jan 18–31 | Availability (rushees and brothers), schedule builder, admin board, publish, interview page with reveal, shared sheet with leases; bid committee review (flags, shared summary, room votes) | 7–9 |
| Dry run + load test | Jan 25–28 | See below | 2 |
| 4. Sorting, bid committee, voting | Jan 25–Feb 6 | Sorting board + tags/notes, anonymous dashboard, ballots + eligibility + polling | 6–8 |
| 5. Close-out | Feb 8–Mar | Bid → pledge conversion, close/purge wizard, midterm ballots on pledges, archive/copy season | 4–5 |

**MVP, needed by Feb 1:** Phases 0–2. Registration must open by about Jan 18, so the rushee app is the hard deadline. PIS is needed by Feb 5. Sorting and voting are needed by about Feb 3 (cuts after the nights) and Feb 7–8 (bid votes).

**Fallbacks:** sorting can go to a CSV export in a shared sheet. Voting can use the old voting service (rushees loaded through its `import_rushees` script with synthetic ids), only after Phase 0 hardening, or a show of hands. PIS assignment can be done by hand from a sheet. The rushee-facing surface must never fall back to the old app.

**Dry run, Jan 25–28:**
- **Rehearsal:** 10–15 brothers and 20 test rushees on real phones, including code delivery to GT addresses.
- **Load test:** k6 from a VM or Cloud Run job on the owner's GCP credits, against a staging copy on a separate Atlas project, so production's 100 ops/s aren't used. Load: 300 registrations in 15 min, 60 concurrent commenters, 80 voters polling for 30 min, 2 brothers typing in one PIS sheet with a flaky connection. Agent-driven browser runs of every rushee flow at phone sizes (iOS Safari and Android Chrome widths), including camera denial, slow 3G and availability closing. If M0 is the bottleneck, consider a paid Atlas tier for rush week only.
- **Pass criteria:** p95 under 500 ms, Atlas under 60 ops/s, no 5xx, mail within the cap.
- **Security pass:** IDOR attempts on rush-public, rush routes as a pledge and as a non-staff brother, and the cross-db denial test again.

## 10. Security checklist

| Old problem | Prevented by |
|---|---|
| `GET /rushee/:id` was public and returned all comments, ratings, notes, phone and access code | rush-public has no id routes and no access to resume_db; brothers-api requires a brother JWT and `rush.view`; contact fields need `rush.pii` |
| Public rushee list | No list route in rush-public; the brother list is authenticated |
| A browser-shipped API key was the only gate | No shared keys; per-user JWTs with separate secrets and audiences |
| Comments, votes and availability took identity from the body | `req.user.id` only; strict zod rejects extra fields |
| Unauthenticated voting websocket | No websockets; authenticated POST, eligibility check, unique index |
| Sorting socket trusted client `is_admin` | Permission check on every mutation |
| Any Firebase account counted as a brother; browser allowlist | Existing verified accounts, role ≥ brother, pledges blocked, deactivated tokens fail |
| Admin granted by Python scripts | Staff lists / permissions panel with `rushAudit` |
| Blind mode and comment visibility were client-side | One server projection function plus tests that check fields are absent |
| Brothers referenced by name strings | ObjectId references |
| Votes kept only in Redis | Mongo with a unique index; results frozen at close |
| PIS autosave overwrote the whole array | Per-field `$set` on single-writer documents |
| PIS question bank on a public route | Bank for PIS managers only; drawn set for assigned interviewers after reveal |
| Hardcoded semester values; reset by script | Season settings, copy-season, close wizard |
| Many services; hotfixes during rush week | Two Node services, no Redis, a dry run and a frozen deploy during rush week |
| Rushee surface in the same app as brother processes (how it was hacked) | Separate Vercel project, Cloud Run service, SA, secrets and DB user |
| Secrets and rushee spreadsheets in git history | Secret Manager only; secret scan in CI; exports never written to the repo |
| GTID as key and access code in the URL | No GTID; random ids; emailed-code sessions; CORS allowlist instead of `Any` |

## 11. Open questions

1. ~~Checkpoint~~ Decided: Dec 23.
2. Who holds rush powers this season (rush admins, bid committee, door, PIS managers)? Which directorship names should map to `rush.manage` once the permissions panel exists?
3. Should comments default to "own only", "after own" or "all"? Is the rubric unchanged (Why AKPsi, 1:1 Interactions, Group Interactions, Professionalism; 1–5 plus not-seen)? Who sees PIS notes?
4. Voting: is a secret ballot OK (no one can see individual choices)? Can brothers change a vote while the ballot is open? What is the pass threshold, and which statuses can vote?
5. Which fields does the bid committee's blind mode hide?
6. Rushee fields: housing kept (decided). Is phone required? Must the email be a GT address? Gmail codes to GT addresses have been filtered before.
7. Does any GT or national process need a GTID (for example a new-member roster)? If so, collect it only from accepted pledges, stored as a hash as today.
8. ~~Retention~~ Decided 2026-12-08: everything is deleted at season close, once the pledge class exists. No stats are kept beyond the closed season's counts.
9. ~~Closed-night invites in the app~~ Decided 2026-12-08: two published invites (PIS and closed night), shown only to invitees.
10. PIS: in person or Zoom? Should rushees see interviewer names? What is the reschedule cutoff?
11. Is the chapter Gmail a consumer account or Workspace (daily send limit)? Can we create a second app password?
12. Will the old app go offline after this season, and has its leaked credential been rotated? (It is not our cluster; checked 2026-12-06.)
