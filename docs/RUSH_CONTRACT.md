# Rush contract: intake database and rush-public API

Shared by three codebases: `rush-public/` (rushee API), `rush-web/` (rushee site) and `backend/src/rush/` (brother side). Field names here are exact. See RUSH_PLAN.md for the why.

## Intake database

Database name from `RUSH_DB_NAME`, default `rush_public`. rush-public reads and writes all of it. brothers-api reaches it with `mongoose.connection.useDb(RUSH_DB_NAME, { useCache: true })`, writes `season` and `pisslots`, reads `registrations` and photos, writes only `registrations.pisAssigned`, `registrations.pisReopenedAt` and `registrations.invites`, and deletes everything at season close (see Season close below).

### `season` (single document, `_id: 'current'`; absent = no rush open)

```
{
  _id: 'current',
  seasonId: String,              // resume_db rushseasons _id as hex
  name: String,                  // "Spring 2027"
  status: 'open' | 'closed',     // closed = read-only for rushees
  timezone: 'America/New_York',
  registrationOpensAt: Date,
  registrationClosesAt: Date,
  nights: [{ id: String, kind: 'open' | 'event', name: String, startsAt: Date, endsAt: Date, location: String, details: String }],
  form: {
    majors: [String],            // UI adds "Other" with free text
    classYears: [String],
    pronouns: [String],
    exposure: [String]
  },
  pis: {                         // GET /v1/season serves all of it except schedulePublishedAt
    intro: String,
    locationText: String,
    rescheduleCutoffHours: Number,   // slots starting sooner than this can't be added to availability
    flexWindowMinutes: Number,       // 30
    availabilityClosesAt: Date | null,  // after this rushees can't change availability; null = until the schedule is published
    schedulePublishedAt: Date | null    // set by brothers-api when a PIS manager publishes the schedule; locks availability for everyone not reopened
  },
  contactEmail: String,
  version: Number,               // bumped on every publish
  publishedAt: Date
}
```

Night kinds: `open` is a rush night, `event` is a pre-rush event (cookie decorating, tabling). Closed nights are invite only and are **never** written here; invited rushees get theirs in `registrations.invites.closedNight`. For a doc published before kinds existed, rush-public treats a night with no `kind` as `open` unless its name contains "closed", and drops it in that case.

### `pisslots`

```
{ _id: ObjectId, seasonId: String, startsAt: Date, endsAt: Date, capacity: Number, booked: Number, closed: Boolean, fallback: Boolean }
```
Indexes: `{ seasonId: 1, startsAt: 1 }` unique. `fallback` slots are hidden until the rushee taps "I can't make any of these times" (the old app's hidden Monday). Rushees no longer book slots: they mark every slot they can make, and the brother side builds the schedule. `capacity` is how many rushees the scheduler may place in the slot. `booked` is written only by brothers-api, as an informational count of interviews scheduled in the slot; rush-public never reads or writes it. brothers-api deletes a slot only when no interview is scheduled in it.

### `registrations`

```
{
  _id: ObjectId,
  seasonId: String,
  email: String,                 // lowercased, from the verified token only
  firstName: String,             // 1-60
  lastName: String,              // 1-60
  pronouns: String,              // from form.pronouns or ''
  phone: String,                 // 10 digits, stored digits only
  housing: String,               // 1-100
  major: String,                 // 1-80
  classYear: String,             // from form.classYears
  exposure: String,              // from form.exposure
  photo: { fileId: ObjectId, contentType: String, updatedAt: Date } | null,
  pis: { availability: [ObjectId], flexWindow: Boolean, updatedAt: Date } | null,   // written by rush-public
  pisAssigned: { startsAt: Date, endsAt: Date, locationText: String, publishedAt: Date } | null,   // written only by brothers-api
  pisReopenedAt: Date | null,    // written only by brothers-api: a PIS manager let this rushee change availability again
  invites: {                     // written only by brothers-api; absent until a published invite exists
    pis: { publishedAt: Date },                                         // absent = no PIS invite
    closedNight: { publishedAt: Date, name: String, startsAt: Date, endsAt: Date, location: String, details: String }   // absent = no closed night invite
  },
  checkinToken: String,          // 22-char base64url of 16 random bytes
  createdAt: Date,
  updatedAt: Date
}
```
Indexes: `{ seasonId: 1, email: 1 }` unique, `{ checkinToken: 1 }` unique, `{ updatedAt: 1 }`.

Invites: bid committee marks rushees on the brother side (with an optional reason that stays in resume_db), and a bid committee chair or admin publishes each stage separately. Publishing a stage sets `invites.<stage>` on newly invited registrations, rewrites `invites.closedNight` when the closed night's details changed, `$unset`s it for un-invited ones, and removes `invites` entirely once both are gone. Registrations whose invite didn't change are not written. `closedNight` is a snapshot of the season's closed night (the earliest night of kind `closed`) at publish time.

### Photos

GridFS bucket `rushphotos`. JPEG, PNG or WebP by magic bytes, at most 400 KB (the site downscales to about 600 px JPEG first). The server re-encodes every photo to an upright JPEG of at most 1000 px, which drops location and camera details; anything it can't decode or over 16 megapixels is refused. Replacing deletes the old file.

### Internal to rush-public

`emailcodes` `{ email, codeHash, expiresAt, attempts, lastSentAt }` (TTL on expiresAt) and `ratecounters` `{ key, count, expiresAt }` (TTL).

### Season close

brothers-api's `POST /api/rush/seasons/:id/close/purge` deletes, in batches: `registrations` and `pisslots` where `seasonId` is the closed season, `season` only when `seasonId` matches, and the `rushphotos` files and chunks those registrations reference. When no other season is live or holds `season`, it also deletes `emailcodes`, `ratecounters` and every `rushphotos` file no other season's registration references. Before deleting it sets `season.status` to `closed`, so rush-public goes read-only for the duration. A new collection in rush-public must be added to the purge in `backend/src/rush/close.js`; the backend test reads `rush-public/src/models` and fails otherwise.

Before the purge, `POST /api/rush/seasons/:id/close/convert` makes pledge accounts from bids. It reads `registrations` (name, email, phone, major) and treats the registration `email` as the GT address: the pledge's login is the personal email the admin enters, and the registration email is stored as `directory.gtEmail`. The backend refuses `gatech.edu` (and its subdomains) as a personal email, plus any domain in its own `RUSH_EMAIL_DOMAINS`, so set that on brothers-api to match rush-public if the rushee domain list ever grows.

## rush-public HTTP API

Base path `/v1`. JSON. Errors are `{ error: true, message }` with a human sentence safe to show rushees. Auth is `Authorization: Bearer <jwt>`: HS256, secret `RUSH_JWT_SECRET`, `aud: 'rush'`, `iss: 'rush-public'`, `sub: <email>`, 14-day expiry. Bodies are zod `.strict()`; unknown fields are 400.

| Method and path | Auth | Request | Response |
|---|---|---|---|
| `GET /health` | none | | `ok` |
| `GET /v1/season` | none | | `{ season: <season minus seasonId> or null, emailDomains: [String], now }`; `nights` holds only kinds `open` and `event`; `pis` is `{ intro, locationText, rescheduleCutoffHours, flexWindowMinutes, availabilityClosesAt }` (no `schedulePublishedAt`) |
| `POST /v1/auth/code` | none | `{ email }` | 400 if the address isn't on an allowed domain (production: `gatech.edu`); otherwise `202 { ok: true }` whether or not anything was sent |
| `POST /v1/auth/verify` | none | `{ email, code }` | `{ token, registered: Boolean }` |
| `GET /v1/me` | rushee | | `{ email, registration: <registration view> or null }` |
| `POST /v1/me` | rushee | profile fields | `201 { registration }`; 409 if one exists; 403 if the window is closed |
| `PATCH /v1/me` | rushee | any subset of profile fields | `{ registration }`; 403 after `registrationClosesAt` or when status is closed |
| `PUT /v1/me/photo` | rushee | multipart field `photo` | `{ registration }` |
| `GET /v1/me/photo` | rushee | | image bytes, `Cache-Control: private, no-store` |
| `GET /v1/pis/slots` | rushee, registered | | `{ slots: [{ id, startsAt, endsAt, available, fallback }] }` (no counts; `available` = not closed and starts after now + cutoff); 404 if not registered |
| `PUT /v1/me/pis/availability` | rushee, registered | `{ slotIds: [String], flexWindow }` | `{ registration }`; 400 if a slot is unknown, from another season, closed or inside the cutoff; 403 when availability is locked; 404 if not registered |
| `DELETE /v1/me` | rushee | | `{ ok: true }` (registration, photo and availability erased) |

Profile fields: `firstName, lastName, pronouns, phone, housing, major, classYear, exposure`.

Registration view (what `/me` returns): every registration field except `_id`, `seasonId`, `photo.fileId`, `pisReopenedAt`; plus `hasPhoto: Boolean` and `pisEditable: Boolean`. `pis.availability` is a list of slot id strings. `checkinToken` is included so the site can draw the QR.

Every registered rushee picks PIS availability, so `pis` is always the stored value. PIS interviews stay invite only: without a PIS invite `pisAssigned` is null whatever is stored, and the view never says whether a PIS invite exists. The `invites` key is present only when a closed night invite is published, so an uninvited rushee's view looks the same as an invitee's until a time is published:
```
invites: {
  closedNight: { publishedAt, name, startsAt, endsAt, location, details }   // only with a closed night invite
}
```

Availability rules:
- `slotIds` holds 0 to 100 ids and `flexWindow` is required; an empty list clears availability (`pis` becomes null). Every id must be a slot of the current season that is not closed and starts after now + `rescheduleCutoffHours`. `fallback` slots are allowed.
- `pisEditable` is true when the season is open, the rushee has no `pisAssigned`, and either a PIS manager reopened the rushee (`pisReopenedAt` set), or `season.pis.schedulePublishedAt` is null and `availabilityClosesAt` is null or still ahead. Otherwise `PUT /v1/me/pis/availability` is 403. The write is conditional on `pisAssigned` and `pisReopenedAt` being unchanged since the read; if a publish or reopen lands in between it is 409.
- Publishing the PIS schedule sets `season.pis.schedulePublishedAt` and writes `pisAssigned` only for PIS invitees with an interview. From then on availability is locked for everyone; non-invitees' picks are kept but never used. Reopening clears `pisAssigned` and sets `pisReopenedAt`, which unlocks that rushee until the next publish sets `pisAssigned` again.

Rules:
- Email codes: 6 digits from `crypto.randomInt`, stored as HMAC-SHA256 with `RUSH_CODE_KEY`, valid 10 minutes, 5 wrong tries burns the code, 60 s resend cooldown, 5 per hour per email, daily global cap `RUSH_MAIL_DAILY_CAP` (default 400). Optional `RUSH_EMAIL_DOMAINS` (comma list) restricts addresses; empty allows any.
- Mail: nodemailer Gmail with `GMAIL_USER` and `GMAIL_APP_PASSWORD`. Without them and with `NODE_ENV !== 'production'`, log the code to the console instead.
- Rate limits: per IP in memory (`express-rate-limit`), per email and global in `ratecounters`. See RUSH_PLAN.md §6 for numbers.
- `helmet`, CORS allowlist from `RUSH_WEB_ORIGINS`, `express.json({ limit: '20kb' })`, `trust proxy` 1, no stack traces in responses.
- No route takes a registration id or returns a slot's count. Everything is "me".

## QR check-in

`rush-web` draws a QR for `${NEXT_PUBLIC_CHECKIN_BASE}${checkinToken}`, where the base is `https://brothers.gtakpsi.org/rush/checkin/`. The token means nothing without a brother session. At a closed night, the brother side warns (`notInvited: true`) when the rushee has no published closed night invite, but still allows the check-in. Events (kind `event`) have no check-in.

## Default form lists (seeded into new seasons by the brother side)

- **classYears:** First, Second, Third, Fourth, Fifth+
- **pronouns:** he/him, she/her, they/them
- **exposure:** Friend or relative in GT AKPsi; Friend or relative NOT in GT AKPsi; Instagram Account; Instagram Ad; GT 1000/2000 Advertisement; Email Newsletter; Canvas Announcement; TikTok; LinkedIn; Reddit; Email; Flyer Found on Campus; Via Another Organization; AKPsi Website/Online Search; Virtual Information Session; Resume Blitz; Fall Org Fair; Interest Night; Scheller Org Fair; Tabling Event
- **majors:** Aerospace Engineering; Applied Languages and Intercultural Studies; Architecture; Biochemistry; Biology; Biomedical Engineering; Business Administration; Chemical and Biomolecular Engineering; Chemistry; Civil Engineering; Computational Media; Computer Engineering; Computer Science; Earth and Atmospheric Sciences; Economics; Economics and International Affairs; Electrical Engineering; Environmental Engineering; Global Economics and Modern Languages; History, Technology, and Society; Industrial Design; Industrial Engineering; International Affairs; International Affairs and Modern Languages; Literature, Media, and Communication; Materials Science and Engineering; Mathematics; Mechanical Engineering; Nuclear and Radiological Engineering; Neuroscience; Physics; Psychology; Public Policy
