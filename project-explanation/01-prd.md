# 1. Product requirements

**PalC Networks Training Portal** · Written from the code on `main` at commit `01edc02`, 27 December 2026

Next: [Architecture and data](02-architecture-and-data.md) · [AI agent instructions](03-ai-agent-instructions.md) · [Design system](04-design-system.md) · [User flows and screens](05-user-flows-and-screens.md) · [API and integrations](06-api-and-integrations.md) · [Build plan](07-build-plan-and-tasks.md) · [Testing, security and deployment](08-testing-security-deployment.md)

## About these documents

The portal is already built. These eight documents describe what the code does today and what is left before real employees use it.

Anything the code does not settle is marked **[ASSUMPTION A1]**, **[ASSUMPTION A2]** and so on. The [full list](#assumptions) is at the end of this page.

- **[ASSUMPTION A1]** The project is the existing PalC training portal, not a new product.
- **[ASSUMPTION A2]** The main readers are PalC's IT team and internship reviewers.

## Problem

New employees at PalC Networks need the same introduction to the company, its products, security rules and daily tools. Without one system, it is hard to know who finished, who is stuck and what people did not understand.

The portal gives each new employee a course, seven days long by default, suited to their role and experience, tests what they learned, and gives administrators one place to follow progress.

## Target users

| User | What they need |
| --- | --- |
| **Trainee** | Clear lessons, fair tests, a visible deadline and a certificate at the end. |
| **Owner administrator** (`ADMIN`) | Control over everything, including who else is an administrator and who may register. |
| **Full administrator** | Manage trainees, course content, roles, events and certificates. |
| **Course editor** | Change lessons and questions without seeing trainee records. |
| **Report viewer** | Read and export reports without changing anything. |
| **Team manager** | Follow the trainees assigned to them and nobody else. |
| **Certificate checker** | Confirm from a QR code that a certificate is real, without an account. |

## Core MVP features

Every feature below is built. The numbers are used in the other documents.

### F1 Accounts and invitations

Administrators add one person, or upload an employee list in Excel, CSV or SQLite format. The portal finds the ID and email columns, creates the accounts at once and emails each person a link to choose a password. The link works once and lasts seven days. People without an email address get a temporary password that is shown once.

[Screens](05-user-flows-and-screens.md#administrator-screens): S4, S22, S24 · [Endpoints](06-api-and-integrations.md#trainee-accounts)

### F2 Self-registration with approval

An employee whose ID is already in the portal, but who has no email on file, can register with their ID, email and phone number. A six-digit code confirms the email. The owner then approves or rejects the request. Approvals are capped at 10 until the owner raises the limit.

[Screens](05-user-flows-and-screens.md#signed-out-screens): S2, S33 · [Endpoints](06-api-and-integrations.md#open-endpoints)

### F3 Sign-in and recovery

People sign in with an employee ID and password, or with the company account once IT connects it. Administrators can use an authenticator app, and must do so in production. A verified email address allows password recovery.

[Screens](05-user-flows-and-screens.md#signed-out-screens): S1, S3 to S6, S32 · [Endpoints](06-api-and-integrations.md#open-endpoints)

### F4 Role-based lessons

The default course has 6 modules with 5 segments each, 30 segments in all. A segment has slides, longer reading, read-aloud audio and a note for the trainee's role. Trainees can bookmark a segment and keep private notes.

[Screens](05-user-flows-and-screens.md#trainee-screens): S10 to S12 · [Endpoints](06-api-and-integrations.md#trainee-endpoints)

### F5 Multiple-choice assessments

Each segment ends with 16 multiple-choice questions, four choices each, answered in any order. Numbered boxes beside the question open any unanswered one and turn green once an answer is submitted, or red if the question was opened and left without an answer. Each test has a 20-minute limit kept by the server, and unanswered questions then count as wrong. A submitted answer cannot be reopened. A trainee passes with **8 correct answers in a row**, or **12 correct out of 16 (75%)**. Role and experience decide which questions appear.

[Screens](05-user-flows-and-screens.md#trainee-screens): S13, S14 · [Endpoints](06-api-and-integrations.md#trainee-endpoints)

### F6 Full-screen rule

Tests run in full screen. The first exit gives one warning for the whole course. The second exit blocks the account until an administrator restores it. Reloading or closing the page during a test counts as an exit. A browser crash or power cut does not.

[Screens](05-user-flows-and-screens.md#trainee-screens): S8, S15 · [Endpoints](06-api-and-integrations.md#trainee-endpoints)

### F7 Results and retakes

After each test the trainee sees the score, the number of wrong answers and the topics to revise. The questions and correct answers are shown only to administrators, in the trainee report. A failed test repeats **that segment only**. Retakes use new questions first. Older ones return only when the new ones run out.

[Screens](05-user-flows-and-screens.md#trainee-screens): S16 · [Endpoints](06-api-and-integrations.md#trainee-endpoints)

### F8 Deadlines and reminders

The deadline starts when the trainee chooses **Begin training**. New trainees get seven days unless a full administrator sets another number from 1 to 365 under **Training days**. A change never moves the deadline of someone who has started. Reminders go out in three windows: 24 to 72 hours left, the last 24 hours, and the first 24 hours overdue. Administrators can add 1 to 365 days. Progress is kept when a deadline passes.

[Screens](05-user-flows-and-screens.md#trainee-screens): S19 · [Endpoints](06-api-and-integrations.md#trainee-support)

### F9 Feedback and certificates

After all 30 segments, the trainee submits the course and gives a rating from 1 to 5. The rating unlocks a PDF certificate. Certificates can be previewed, revoked and reissued. A QR code opens a public check page when the portal has a public address.

[Screens](05-user-flows-and-screens.md#trainee-screens): S7, S17, S18, S26 · [Endpoints](06-api-and-integrations.md#reports-and-certificates)

### F10 Course editor

Editors change modules, segments, slides, files and questions in a draft, check question coverage, try the test, compare versions and publish. Trainees who already started keep the version they began with.

[Screens](05-user-flows-and-screens.md#administrator-screens): S27, S28 · [Endpoints](06-api-and-integrations.md#course-editing)

### F11 Trainee management

A searchable directory opens a full report for each person: marks, attempts, answers, full-screen exits and history. Bulk actions extend deadlines, restore access, change roles, assign managers or move people to Trash.

[Screens](05-user-flows-and-screens.md#administrator-screens): S22, S23, S25, S35 · [Endpoints](06-api-and-integrations.md#trainee-support)

### F12 Analytics and exports

Analytics shows completions, ratings, failure rates by module and the ten most missed questions for a chosen period. Reports download as PDF for one person, or as an Excel workbook for the cohort.

[Screens](05-user-flows-and-screens.md#administrator-screens): S20, S21 · [Endpoints](06-api-and-integrations.md#reports-and-certificates)

### F13 Events calendar

Administrators schedule sessions with a date, place and optional capacity. Trainees see them in a calendar and register while seats remain.

[Screens](05-user-flows-and-screens.md#administrator-screens): S30, S36 · [Endpoints](06-api-and-integrations.md#events)

### F14 Administrator access and activity log

Four access levels limit what each administrator can do. The activity log records administrator changes, downloads and account events, with the administrator's own ID.

[Screens](05-user-flows-and-screens.md#administrator-screens): S31, S34 · [Endpoints](06-api-and-integrations.md#administration)

### F15 Backups and restore

The portal takes a checked daily snapshot of its database and can restore one into a new file.

[Deployment and recovery](08-testing-security-deployment.md#backups)

## Out of scope for v1

- Several companies or separate workspaces in one portal.
- More than one server process. [Sessions live in memory](02-architecture-and-data.md#known-limits).
- Native mobile apps, and languages other than English.
- Payments, or an API for other systems.
- Automatic updates from HR. An upload adds people, but does not remove anyone who left.
- Webcam, screen or device monitoring. The full-screen rule relies on browser events only.
- AI-written questions. All questions are written in advance.
- A final exam. It is an [optional later feature](07-build-plan-and-tasks.md#optional-later-features).

## Success metric

**[ASSUMPTION A3]** At least 90% of trainees who begin the course submit it before their original seven-day deadline, measured over the first three months.

These supporting numbers are already in the portal:

| Number | Where |
| --- | --- |
| Completions and average rating | Analytics (S21) |
| Failure rate for each module | Analytics (S21) |
| Most missed questions | Analytics (S21) |
| Overdue and blocked trainees | Trainees (S22) and Account access (S25) |

## User stories

| # | Story | Feature |
| --- | --- | --- |
| 1 | As an administrator, I upload our employee file so that everyone gets an account without typing each one. | F1 |
| 2 | As a new employee, I open an emailed link and choose my own password. | F1 |
| 3 | As an employee without an email on file, I ask for access and wait for approval. | F2 |
| 4 | As a trainee, I read lessons that mention my role so that they fit my work. | F4 |
| 5 | As a trainee, I see which topics I missed so that I know what to revise. | F7 |
| 6 | As a trainee, I repeat only the segment I failed, so earlier passes still count. | F7 |
| 7 | As a trainee, I get a reminder before my deadline. | F8 |
| 8 | As a trainee, I download my certificate after rating the course. | F9 |
| 9 | As a course editor, I try a test as any role before publishing it. | F10 |
| 10 | As an administrator, I restore a blocked trainee after speaking with them. | F6, F11 |
| 11 | As a team manager, I see only my own team's progress. | F11, F14 |
| 12 | As an administrator, I find the questions most people get wrong and improve that lesson. | F12 |
| 13 | As a trainee, I register for a live session while there are seats. | F13 |
| 14 | As the owner, I remove another administrator's access straight away. | F14 |
| 15 | As someone checking a certificate, I scan its QR code to confirm it is valid. | F9 |

## Assumptions

| # | Assumption | Also used in |
| --- | --- | --- |
| A1 | The project is the existing PalC training portal. | All files |
| A2 | The main readers are PalC's IT team and internship reviewers. | All files |
| A3 | Success means 90% of trainees who begin finish within seven days, measured over three months. | This page |
| A4 | The current technology stays. Nothing moves to Next.js or Supabase. | [02](02-architecture-and-data.md#technology-and-why) |
| A5 | PalC runs the portal on one Linux server that IT manages. | [02](02-architecture-and-data.md#external-services), [08](08-testing-security-deployment.md#deployment-steps) |
| A6 | No more than about 1,000 people train at the same time. | [02](02-architecture-and-data.md#performance-rules) |
| A7 | Trainees take tests on a laptop or desktop in current Chrome, Edge or Firefox. | [05](05-user-flows-and-screens.md#edge-cases), [08](08-testing-security-deployment.md#testing-plan) |
| A8 | The build plan lists built work as done, then launch work, with new features optional. | [07](07-build-plan-and-tasks.md) |
| A9 | A pilot runs for one week with 10 to 20 employees before the full launch. | [07](07-build-plan-and-tasks.md#milestone-6-pilot-and-launch), [08](08-testing-security-deployment.md#launch-checklist) |
| A10 | Backup copies on another machine are encrypted and kept for 30 days. | [08](08-testing-security-deployment.md#backups) |
| A11 | IT checks the portal every five minutes and receives the alerts. | [08](08-testing-security-deployment.md#monitoring) |
