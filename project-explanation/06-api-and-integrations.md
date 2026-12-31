# 6. API and integrations

[User flows and screens](05-user-flows-and-screens.md) · Next: [Build plan](07-build-plan-and-tasks.md)

This API serves the portal's own pages. It is not a public API for other systems.

## Basics

- Every path below starts with `/api`.
- `POST` bodies are JSON with `Content-Type: application/json`. Anything else gets `415`.
- Errors look like `{ "error": "Plain sentence." }`.
- Signing in sets a `session` cookie that scripts cannot read. It is `SameSite=Strict`, and `Secure` in production.
- The browser also sends `X-Portal-Tab` so that only one tab can control a test.

| Status | Meaning |
| --- | --- |
| `200` | Done |
| `206`, `416` | Part of a file, or an impossible part |
| `400` | Something in the request is wrong |
| `401` | Not signed in, or the session ended |
| `403` | Not allowed, or HTTPS is missing in production |
| `404` | Not found |
| `409` | Conflict: deadline passed, test open elsewhere, or lesson not confirmed |
| `413` | Request too large |
| `415` | Not JSON |
| `429` | Too many attempts |
| `500` | Unexpected error, with no details shown |

### Who can call it

| Label | Meaning |
| --- | --- |
| **Open** | No sign-in |
| **Signed in** | Any account |
| **Trainee** | Trainee account |
| **Full** | Owner or full administrator |
| **+ Editor**, **+ Viewer**, **+ Manager** | Also that access level. Managers get their own trainees only. |
| **Owner** | `ADMIN` only |

When two-step sign-in is required, an administrator who has not set it up can use only the account endpoints.

## Open endpoints

Features [F1](01-prd.md#f1-accounts-and-invitations), [F2](01-prd.md#f2-self-registration-with-approval), [F3](01-prd.md#f3-sign-in-and-recovery) and [F9](01-prd.md#f9-feedback-and-certificates).

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /config` | | `demo`, `localMail`, `sso` |
| `POST /login` | `id`, `password` | `ok`, or `ticket` if a code is needed. `403` if blocked. |
| `POST /login-code` | `ticket`, `code` | `ok` |
| `POST /forgot` | `id` | `ok`, even when the account does not exist |
| `POST /reset` | `id`, `code`, `next` | `ok` |
| `POST /invitation` | `token` | `id`, `name` |
| `POST /accept-invitation` | `token`, `next` | `id` |
| `POST /register-code` | `id`, `email`, `phone` | `ticket`, at once and even when the ID cannot register. The reply does not say whether an email was sent or failed. |
| `POST /register-submit` | `ticket`, `code`, `password` | `pending: true` |
| `GET /verify?token=` | | `valid`, `name`, `cert`, `completed`, `sample`, or `valid: false`, `revoked` |
| `GET /sso/start` | | Redirect to the company sign-in. Only when set up. |
| `GET /sso/callback` | From the provider | Redirect to the portal. Only when set up. |

## Account endpoints

All are **Signed in**, except two-step sign-in.

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /state` | | Trainee: `user`, `outline`, `roles`, `trainingDays`, `unread`, `idleMs`. Administrator: `admin`, `identity`, `learners`, `outline`, `roles`, `settings`, `managers` and two-step status. |
| `POST /logout` | `{}` | `logout: true` |
| `POST /password` | `current`, `next` | `ok`. Other sessions end. |
| `GET /account` | | `email`, `phone`, `local` |
| `POST /verify-email` | `email`, `password` | `ok`, and a code is emailed |
| `POST /confirm-email` | `code` | `ok` |
| `POST /pulse` | `active`, `exam` | `id`, `now`, `deadline`, `unread`, `cert` and more. Sent every 5 seconds. |
| `POST /notifications` | `mark` (optional) | `items` (latest 100), `unread` |
| `POST /two-step` (any administrator) | `action`: `begin` or `remove` with `password`, or `confirm` with `code` | `image` and `manual`, `recovery` codes, or `ok` |

## Trainee endpoints

Features [F4](01-prd.md#f4-role-based-lessons) to [F9](01-prd.md#f9-feedback-and-certificates). All are **Trainee**.

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /enroll` | `name`, `role`, `years`, only if missing | State. The deadline is set from the training days. |
| `POST /learning-complete` | `confirm: true` | State |
| `POST /start` | `{}`, or `attempt` to resume one | State with the open test and `left`, the milliseconds remaining. If the test to resume has ended, the state has no open test. `409` if the lesson is not confirmed. |
| `POST /answer` | `tile` (0 to 15), `answer` (0 to 3), `attempt`, `request` | `user`, `result`, and `review` when the test ends |
| `POST /exit` | `attempt`, `request` | State after a warning, or `logout: true` after a block |
| `POST /study` | `id`, `note`, `star` | `ok` |
| `POST /submit` | `{}` | State with the certificate number |
| `POST /feedback` | `rating`, `comment` | `feedback` |
| `GET /certificate` | | PDF. `403` until the course is rated. |
| `GET /material?id=` | `download=1` (optional) | Lesson file, only up to the current segment |
| `GET /narration?key=` | | Recording of one slide or note. The key comes from its text. |

**State** is the same reply as `GET /state`. After the deadline, course actions reply `409` with `expired: true` and `deadline`.

Example of an answer:

```json
{ "tile": 4, "answer": 2, "attempt": "<attempt id>", "request": "<unique id>" }
```

`result` is missing while the test continues, then `passed` or `retry`.

## Trainee accounts

Feature [F1](01-prd.md#f1-accounts-and-invitations). All are **Full**.

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /trainees/template` | | Excel template |
| `POST /trainees/add` | `rows`: `id`, `name`, `role`, `years`, `email`, `manager` | `learners`, `issued` passwords, `invited` |
| `POST /trainees/edit` | `original`, `rows` with one row | Same |
| `POST /trainees/remove` | `original` | Same. The person moves to Trash. |
| `POST /trainees/password` | `original` | Same, with a new password in `issued` |
| `POST /trainees/upload` | `file` in Base64 | `created`, `invited`, `invitedAgain`, `existed`, `issued`, `skipped`, `columns` |
| `POST /trainees/directory` | `{}` | Same as upload. Needs `EMPLOYEE_DB`. |
| `POST /invite` | `id`, `email` | `ok`, `email` |

## Trainee support

Features [F6](01-prd.md#f6-full-screen-rule), [F8](01-prd.md#f8-deadlines-and-reminders) and [F11](01-prd.md#f11-trainee-management). All are **Full**. Each returns the updated `learners` list, except the first step of a migration.

| Method and path | Request | Notes |
| --- | --- | --- |
| `POST /unblock` | `id` | Clears the block and the warning |
| `GET /training-days`, `POST /training-days` | `days` (1 to 365) to change it | Returns `days`, not `learners`. Applies to people who have not started. |
| `POST /extend` | `id`, `days` | From the deadline or now, whichever is later |
| `POST /bulk` | `ids`, `action`, and `days`, `role`, `manager` or `confirm` | `extend`, `unblock`, `role`, `manager` or `remove`. All succeed or none do. |
| `POST /migrate` | `id`, then `id`, `plan`, `confirm` | The first call returns `plan` only |
| `POST /replenish` | `id`, `version`, `module`, `segment`, `file` (optional) | Adds questions for one trainee |
| `POST /credential` | `id`, `cert`, `action` | `revoke` or `reissue` |
| `GET /trash` | | Removed trainees in `items` |
| `POST /trash` | `token` | Restores one, and returns a new `login` |

## Reports and certificates

Features [F9](01-prd.md#f9-feedback-and-certificates) and [F12](01-prd.md#f12-analytics-and-exports).

| Method and path | Access | Response |
| --- | --- | --- |
| `GET /trainee?id=` | Full + Viewer + Manager | One complete record |
| `GET /analytics?since=&until=` | Full + Viewer + Manager | `modules`, `questions` |
| `GET /performance.pdf?id=` | Full + Viewer + Manager | PDF report |
| `GET /trainees.xlsx` | Full + Viewer + Manager | Excel workbook with 7 kinds of sheet |
| `GET /certificate?id=` | Full + Viewer + Manager | PDF. Add `preview=1` to show it in the page. |
| `GET /activity` | Full + Viewer | Latest 1,000 `events` |

## Course editing

Feature [F10](01-prd.md#f10-course-editor). All are **Full + Editor**, except roles.

| Method and path | Request | Response |
| --- | --- | --- |
| `GET /course` | | `editor`, `version`, `dirty`, `revision` |
| `POST /course` | `action`, `revision`, `module`, `lesson` and the fields for that action | The updated editor, or the data asked for |
| `GET /course/template` | | Excel question template |
| `GET /material?id=` | | Lesson file |
| `GET /narration?key=` | | Recording of one slide or note |
| `POST /practice` | `token`, and `tile` with `answer`, or `stop` | `active`, `result`, `review` |
| `POST /roles` (**Full** only) | `action`, `id`, `name`, `bands` | `learners`, `roles`, `settings` |

`POST /course` actions:

| Group | Actions |
| --- | --- |
| Modules and segments | `module`, `removeModule`, `lesson`, `removeLesson` |
| Files | `file`, `removeFile` |
| Questions | `questions`, `addQuestion`, `editQuestion`, `removeQuestion`, `preview`, `bank` |
| Checks | `coverage`, `compare`, `practice` |
| Draft | `publish`, `discard`, `trash`, `restore` |

If `revision` is out of date, the change is refused. This protects one editor from overwriting another.

## Events

Feature [F13](01-prd.md#f13-events-calendar).

| Method and path | Access | Request | Response |
| --- | --- | --- | --- |
| `GET /events` | Full, Trainee | | `items`. Administrators also get attendees. |
| `POST /events` | Full | `action`: `create`, `update` or `remove`, with the event fields | `items` |
| `POST /events/signup` | Trainee | `id` | `registered`, `items`. A second call cancels. |

## Administration

Features [F2](01-prd.md#f2-self-registration-with-approval) and [F14](01-prd.md#f14-administrator-access-and-activity-log). All are **Owner**.

| Method and path | Request | Response |
| --- | --- | --- |
| `POST /admins` | `{}` to list, or `action`, `id`, `name`, `access` | `admins`, and `login` when a password is created |
| `GET /registration-admin` | | `items`, `limit`, `used` |
| `POST /registration-admin` | `action`: `approve` or `reject` with `ticket`, or `limit` with a number | `ok` |

`/admins` actions are `create`, `access`, `reset`, `resetTwoStep`, `enable` and `disable`.

## Validation rules

| Item | Rule |
| --- | --- |
| Employee or administrator ID | 1 to 64 characters: capitals, digits, `.`, `_`, `@`, `-`. Starts with a letter or digit. |
| Name | Trainee up to 50 characters, administrator up to 60 |
| Role | Up to 60 characters |
| Experience | 0 to 80 years |
| Email | Up to 254 characters |
| Phone | 10 to 15 digits |
| New password | 8 to 128 characters. Not a common password, a simple change to one, or a short one built on the employee ID or company name. |
| Extension | 1 to 365 whole days |
| Rating | Whole number from 1 to 5, given once |
| Feedback comment, private note | 1,500 and 3,000 characters |
| Employee list | Up to 20 MB in the page and 5,000 people. Excel up to 30 MB unpacked. SQLite is stopped after 10 seconds. |
| Lesson file | Up to 25 MB: PDF, PPTX, DOCX, MP4, MP3, PNG, JPG, JPEG or TXT. The contents must match the type. |
| Question workbook | 16 to 2,000 questions, up to 5 MB in the page |
| Question | Up to 600 characters, with four different options up to 240 characters |
| Segment | Up to 40 slides. Name up to 65 characters. |
| Event | Title and place up to 120 characters, details up to 2,000, capacity 0 to 10,000, date before 2100 |
| Bulk action | 1 to 5,000 different trainees |

## Request limits

| Action | Limit |
| --- | --- |
| Wrong passwords for one ID, from all addresses together | 5, then a wait of 5 minutes. The next wrong password means 10 minutes, and each one after that 15. Unknown IDs get the same replies. |
| Wrong passwords in a browser that has signed in to that account in the last 90 days | The same, counted separately |
| Sign-in for one ID from one address | 20 a minute |
| Failed sign-ins from one address | 200 in 10 minutes |
| Two-step code | 5 tries for each sign-in, 15 in 10 minutes for each administrator |
| Password or two-step change | 20 in 10 minutes for each account |
| Email and reset requests from one address | 40 in 10 minutes |
| Email or reset codes for one account | 3 in 10 minutes. Each code lasts 10 minutes with 5 guesses. |
| Invitation links that do not work | 200 in 10 minutes for each address. Working links are not counted. |
| Registration codes | 300 in 10 minutes for each address, 5 in 10 minutes for each ID, 1 a minute for each email |
| Company sign-in | 30 a minute for each address |

Wrong passwords for each ID are counted in the database, so a restart does not clear them. The count is forgotten after the right password, a new password, or a day without a mistake. The other limits are held in memory.

| Request size | Limit |
| --- | --- |
| Course changes | 36 MB |
| Trainee uploads | 28 MB |
| Added questions | 8 MB |
| Bulk actions | 512 KB |
| Everything else | 32 KB |

Only a signed-in administrator can send the larger sizes.

## Third-party integrations

Costs and provider limits are in [Architecture and data](02-architecture-and-data.md#external-services).

**Email (SMTP).** Used for invitations, codes, reminders and approvals. It must support TLS. The portal refuses to send through a server that does not offer it. Without `SMTP_URL`, messages are saved as text files in `local-mail/`. Production will not start without it.

**Company sign-in (OpenID Connect).** Uses the authorization code flow with PKCE. The redirect address is `PUBLIC_URL` + `/api/sso/callback`. It never creates accounts. It matches a verified email address, or an employee ID claim. Administrators still need their second step.

**Employee directory.** A read-only SQLite file with a `portal_employees` table or view. It needs `id`, and can include `email`, `name`, `role`, `years` and `manager`.

## Settings

Names only. **Never put values in the repository.** Defaults are described in [`.env.example`](../.env.example) and the [operations guide](../docs/operations.md).

| Name | Needed in production | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Yes | Must be `production` |
| `PUBLIC_URL` | Yes | HTTPS address of the portal |
| `DB_FILE` | Yes | Database file |
| `ADMIN_PASSWORD` | Yes | First password for `ADMIN` |
| `SMTP_URL` | Yes | Mail server and its sign-in |
| `MAIL_FROM` | Yes | Sender address |
| `BACKUP_DIR` | Recommended | Snapshot folder. Needed for automatic snapshots. |
| `PORT` | No | Port on the same machine |
| `AUTO_BACKUP` | No | Turns automatic snapshots off |
| `IDLE_MINUTES` | No | Time without activity before sign-out |
| `SESSION_HOURS` | No | Longest session |
| `ADMIN_TWO_STEP` | No | Makes two-step sign-in required or optional |
| `EMPLOYEE_DB` | No | Employee directory file |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | For company sign-in | Provider details |
| `OIDC_LABEL`, `OIDC_SCOPE`, `OIDC_ID_CLAIM`, `OIDC_TRUST_EMAIL` | No | Company sign-in options |
| `LOCAL_MAIL_DIR` | No | Folder for test messages |
| `PORTAL_DOMAIN` | Only with the Caddy example | Public host name |
| `BROWSER_CHANNEL` | Tests only | Browser for the browser tests |
