# 5. User flows and screens

[Design system](04-design-system.md) · Next: [API and integrations](06-api-and-integrations.md)

Feature numbers (F1 to F15) are defined in the [product requirements](01-prd.md#core-mvp-features).

## Main path

**Before the trainee starts**

1. An administrator uploads the employee list (S24). Accounts are created and links are emailed.
2. The employee opens the link and chooses a password (S4). The portal signs them in.
3. They fill in anything missing from the list, such as role or experience, and choose **Begin training** (S9). The training days start, 7 by default.

**For each of the 30 segments**

4. The Training page shows the next segment (S10). The trainee opens it.
5. They go through the slides and notes (S12), then select **I have completed this lesson**, or **Go to assignment** on the last slide.
6. They read the rules (S13) and select **Start assignment**. The browser goes full screen.
7. They answer the questions in any order (S14).
8. The result page (S16) shows the score and topics to revise. A pass opens the next segment. A fail repeats this one.

**Finishing**

9. After the last segment, they select **Submit training**. The certificate number is created.
10. They give a rating (S18) and download the certificate (S17).
11. Administrators get a notification, and the person appears under Certificates (S26).

```mermaid
flowchart TD
  A[Emailed link] --> B[Choose password]
  B --> C[Begin training<br>Training days start]
  C --> D[Lesson]
  D --> E[Rules]
  E --> F[Full-screen test]
  F -->|Pass| G{More segments?}
  F -->|Not passed| H[Result and topics to revise]
  H --> E
  G -->|Yes| D
  G -->|No| I[Submit training]
  I --> J[Rate the course]
  J --> K[Download certificate]
  F -->|First exit| W[Warning]
  W --> F
  F -->|Second exit| X[Account blocked]
  X -->|Administrator restores access| E
```

## Navigation map

```mermaid
flowchart LR
  L[Sign in] --> T[Trainee portal]
  L --> A[Admin dashboard]
  T --> T1[Training]
  T --> T2[Modules]
  T --> T3[Calendar]
  T --> T4[Certificate]
  T1 --> T5[Lesson] --> T6[Assignment] --> T7[Result]
  A --> M[Main]
  A --> W[Workspace]
  M --> M1[Overview]
  M --> M2[Analytics]
  M --> M3[Trainees] --> M6[Trainee report]
  M --> M4[Account access]
  M --> M5[Certificates]
  W --> W1[Course editor]
  W --> W2[Roles and difficulty]
  W --> W3[Events]
  W --> W4[Activity log]
  W --> W5[Feedback]
  W --> W6[Registration requests<br>owner only]
  W --> W7[Administrators<br>owner only]
```

The portal is one page that redraws itself. It uses three special addresses: `/#invite/…` for invitations, `/#verify/…` for certificate checks, and `/#code/…` for the two-step page after company sign-in.

## Signed-out screens

| # | Screen | What is on it | Feature |
| --- | --- | --- | --- |
| S1 | Sign in | ID and password, company sign-in if set up, links to S2 and S3. Demo buttons appear only with `npm run demo`. | F3 |
| S2 | First-time registration | ID, email and phone, then code and password, then “Registration submitted” | F2 |
| S3 | Forgot password | ID, then code and new password | F3 |
| S4 | Invitation | Name, ID and new password | F1 |
| S5 | Enter your code | Authenticator or recovery code | F3 |
| S6 | Set up two-step sign-in | QR code, six-digit check, eight recovery codes. Also opens from S32. | F3 |
| S7 | Certificate check | Name, certificate number and date, or “Revoked” or “Not found” | F9 |
| S8 | Account blocked | Why it happened and who to contact | F6 |

## Trainee screens

| # | Screen | What is on it | Feature |
| --- | --- | --- | --- |
| S9 | Begin training | A short profile form with only the missing details | F1 |
| S10 | Training | Next step, progress ring, time left, upcoming sessions, last result, bookmarks and learning path | F4, F8 |
| S11 | Modules | The learning path only | F4 |
| S12 | Lesson | Files, slides, notes, read-aloud, role note, bookmark and private notes | F4 |
| S13 | Assignment rules | How to pass and the full-screen rule | F5, F6 |
| S14 | Test | One question with four answers, 16 numbered boxes to move between questions, and a 20-minute clock | F5 |
| S15 | Warning 1 of 1 | What happened, and a button to return | F6 |
| S16 | Test result | Score, number of wrong answers, topics to revise. No questions or answers. | F7 |
| S17 | Certificate | What is left to do, or the download button | F9 |
| S18 | Feedback | 1 to 5 stars and an optional comment | F9 |
| S19 | Deadline passed | Progress is saved. Ask for an extension. | F8 |
| S36 | Calendar | Sessions by day, with details, seats left, register and cancel | F13 |

## Administrator screens

| # | Screen | What is on it | Feature |
| --- | --- | --- | --- |
| S20 | Overview | Cohort progress, blocked accounts, certificates, module completion, recent activity | F11, F12 |
| S21 | Analytics | Period filter, completions, ratings, comments, failure rates, missed questions | F12 |
| S22 | Trainees | Search, filters, sorting, bulk selection, Add trainee and Excel export | F1, F11 |
| S23 | Trainee report | Every segment, attempt and answer, with actions and PDF download | F11 |
| S24 | Upload employee list | File picker, a warning that emails go out at once, then the results | F1 |
| S25 | Account access | Warned and blocked trainees, with Unblock | F6, F11 |
| S26 | Certificates | Issued certificates, preview and reissue | F9 |
| S27 | Course editor | Modules, segments, slides, files, questions, coverage, versions and publish | F10 |
| S28 | Preview and practice | The lesson and test as any role. Nothing is saved. | F10 |
| S29 | Roles and difficulty | Roles, with Easy, Medium or Hard for each experience range | F4, F5 |
| S30 | Events | Create, edit and remove sessions, and see who registered | F13 |
| S31 | Activity log | The latest 1,000 events, with search | F14 |
| S32 | Notifications, profile and password | Bell inbox, account details, email, accessibility, two-step sign-in. Trainees have this too. | F3, F8 |
| S33 | Registration requests | Approve or reject, and the approval limit. Owner only. | F2 |
| S34 | Administrators | Add, change access, reset password or two-step, disable. Owner only. | F14 |
| S35 | Feedback and Trash | All ratings, and removed trainees that can be restored | F9, F11 |
| S37 | Training days | Number of days for people who have not started. Full administrators only. | F8 |

### What each administrator can open

| Area | Owner | Full | Editor | Viewer | Manager |
| --- | --- | --- | --- | --- | --- |
| Overview, Trainees, Access, Certificates | Yes | Yes | No | Read only | Own team, read only |
| Analytics and exports | Yes | Yes | No | Yes | Own team |
| Course editor and practice | Yes | Yes | Yes | No | No |
| Roles, Events, Trash | Yes | Yes | No | No | No |
| Activity log | Yes | Yes | No | Yes | No |
| Registration requests, Administrators | Yes | No | No | No | No |

The sidebar shows each administrator only the areas they can open.

## Edge cases

### Empty

| Where | What the person sees |
| --- | --- |
| No trainees match | “No matching records.” |
| No notifications | “You're all caught up.” |
| No sessions that day | “No sessions on this day.” |
| No upcoming sessions | The card is hidden |
| No feedback yet | A sentence saying ratings will appear later |
| New module | “Add the first segment to start building this module.” |

### Loading

A thin bar moves at the top of the page. In dialogs, buttons are disabled and “Working…” appears. Requests stop after 20 seconds, or 90 seconds for uploads and course changes.

### Errors

| Situation | What happens |
| --- | --- |
| Wrong password | One message that does not say which part was wrong |
| Too many wrong passwords | “Too many attempts. Try again in 5 minutes.” The time is the wait that is left. |
| Too many other requests | A message to wait |
| Common or easily guessed new password | A hint while typing, and the main button stays disabled. The server also refuses it, and an emailed code or link still works afterwards. |
| Expired or used invitation | Sign-in page with “Ask your administrator for a new one” |
| Registration code not delivered | The page says to check spam, then contact the administrator. The activity log shows **Code delivery failed**. |
| Unreadable employee file | The formats that work, or the columns that were found |
| Some rows are wrong | Good rows are added. The others are listed with reasons. |
| Two people edit the course | The second save is refused with “Refresh the editor” |
| Too few questions for a trainee | The test does not start and administrators are notified |

### During a test

| Situation | What happens |
| --- | --- |
| Connection drops | A banner appears. Answers wait in the tab and are sent after reconnecting. |
| First exit from full screen | Warning (S15). The test can continue. |
| Second exit | The test ends, the account is blocked and the person is signed out |
| Page reloaded or closed | Counts as an exit |
| Browser crash or power cut | Not counted. The test can be resumed. |
| Same test in another tab | Refused until 25 seconds after the first tab stops |
| Deadline passes | The test pauses without a warning (S19) |
| Browser cannot go full screen | The test does not start |

**[ASSUMPTION A7]** Trainees take tests on a laptop or desktop in current Chrome, Edge or Firefox. The pages adapt to phones, but tests on phones and in Safari have not been checked.

### Signed out

| Situation | What happens |
| --- | --- |
| 30 minutes without activity | Sign-in page with the reason. An open full-screen test stays active. |
| 12 hours after signing in | Sign-in page. Someone in a test gets up to 2 more hours. |
| Portal restarted | Everyone signs in again. Saved progress is kept. |
| Password changed | Other devices are signed out |
| Invitation opened while someone else is signed in | It still works |
