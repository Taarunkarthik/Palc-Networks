# 2. Architecture and data

[Product requirements](01-prd.md) · Next: [AI agent instructions](03-ai-agent-instructions.md)

This page describes the current code. The older [design document](../docs/design.md) and [high-level design](../docs/hld.md) were written for commit `6c28fd9` and are [out of date in places](07-build-plan-and-tasks.md#milestone-5-ready-for-real-employees).

## Overview

```mermaid
flowchart LR
  B[Browser<br>HTML, CSS, JavaScript] -->|HTTPS| C[Apache<br>reverse proxy]
  C -->|HTTP on the same machine| N[Node.js + Express<br>one process]
  N --> D[(SQLite file)]
  D --> S[Daily snapshots]
  N -->|optional in development| M[SMTP mail server]
  N -->|optional| I[Company sign-in<br>OpenID Connect]
  N -->|optional, read only| E[(Employee directory<br>SQLite file)]
```

The server sends the web pages and answers `/api` requests from the same address. There is no separate frontend build.

## Technology and why

**[ASSUMPTION A4]** This stack stays. A move to Next.js and Supabase would mean rewriting working, tested code.

| Choice | Why it suits this portal |
| --- | --- |
| **Node.js 24** | One language on both sides. SQLite is built in. Node 24 is supported until [30 April 2028](https://github.com/nodejs/Release). |
| **Express 5** | Small and well known. The API is a short list of routes. |
| **SQLite** through `node:sqlite` | One file, with no database server to run. Backup and restore are simple. [Load tests](08-testing-security-deployment.md#load-test-results) passed with 1,000 trainees. |
| **Plain HTML, CSS and JavaScript** | No build step. The server delivers the files as they are. |
| **Apache** | PalC already uses it on its server. It handles HTTPS and passes requests to the portal. IT supplies and renews the certificate. |
| **systemd** | Restarts the portal after a failure and runs the backup timer. |

| Library | Used for |
| --- | --- |
| `exceljs` | Employee lists, question workbooks and exports |
| `pdfkit`, `qrcode` | Certificates, reports and QR codes |
| `nodemailer` | Email |
| `openid-client` | Company sign-in |
| `html-escaper` | Making text safe inside HTML |
| `lucide`, `@fontsource-variable/manrope` | Icons and font, served by the portal itself |
| PDF.js, in `frontend/vendor/` | Certificate preview in the browser |
| `playwright-core` (development only) | Browser tests |

## Server modules

All are in [`backend/src/`](../backend/src/).

| Module | Responsibility | Feature |
| --- | --- | --- |
| `server.js` | Start-up, security headers, sessions, routes, starting and grading tests | F3, F5, F6 |
| `trainees.js`, `employee-list.js`, `read-database.js` | Accounts, passwords and employee lists | F1 |
| `invitations.js`, `registration.js` | Emailed links and self-registration | F1, F2 |
| `two-step.js`, `reset-two-step.js`, `sso.js` | Authenticator codes and company sign-in | F3 |
| `passwords.js` | Refuses common and easily guessed new passwords. The rule itself is in `frontend/public/password-rules.js`, which the browser also uses. | F1, F2, F3 |
| `sign-in-limits.js` | Waits after wrong passwords, and browsers that signed in before | F3 |
| `course.js`, `topics.js`, `lessons.js` | Default course text | F4 |
| `narration.js` | Sends the recordings of the prepared lessons. The text to read is prepared in `frontend/public/narration.js`. | F4 |
| `curriculum.js`, `file-checks.js` | Course versions, editor, files and coverage check | F4, F10 |
| `personalize.js`, `role-settings.js` | Role wording, difficulty and question matching | F4, F5 |
| `enrollment.js`, `retakes.js`, `results.js` | Progress, course migration, retakes, locks and scores | F5, F7 |
| `services.js`, `mail.js`, `email-templates.js` | Request limits, codes, reminders, activity log and email | F3, F8, F14 |
| `operations.js`, `records.js` | Administrators, permissions, notifications, bulk work and Trash | F11, F14 |
| `summaries.js` | Fast lists and analytics | F11, F12 |
| `certificate.js`, `exports.js` | Certificates, PDF reports and Excel export | F9, F12 |
| `events.js` | Events and registrations | F13 |
| `errors.js` | Keeps database and code errors out of replies | F14 |
| `snapshots.js`, `backup.js`, `restore.js` | Backups | F15 |
| `seed-demo.js`, `test-portal.js` | Sample people, and a temporary portal for tests | Development |

## Data model

The database has 22 tables. Each module creates its own tables at start-up with `CREATE TABLE IF NOT EXISTS`. Times are milliseconds since 1970 unless stated.

SQLite foreign keys are not declared. Relationships use the employee ID, and **triggers** keep the main linked tables correct when a trainee is deleted or their ID changes.

```mermaid
erDiagram
  learners ||--o| trainee_login : "password"
  learners ||--o| contacts : "verified email"
  learners ||--o| invitations : "open invitation"
  learners ||--o{ registration_requests : "waiting for approval"
  learners ||--o{ notifications : "receives"
  learners ||--o{ event_signups : "registers"
  learners ||--o| learner_revision : "change number"
  learners ||--o{ sent : "reminders sent"
  learners ||--o{ trusted_browsers : "signed in from"
  events ||--o{ event_signups : "has"
  administrators ||--o| trainee_login : "password"
  administrators ||--o| two_step : "authenticator"
  administrators ||--o{ trusted_browsers : "signed in from"
  administrators ||--o{ learners : "manages"
  course_versions ||--o{ learners : "enrolled on"
  course_versions }o--o{ course_files : "uses"
  certificate_designs ||--o| verification : "QR token"
```

### People and sign-in

| Table | Fields | Notes |
| --- | --- | --- |
| `learners` | `id` TEXT PK, `data` TEXT | One JSON record per trainee. See [below](#the-learner-record). |
| `administrators` | `id` TEXT PK, `name` TEXT, `disabled` INTEGER, `access` TEXT | `access` is `full`, `editor`, `viewer` or `manager`. |
| `trainee_login` | `id` TEXT PK, `digest` TEXT | Password hashes for trainees **and** administrators. |
| `contacts` | `id` TEXT PK, `email` TEXT | Verified email addresses. |
| `invitations` | `id` TEXT PK, `email` TEXT, `digest` TEXT UNIQUE, `until` INTEGER, `sent` INTEGER, `failed` INTEGER | Only a hash of each link is stored. |
| `registration_requests` | `ticket` TEXT PK, `id` TEXT, `email` TEXT, `password` TEXT, `original` TEXT, `at` INTEGER, `phone` TEXT | `password` is a hash. Unique on `id` + `email`. |
| `two_step` | `id` TEXT PK, `secret` TEXT, `last` INTEGER, `recovery` TEXT | `last` stops a code being used twice. Recovery codes are hashed. |
| `sign_in_failures` | `key` TEXT PK, `failures` INTEGER, `at` INTEGER | Recent wrong passwords. `key` is a hash of the typed ID, or of the browser and ID. Rows are removed after a day. |
| `trusted_browsers` | `digest` + `id` TEXT PK, `until` INTEGER | Browsers that signed in to an account in the last 90 days. Only a hash of the cookie is stored. It signs nobody in. A new password removes them. |

### Course

| Table | Fields | Notes |
| --- | --- | --- |
| `course_versions` | `id` INTEGER PK, `data` TEXT | Row 0 is the draft. Rows 1 and up are published versions. |
| `course_files` | `id` TEXT PK, `data` BLOB | Uploaded lesson files. |
| `role_settings` | `id` TEXT PK, `settings` TEXT | JSON: name, earlier names, experience ranges, removed or not. |

A course version is a list of modules. A module has `id`, `title`, `icon` and `lessons`. The code calls a segment a **lesson**. Each lesson has:

- `id`, `name` and `topics` (the slides: `label`, `body`, `detail`)
- `roleNotes`, one note per role
- `files` (`id`, `name`, `ext`, `size`)
- `source`, the position of the built-in questions, or `bank`, a custom question list

A bank question has `id`, `question`, `options` (four), `correct` (0 to 3), `role`, `difficulty`, `topic`, `min` and `max` years.

### Certificates

| Table | Fields | Notes |
| --- | --- | --- |
| `certificate_designs` | `seq` INTEGER PK, `certificate` TEXT UNIQUE | Provides the next certificate number. |
| `verification` | `token` TEXT PK, `cert` TEXT UNIQUE | Links a QR code to a certificate. |

### Events

| Table | Fields | Notes |
| --- | --- | --- |
| `events` | `id` TEXT PK, `title`, `details`, `place` TEXT, `startsAt`, `capacity`, `at` INTEGER | Capacity 0 means no limit. |
| `event_signups` | `eventId` + `employeeId` TEXT PK, `at` INTEGER | One row for each registration. |

### Operations

| Table | Fields | Notes |
| --- | --- | --- |
| `notifications` | `seq` INTEGER PK, `owner` TEXT, `at` INTEGER, `body` TEXT, `seen` INTEGER | The bell inbox. |
| `sent` | `id` TEXT, `deadline` INTEGER, `stage` TEXT, PK on all three | Stops a reminder being sent twice. |
| `audit` | `seq` INTEGER PK, `at` INTEGER, `actor`, `event`, `target` TEXT | The activity log. |
| `recycle` | `token` TEXT PK, `kind`, `label` TEXT, `at` INTEGER, `item` TEXT | Trash for trainees, modules, segments and questions. |
| `learner_revision` | `seq` INTEGER PK, `id` TEXT UNIQUE | Changes when a record changes, so lists refresh only that person. |
| `portal_settings` | `key` TEXT PK, `value` TEXT | `approval_limit`, `approvals_used` and `training_days`. |

### The learner record

The JSON in `learners.data` holds everything about one person's training.

| Group | Fields |
| --- | --- |
| Profile | `id`, `name`, `role`, `years`, `manager`, `phone`, `addedAt`, `updatedAt`, `sample` |
| Position | `module`, `segment`, `round`, `version`, `credits`, `learningComplete` |
| Dates | `startedAt`, `deadline`, `completed`, `extensions` |
| Tests | `active` (open test), `history` (finished tests), `archived`, `lastRequest` |
| Access | `warningAt`, `blockedAt`, `restorations` |
| Certificate | `cert`, `revoked`, `previousCertificates`, `downloadedAt`, `feedback` |
| Learning tools | `study` (bookmarks and private notes) |
| Questions | `supplements`, `shortage`, `bankWarning` |
| Course moves | `migrations` |

A test has `attempt`, `module`, `segment`, `started`, `ends` (when the 20 minutes are over), `ended`, `result`, `exits`, `tiles`, `streak`, `best`, `correct` and `count`. The result is `passed`, `retry` or `interrupted`.

**Why JSON?** A test always reads and writes one person's whole record, so one row is simple and saves in one step. The cost is that searching across people needs [summaries](#performance-rules).

### Held in memory only

Sessions, test locks, one-time codes, most request limits, unfinished two-step and company sign-ins, and practice tests. **A restart signs everyone out.** Saved answers and progress are kept.

## Data flow: answering a question

1. The browser adds the answer to a queue in the tab, with a unique request ID.
2. It sends [`POST /api/answer`](06-api-and-integrations.md#trainee-endpoints).
3. The server checks the session, deadline, test lock and attempt ID.
4. It grades the question. Correct answers are never sent to the browser during a test.
5. It saves the learner record, then replies.
6. The browser removes the answer from the queue. If the connection failed, it sends the same request again. The server recognises the ID and does not count it twice.

## External services

None is needed for a local demo. Production needs a mail server and HTTPS.

| Service | Status | Limits and cost |
| --- | --- | --- |
| **Linux server** | **[ASSUMPTION A5]** One server managed by PalC's IT. | IT sets the size and cost. The load test used 2 processor cores. |
| **SMTP email** | Required in production. **Provider not chosen yet.** | Depends on the provider. See below. |
| **HTTPS certificate** | Required. IT supplies one for the portal's address. | Depends on where IT gets it. |
| **Company sign-in** (Entra ID, Google Workspace or Okta) | Optional. Built, but tested only with a stand-in provider. | Depends on PalC's existing plan. |
| **PalC employee directory** | Optional. IT supplies a SQLite file. | None. |

### Choosing the mail service

- **Google Workspace** allows [2,000 messages a day for each user, or 500 on a trial](https://knowledge.workspace.google.com/admin/gmail/gmail-sending-limits-in-google-workspace). The portal does not spread its emails out, so a large employee list must be uploaded in smaller groups.
- **Microsoft 365 needs a decision before launch.** The portal signs in to mail with a username and password. Microsoft [begins switching this off gradually in late January 2027](https://techcommunity.microsoft.com/blog/exchange/reminder-smtp-auth-basic-authentication-will-be-disabled-by-default-soon/4583078). An exemption for up to 50 mailboxes lasts until 31 March 2027.
- If PalC uses Microsoft 365, choose another SMTP service that accepts a username and password, or plan a code change to support OAuth.

## Performance rules

**[ASSUMPTION A6]** The design target is about 1,000 people training at the same time.

1. **No query inside a loop over people.** Load a group with one query, as `readLearners` does with `json_each`.
2. **Lists use summaries.** `summaries.js` builds a short version of each record and refreshes it only when `learner_revision` changes. Load a full record for one report only.
3. **Work in groups.** Analytics reads 20 people at a time and lets other requests run in between. The Excel export writes one person at a time to a temporary file.
4. **Cache published course versions.** They never change. The draft is always read fresh.
5. **Send only what the page needs.** The directory shows 100 rows at a time. Files support partial downloads so videos can seek.
6. **Add an index with each new lookup** on a field that is not a primary key.

| Index | Speeds up |
| --- | --- |
| `owner_seen` on `notifications(owner, seen)` | Unread count, asked for every 5 seconds |
| `events_start` on `events(startsAt)` | Calendar order |
| `event_signups_event_time` on `event_signups(eventId, at)` | Attendee lists |

Primary keys and `UNIQUE` fields are indexed by SQLite automatically.

## Known limits

- **One process only.** Two copies would not share sessions or test locks. Growing past one server needs shared sessions and a different database plan.
- **A restart signs people out.** Restart outside working hours.
- **Files live in the database.** Each file can be 25 MB, and each backup includes them all.
- **The activity log and manual backups are never deleted automatically.** IT needs a retention rule.
