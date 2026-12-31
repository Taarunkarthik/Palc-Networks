# PalC Networks Training Portal

## Purpose and scope

The portal delivers employee onboarding, tracks learning and assessment results, and awards certificates after completion and feedback. Trainees, administrators and assigned managers use different views of the same application. This document describes the implementation at commit `6c28fd9`.

## Architecture

```mermaid
flowchart TD
  U[Browser: trainee, admin or manager] -->|HTTP JSON and files| A[Express server]
  A --> L[Learning and assessment logic]
  A --> M[Administration and access control]
  L --> D[(SQLite)]
  M --> D
  A --> E[Email transport]
  A --> I[Company identity provider]
  A --> P[PDF and Excel exports]
```

The browser uses HTML, CSS and JavaScript served from `frontend/public/`. The Node.js 24 server in `backend/src/server.js` handles requests and uses SQLite through `node:sqlite`. The application runs as one process because sessions, assessment locks and some temporary state live in memory. Company sign-in uses OpenID Connect when configured. Mail uses Nodemailer with a local delivery folder for development.

## Components

| Component | Responsibility |
| --- | --- |
| `curriculum.js`, `course.js`, `lessons.js` | Course content, versions and lesson material |
| `personalize.js`, `role-settings.js` | Role and experience rules and question selection |
| `enrollment.js`, `retakes.js`, `results.js` | Progress, fresh questions, retakes and scoring |
| `trainees.js`, `operations.js`, `services.js` | Accounts, permissions, notifications and audit events |
| `employee-list.js`, `invitations.js` | Employee import and password setup invitations |
| `sso.js`, `two-step.js` | Company sign-in and two-step authentication |
| `certificate.js`, `exports.js` | Certificate verification, PDF reports and Excel exports |
| `summaries.js`, `frontend/public/insights.js` | Dashboard summaries and analytics |

## Main workflows

1. An administrator imports employee records or adds trainees individually. Invitations let employees set their own passwords. Employees can also self-register with an emailed verification code, a phone number kept on their record, and owner approval.
2. A trainee signs in, selects their role and experience where required, and starts the seven-day course.
3. Each segment presents lesson material. The trainee confirms completion before starting its test.
4. The trainee answers 16 multiple-choice questions in any order. A submitted answer cannot be reopened. The server ends each test after 20 minutes and counts unanswered questions as wrong. Eight consecutive correct answers can pass early. Otherwise, 12 correct answers out of 16 meet the 70% threshold. The server records results and advances eligible progress.
5. A failed assignment restarts the module. Retakes prioritize fresh eligible questions and combinations, then reuse questions after exhaustion. Each test requires 16 distinct eligible prompts.
6. The first full-screen exit warns the trainee. The second blocks access until an administrator restores it.
7. After all assignments pass, the trainee submits the course and provides feedback to unlock the certificate download.

Administrators manage course drafts, roles, assignments, accounts and reports. Managers see their assigned trainees. Course versions preserve the enrollment context when content changes.

## Data and persistence

SQLite stores learner records as JSON keyed by employee ID. Separate tables hold course versions and files, account password digests, role settings, invitations, contacts, two-step information, notifications, audit events and certificate verification records. Summary tables support dashboard lists. Runtime sessions and assessment leases are held in memory and end on restart.

The default database is `training.sqlite`. Configure `DB_FILE` to use another path. Keep databases, backups and local mail private.

## Access and security

The server checks account permissions on protected operations. Administrators can use two-step sign-in, which is required by default in production. Company sign-in accepts verified identities linked to existing accounts. Repeated wrong passwords make an account wait up to 15 minutes, and the count is kept in SQLite. Password setup invitations expire and can be used once. Assessment locks limit concurrent attempts. Full-screen monitoring depends on browser events and cannot lock the device or reliably detect tab closures.

## Operations and failure handling

The default local address is `http://127.0.0.1:3180`. Use `npm ci` and `npm run demo` for a fictional demo cohort. Configure real mail and identity settings using the operations guide. Production rejects demo accounts. Backups use SQLite snapshots and integrity checks. Restore into a new file and verify it before switching databases.

Network interruptions can leave answers pending in the browser. The portal retries queued submissions when connectivity returns. Expired deadlines or insufficient eligible questions require administrator action.

## Verification

Run `npm test` for backend coverage and `npm run test:browser` for browser workflows. Tests cover permissions, invitations, sign-in, retakes, imports and certificate rules. Verify actual email delivery and company identity integration in staging before relying on them.

See the [operations guide](operations.md) and [administrator guide](admin-guide.md) for configuration and daily use.
