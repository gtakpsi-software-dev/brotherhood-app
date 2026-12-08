# Pledge program plan

Draft plan for the next round of pledge education features. It builds on the 1:1 feedback system in `PLEDGE_FEEDBACK_PLAN.md`, which is live. Nothing here is built yet.

## Goals

- One place for pledges to see every requirement, hand in work and read their feedback.
- One place for pledge eds to assign work, review it, run feedback forms and track points, replacing the Excel sheets and Google Forms.
- Less manual work: the app computes due, missing and late, merges feedback per pledge, flags problems and writes summaries.
- Points get a ledger with reasons, a bulk "list of names" entry, and room for attendance to feed it later.

## Non-goals

- A chapter calendar. Due dates show as lists on the pledge home. An `.ics` feed can come later.
- Rebuilding the 1:1 form or its week logic. 1:1s keep `OneOnOne`, and the new views read from it.
- Brother points, dues tiers and chapter rules. The ledger is built so they can use it later (phase 4).
- Emails to alumni. Reminders to pledges stay in-app unless the pledge educator asks otherwise (open question).
- Storing ritual text. Ritual feedback stays general, and the app never holds ritual content.
- New paid services. Everything runs on Vercel, Cloud Run, Atlas free tier and GridFS.

## What we reuse

| Existing piece | Used for |
|---|---|
| `FeedbackTerm` (one active semester) | Owner of requirements, forms, point categories and ledger entries |
| `FeedbackWeek` (deadlines) | Due dates for weekly recurring requirements |
| `FeedbackSummary` + `feedbackSummary.js` | AI summaries for every feedback type, with the same leak checks |
| `MIN_SAMPLE` (3 distinct brothers) | The anonymity floor for peer feedback |
| `feedbackArchive.js` + 365-day TTL archives | Crossover and retention for the new collections |
| `features.js` switches | One switch per feature, rolled out to admins first |
| `photoStore.js` / `gridfs.js` + `photoUrl.js` signing | A new `pledgework` bucket with short-lived signed URLs |
| `imageUpload.js` / `upload.js` validation, `resumeIngest.isPdf` | Upload checks by MIME type, extension and magic bytes |
| `/jobs/*` behind `JOB_SECRET` + Cloud Scheduler | The weekly analysis run, since Cloud Run has no always-on cron |
| `canPledgeEd` | Every pledge ed permission below until the permissions panel lands |

## Permissions

New routes check a named permission through one helper, `requirePermission(key)`. For now it maps onto the current flags. When the owner panel ships, the helper reads grants and routes don't change.

| Permission | Today maps to | Notes |
|---|---|---|
| `pledgeProgram.manage` | `canPledgeEd` | Requirements, forms, point categories, excusing work |
| `pledgeProgram.review` | `canPledgeEd` | Review submissions |
| `pledgeProgram.dashboards` | `canPledgeEd` | Dashboard, per-pledge view, export, summaries |
| `points.add` | `canPledgeEd` | Later grantable per category, so the VP who has the sign-in list can enter points directly |
| `feedback.give` | role brother or above | Answer open feedback forms |
| per-form `graders` | listed users | Lets a brother who isn't a pledge ed grade cold calls |

Guardrail: no `pledgeProgram.*` or `points.add` grant can ever reach a pledge, enforced on the server.

## Features

### 1. Requirements

**Who:** pledge eds create them, pledges see and complete them.
**Switch:** `pledgeRequirements`

`Requirement` (new)

| Field | Notes |
|---|---|
| `term` | ref `FeedbackTerm` |
| `title`, `details` | plain text, links allowed |
| `category` | `task`, `presentation`, `paddle`, `interview`, `other` (label only) |
| `completion` | `self` (pledge checks it off), `pledgeEd` (pledge ed checks off), `review` (hand-in, approve/return) |
| `submission` | `{ link: Boolean, text: Boolean, file: Boolean }`, used when `completion = review` |
| `audience` | `{ all: Boolean, pledges: [User] }`. `all` means every active pledge, worked out when read, so late joiners get it |
| `dueAt` | one-off due date |
| `recurring` | `{ weeks: [FeedbackWeek] \| 'all', count: Number, allowNA: Boolean }`. Each week is due at that week's deadline. Paddle tasks are `count: 2, allowNA: true` |
| `visibleFrom` | hide until a date |
| `points` | optional. Approval or check-off writes a ledger entry |
| `archived`, `createdBy` | |

Bulk assignment: one requirement aimed at the whole class or at picked pledges, with select all. There is no per-pledge copy of the requirement. Status lives on `Submission`.

### 2. Submissions (handing in work)

**Who:** pledges hand in work, pledge eds review it.
**Switches:** `pledgeRequirements`, plus `pledgeUploads` for files alone, so uploads can be cut if storage fills.

`Submission` (new). There is at most one per requirement, pledge and week. Unique index on `{ requirement, pledge, week }`, with `week` null for one-offs.

| Field | Notes |
|---|---|
| `term`, `requirement`, `pledge`, `week` | |
| `status` | `submitted`, `returned`, `approved`, `done`, `excused`, `na`. A requirement with no doc is not started |
| `link`, `text` | URL (https only) and up to 4,000 characters |
| `files` | up to 3 × `{ fileId, filename, contentType, size }` |
| `count` | for recurring items with a count, such as paddle tasks done 0, 1 or 2 |
| `dueAt` | copied at submit time |
| `late` | `submittedAt > dueAt`, stored and never recomputed |
| `review` | `{ by, at, comment }` |
| `history` | capped at 20 × `{ status, at, by, comment }`, so a pledge sees each return reason |

Rules:
- A pledge can edit while `submitted` or `returned`. Approval locks it.
- Late submissions are accepted and flagged. Pledge eds can turn on `closesAt` for a requirement to refuse late work (open question).
- Excuse and N/A come from pledge eds, in bulk.
- Files: PDF, PNG and JPEG only, checked by magic bytes, 5 MB each. Slides go in as a PDF export or a Google Slides link. Files are served with `Content-Disposition: attachment` and `nosniff` through signed URLs that last 15 minutes, minted only for the pledge who owns the file or a reviewer.
- Storage budget: a term cap (default 150 MB) with a meter on the pledge ed page. Uploads stop at the cap, and links keep working.

### 3. Feedback forms (replacing Google Forms)

**Who:** pledge eds build them, brothers or graders fill them out, pledges read the released results.
**Switch:** `pledgeFeedbackForms`

`FeedbackForm` (new)

| Field | Notes |
|---|---|
| `term`, `title`, `kind` | `presentation`, `cold_call`, `ritual`, `midterm`, `milestone`, `program` |
| `questions` | `[{ key, label, type: rating\|text\|yesno\|choice, required, options, help, scaleLabels }]`. Questions can't change once responses exist, except labels and new optional questions |
| `respondents` | `brothers`, `graders` (with a `graders: [User]` list) or `pledges` |
| `subject` | `pledge` (one response per pledge) or `program` (pledges rate the program) |
| `pledges` | empty means all active pledges |
| `mode` | `anonymous` or `graded` (see the table below) |
| `opensAt`, `closesAt`, `released` | pledges see nothing until the form is released |
| `aiSummary` | on by default, forced off for `ritual` |
| `template` | true for library forms that have no term |

`FeedbackResponse` (new): `form`, `term`, `pledge` (null when the subject is the program), `author`, `answers: [{ key, rating, text, yes, choice }]`. Unique index on `{ form, pledge, author }`. The author can edit until `closesAt`.

Seeded templates: Presentation, Cold call, Ritual, Midterm, Personal brand, Court of honor. Pledge eds copy a template into the term and edit it.

**Anonymity per type**

| Kind | Mode | Pledge sees | Pledge eds see |
|---|---|---|---|
| Presentation, milestone | anonymous | Averages and AI summary, only after 3 distinct brothers (`MIN_SAMPLE`) | Averages, summary, and text answers shuffled with no author |
| Ritual | anonymous | Summary only, written by a pledge ed (no AI), after `MIN_SAMPLE` | Averages and text answers with no author |
| Cold call, midterm | graded | Score and comment once released, credited to "Pledge ed team" | Everything, with grader names |
| Program (pledges answer) | anonymous | Nothing | Averages and text with no author, only after 3 pledges answer |

Cold calls and midterms are evaluations with one grader, so the `MIN_SAMPLE` floor would block them. That's why they're graded. Pledge eds seeing unattributed text goes further than the 1:1 rule (no one sees individual 1:1 notes), and the pledge educator should confirm it.

### 4. Points ledger

**Who:** pledge eds (and later any user with `points.add`) add points, pledges see their own.
**Switch:** `pledgePoints`

- `FeedbackTerm.pointCategories` (changed): `[{ key, label, defaultPoints, active }]`, editable each semester and copied from the last term.
- `PointEntry` (new):

| Field | Notes |
|---|---|
| `term`, `member` | `member`, not `pledge`, so brother points can use the ledger later |
| `points` | integer, can be negative |
| `category`, `reason` | the reason is required and shown to the pledge |
| `source` | `{ kind: manual\|bulk\|requirement\|attendance, ref, externalId }`. Partial unique index on `{ source.kind, source.externalId, member }`, so re-imports don't double count |
| `batch` | ref `PointBatch` (`reason`, `category`, `points`, `count`, `by`) for bulk adds |
| `voided` | `{ at, by, reason }`. Entries are never deleted |

- **Bulk "list of names":** paste names or emails, the app matches them against active pledges with the `personName` helpers, shows a preview with any unmatched names, and confirming writes one batch. A whole batch can be voided.
- **Attendance, now:** upload a CSV of the attendance sheet (with the existing `csv-parse` dependency), map the event to a category and points, preview, then commit. `externalId` is `eventKey:userId`.
- **Attendance, later:** `attendancePoints.js` exposes `importAttendance({ eventKey, date, attendees, category, points })`. The brother-built attendance app feeds that same function, either pulled by the weekly job or pushed to a signed `/jobs/attendance` webhook, behind an `attendanceSync` switch. The points side doesn't change.

### 5. Pledge ed dashboard and per-pledge view

**Who:** pledge eds.
**Switch:** the same as the parts it shows.

- `/pledge-ed` gains tabs: **Requirements**, **Review** (a queue of `submitted` work, oldest first, with approve or return with a comment), **Forms**, **Points**.
- The Overview grid gets columns for 1:1 status this week (as today), missing and late work, points, and new flags.
- `/pledge-ed/pledges/[id]` merges the 1:1 progress (existing), a requirement checklist with submissions, form results, the points ledger, flags, and the latest AI notes.
- **Flags** are worked out on every read from the same functions the pledge views use. That avoids the old app's bug, where analytics counted a paddle field that didn't exist. Flags: 2 or more missing items, a late streak, behind on 1:1s two weeks running, a 1:1 section average down 0.5 or more, a returned item not resubmitted after 3 days, points below the class median by a set margin.
- `GET /program/export.csv` downloads one row per pledge (with `exportLimiter`) for anyone who still wants Excel.

### 6. Automatic analysis

**Switch:** `aiSummaries` (existing)

- Generalize `summarize(notes, { names, context })` so the prompt names the feedback type ("presentation feedback", "cold call comments"). It keeps the same boundary tags, name and copy checks, and shuffling.
- `FeedbackSummary` (changed): add `kind` (`week`, `form`) and `form`, and make `week` optional. Indexes: unique `{ week, pledge }` where `week` exists, and unique `{ form, pledge }` where `form` exists. The archive code already moves summaries by pledge.
- Form summaries run when the form closes. They need `MIN_SAMPLE` authors for anonymous forms and are never written for ritual forms. A pledge ed reads each one before releasing it to pledges.
- **Scheduling:** Cloud Run has no always-on cron, so add `POST /jobs/pledge-weekly` (with `JOB_SECRET`) and a second Cloud Scheduler job on Friday mornings, after the Thursday noon deadline. It writes last week's 1:1 summaries (manual today), summaries for forms that closed, and a pending-attendance pull once that exists. That's 2 of the 3 free Scheduler jobs. The existing "run now" buttons stay for on-demand runs.
- **Cost guard:** one call per pledge per source, a cap per run, no calls on page load.

### 7. Pledge home

**Switches:** each card follows its feature's switch.

`PledgeHome` gets four cards:
- **Due this week:** requirements due before the next deadline, plus the 1:1 bars that exist today.
- **Missing and returned:** overdue items and returned work with the pledge ed's comment.
- **Points:** the total, totals by category, and the last 5 entries with reasons.
- **Feedback:** released form results, the latest 1:1 summary and graded scores.

There's also a Resources card with links the pledge ed manages (`Setting` key `pledgeResources`, so no new model). One endpoint, `GET /program/me`, returns all of it.

## API summary

All of these sit under `/program`, use `authenticate` and the `editLimiter` for writes, and check the switches in this plan.

| Route | Check |
|---|---|
| `GET /me` | pledge |
| `GET/POST /requirements`, `PUT /requirements/:id`, `POST /requirements/:id/archive` | GET: pledge (own) or `manage`. Writes: `manage` |
| `POST /requirements/:id/mark` `{ pledgeIds, weekId, status: done\|excused\|na }` | `manage` |
| `POST /submissions` (multipart), `PUT /submissions/:id` | pledge who owns it. `pledgeUploadLimiter` (20 per hour) |
| `GET /submissions?status=`, `POST /submissions/:id/review` | `review` |
| `GET /files/:id?exp&sig` | signature only, minted per viewer |
| `GET/POST/PUT /forms`, `POST /forms/:id/{open,close,release}` | `manage` (GET also lists open forms for respondents) |
| `GET /forms/:id/pledges/:pledgeId`, `PUT /forms/:id/responses/:pledgeId` | `feedback.give`, a listed grader, or a pledge for program forms |
| `GET /forms/:id/results` | `dashboards` |
| `GET /points`, `POST /points`, `POST /points/match`, `POST /points/attendance`, `POST /points/:id/void`, `POST /points/batches/:id/void` | GET: pledge (own) or `dashboards`. Writes: `points.add` |
| `PUT /terms/:id/point-categories` | `manage` |
| `GET /dashboard`, `GET /pledges/:id`, `GET /export.csv` | `dashboards` |
| `POST /summaries/run` | `dashboards` + `aiSummaries` |
| `POST /jobs/pledge-weekly` | `JOB_SECRET` |

## Gaps

| Need | Today | Old standalone app | This plan |
|---|---|---|---|
| Assigned tasks, bulk | None | Per-pledge todo copies | One requirement aimed at a class or at picked pledges |
| Weekly recurring items | 1:1 quotas only | Weekly counts per class | Recurring requirements on `FeedbackWeek` |
| Paddle tasks | None | 2 a week with N/A (analytics bug) | Recurring with `count: 2`, `allowNA` |
| Hand in work | None | None | Submissions with files, links or text, review, late flag |
| Presentation, cold call, ritual and midterm feedback | Google Forms | Fixed milestones, named, one 1-5 rating | Configurable forms with anonymous or graded modes |
| 1:1 tracking | Brother-logged, rubric, weeks | Pledge self-logged | Keep ours. A pledge-side planner comes later |
| Consolidated pledge view | 1:1s only | Separate pages | One merged page per pledge, plus flags |
| AI analysis | Weekly 1:1, run by hand | None | All feedback types, scheduled job |
| Points | Spreadsheet | None | Ledger, bulk names, attendance CSV, attendance hook |
| Pledge home | 1:1 progress | Progress, overdue, thank-yous | Due, missing, points, feedback, resources |
| Rush bid to pledge | Manual account | N/A | A hook, below |

## Rush hook

The rush rebuild accepts a bid by calling `createPledgeAccount({ firstName, lastName, email, pledgeClass })`. It makes an unclaimed `role: 'pledge'` user, and the person claims it through the existing email-code sign-up. Requirements with `audience.all` apply on the pledge's first read, so nothing else needs to run. The rush planner owns the caller. This plan only owns the function.

## Retention and privacy

- **Crossover or de-pledge:** extend `archiveFeedbackFor`. `FeedbackResponse`, `Submission` metadata and `PointEntry` go to 365-day TTL archives. GridFS files are deleted 14 days after crossover, and pledges get a banner telling them to download their files. The nightly cleanup job (`/jobs/cleanup`) removes orphaned files.
- **Who sees files:** the pledge who handed them in and anyone with `review`. Brothers never do.
- **Who sees points:** each pledge sees only their own ledger. Pledge eds see everyone's.
- **Brother authorship:** never shown to pledges. Pledge eds see grader names only on graded forms.
- **AI:** no author names are sent, the leak checks stay, ritual forms are never sent, and pledges only see summaries a pledge ed has released.

## Phasing (spring 2027 class, pledges arrive about February 2027)

| Phase | Ships | Size | Target |
|---|---|---|---|
| A | Requirements (one-off and weekly), submissions with link, text and PDF/image, review queue, pledge home "due/missing", point categories, manual and bulk-names points, `requirePermission` helper | L (about 2 weeks, 3 to 4 PRs) | Late January, before pledges arrive |
| B | Feedback forms and templates, graded and anonymous modes, merged per-pledge page, Overview columns and flags | M (about 1 week, 2 PRs) | Week 2 to 3, before the first presentations |
| C | Generalized summaries, `/jobs/pledge-weekly` and the Scheduler job, attendance CSV import, CSV export, retention on crossover | M (about 1 week) | Before midterm |
| D | Attendance app sync, permissions panel mapping, rush hook caller, program feedback from pledges, `.ics` feed, pledge-side 1:1 planner, inbound thank-you email (1:1 plan, phase 2) | Each S to M | Fall 2027 or as needed |

## Risks

- **Storage:** Atlas is 512 MB, shared with resumes, photos and embeddings. Check `dbStats` before Phase A, and keep the term cap and prefer links.
- **Adoption:** if the current pledge educator keeps Google Forms running alongside, the work doubles. We need their requirement list and sign-off by early January.
- **Anonymity in a small class:** the `MIN_SAMPLE` floor and shuffled text help, but a pledge ed can still guess authors from writing style. Say so in the form help text.
- **Ritual:** confidential by nature. General ratings only, no AI, and the open question below.
- **Points disputes:** handled by required reasons, void instead of delete, and batch audit.

## Open questions for the current pledge educator

1. What is "ritual feedback": brothers assessing pledges, or pledges reflecting on ritual? What can be written down at all?
2. What are this semester's requirements? Which recur weekly, which are handed in, and which only need a check-off?
3. Are PDFs, images and links enough, or do you need other file types?
4. Who fills out presentation and cold call feedback: every brother there, or assigned graders? Should pledges see who graded them?
5. Should pledge eds see individual text answers with no author names, or only averages and summaries, like 1:1s?
6. What are the point categories and values for spring 2027? Are there penalties? Should the officers who keep sign-in lists enter points themselves? Do pledges see the full ledger or only totals?
7. What's the late policy: is there a grace period, a points reduction, or a hard close?
8. Where does attendance come from this spring: the sheet or the brother-built attendance app?
9. How long should submissions and feedback be kept after crossover?
10. Who besides the pledge ed team needs access, such as assistants or the ritual chair?
11. Should pledges get reminder emails through the chapter Gmail, or are in-app reminders enough?
12. Still open from the 1:1 plan: do skips cover one 1:1 or a whole week, and do pledges request them?

## Update 2026-12-07: what the chapter's points tracker actually is

From the Spring 2026 points tracker (read-only; no names copied here):
- It is **chapter-wide**, not pledge-only: one row per member with status (Active, Experienced, GSP, TI, BR, LOA, AB), total points, points needed (by status, e.g. 3000 Active, 2500 Experienced, 600 for some statuses, 0 on LOA), the difference, fines, and Blue/Gold tier.
- Columns are events: pre-rush events, brother ambassadors, rush nights 1–2 and closed night, chapters 1–12, midterm interview, pledge 1:1s, PIS, directorship, DEI, philanthropy, bid comm, JRB, keynotes, house cup leader, workshops, resume committee, Elevate, AKPsi Word.
- A "Point Opportunities" sheet lists each item with a type (Attendance, Leadership, Professional, Philanthropy, Pledge Interview) and value (e.g. chapter 100, rush night 100, PIS 50, bid comm 600, pledge 1:1 50, fundraising 50/hour, AKPsi Word 10 up to 100).
- Per-category "data import" sheets log ID, event, date, points; directorships use title × multiplier × base points. A House Cup sheet tracks house event winners.

So the points ledger in this plan should be a chapter-wide feature (members and pledges), with configurable categories, values, caps and per-status requirements, and attendance entries generated from events. Rush nights and PIS can feed it directly from the rush module.

**Decision (owner, 2026-12-07): barebones points.** The app calculates points automatically from what it already knows (rush nights and PIS from the rush module, chapter and event attendance once attendance lives here, pledge 1:1s), using the point values in settings. Everything else is a manual adjustment row (member, points, reason, who, when), added one at a time or pasted as a list of names. Totals are computed totals plus adjustments, editable by the points chair, and exportable to CSV/Sheets so the spreadsheet can stay the place for odd cases. No attempt to automate every rule.

## Update 2026-12-07: what the chapter's pledge files show (Drive, read-only, no names copied)

- **Paddle tasks** are weekly assignments with a slide or PDF brief, objectives, instructions and a reflection. Pledges are often split into **pledge partner pairs**.
- **Liaison activity paddle task:** each directorship (VPF investments, EVP software, VPK social media, VPR brotherhood, VPO athletics & health) runs a meeting and gives a small group of pledges an assignment. Each assignment has its own submission format: a spreadsheet, doc, slide deck, video, or plan with links. They share one due date.
- **Brother application paddle task:** each pledge is matched with a brother by industry for a mock interview, technical or behavioral. A sheet tracks each step: pledge application link, scheduling email sent, interview scheduled, feedback form completed, and per-brother counts. The officer running it emails instructions and deadlines.
- **Pledge drive folder:** chapter slide decks, dress code, fraternal exam and anthem/creed, contact cards, photos.
- **Points tracker:** chapter-wide (see above). Workshops such as cold call and delivery, plus chapter, rush nights and PIS, are event columns, so workshop attendance is just another event.
- **Not visible from the owner's Drive:** the attendance sheets. They are probably owned by the chapter account.

**Implication: four building blocks cover almost all of it.**
1. **Events and attendance**, chapter-wide. Any directorship can create an event: name, category, date and points. Check-in happens by scanning a QR on the room's screen while logged in, or the host marks people present. Each check-in feeds points automatically.
2. **Assignments and submissions** (paddle tasks). Each has an owner directorship, an audience (whole class, picked pledges, groups or pairs), a brief, a due date and a submission type (link, file or text). The owner reviews each submission and approves it or returns it with a comment.
3. **Pairings with feedback forms**, for mock interviews, presentations and cold calls. Pledges are matched to brothers (by industry if known). The app tracks each step and collects the brother's feedback through a form, reusing the 1:1 feedback machinery.
4. **Points ledger:** automatic points from 1–3, plus manual adjustments, plus export.
