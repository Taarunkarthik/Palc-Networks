# High-Level Design

## PalC Networks Training Portal

**Version 1.0** · Based on repository commit `6c28fd9`

## 1. Objective

Provide a central portal for employee onboarding, role-based learning, assessments, feedback and certificates. Administrators manage content and access. Managers monitor their assigned trainees.

## 2. System context

```mermaid
flowchart LR
  T[Trainee] --> P[Training Portal]
  A[Administrator] --> P
  M[Manager] --> P
  P --> ID[Company identity provider]
  P --> MAIL[Email service]
```

The portal owns course progress and results. The identity provider and email service are optional external integrations configured by IT.

## 3. Logical architecture

```mermaid
flowchart TD
  B[Responsive browser UI] --> API[Express API]
  API --> AUTH[Authentication and permissions]
  API --> COURSE[Course and lesson service]
  API --> TEST[Assessment and scoring service]
  API --> ADMIN[Administration and reporting]
  API --> CERT[Certificates and feedback]
  AUTH --> DB[(SQLite)]
  COURSE --> DB
  TEST --> DB
  ADMIN --> DB
  CERT --> DB
  AUTH --> OIDC[OpenID Connect]
  ADMIN --> EMAIL[Email service]
```

The browser renders the trainee and admin interfaces. The server validates requests, enforces access rules and persists changes. Modules are JavaScript components within one Node.js process.

| Layer | Technology |
| --- | --- |
| Browser | HTML, CSS, JavaScript, Fullscreen and Web Speech APIs |
| Application | Node.js 24, Express 5 |
| Storage | SQLite with `node:sqlite` |
| Documents | PDFKit, PDF.js, ExcelJS, QRCode |
| Integrations | Nodemailer, OpenID Connect |
| Verification | Node.js test runner, Playwright |

## 4. Key flows

### Employee onboarding

```mermaid
sequenceDiagram
  participant A as Administrator
  participant P as Portal
  participant E as Email service
  participant T as Trainee
  A->>P: Import employee list
  P->>P: Validate records and create accounts
  P->>E: Send setup invitations
  E-->>T: Password setup link
  T->>P: Set password and sign in
```

### Learning and assessment

```mermaid
sequenceDiagram
  participant T as Trainee
  participant P as Portal
  participant D as SQLite
  T->>P: Confirm lesson completion
  P->>D: Save confirmation
  T->>P: Start assignment
  P->>P: Check access and select eligible questions
  T->>P: Submit answers
  P->>D: Save answers and result
  P-->>T: Pass or restart module
  T->>P: Submit completed course and feedback
  P-->>T: Enable certificate download
```

Trainees answer 16 multiple-choice questions in any order. A submitted answer cannot be reopened. The server ends each test after 20 minutes and counts unanswered questions as wrong. Eight consecutive correct answers pass early, or 12 correct out of 16 pass at the end. Retakes prefer fresh questions and reuse eligible prompts after exhaustion. A first full-screen exit warns the trainee. A second blocks access until an administrator restores it.

### Administration

Administrators publish course versions, manage roles and trainees, review segment results and export PDF reports or Excel data. Managers access their assigned trainees. Certificate downloads require trainee feedback, while admins can preview certificates.

## 5. Data model

| Data | Storage and relationship |
| --- | --- |
| Learners | Employee ID identifies a JSON record containing progress and attempt history |
| Course | Versioned course records contain modules, segments and questions |
| Accounts | Password digests, invitations and two-step settings are stored separately |
| Roles | Settings define experience ranges and question difficulty |
| Certificates | Issued IDs and verification tokens link to completed training |
| Operations | Audit events, notifications, contacts and dashboard summaries |

## 6. Deployment view

```mermaid
flowchart LR
  B[Employee browser] -->|HTTPS| R[Reverse proxy]
  R -->|Loopback HTTP| N[Node.js portal]
  N --> D[(Persistent SQLite file)]
  D --> S[Verified backup snapshots]
  N --> E[SMTP service]
  N --> I[Company identity provider]
```

The local demo runs on port 3180. The supplied deployment examples use a reverse proxy and a service process. Keep a separate production database, private configuration and protected backups. Sessions live in memory, so restarting the server signs users out.

## 7. Security and reliability

- Enforce permissions and assessment rules on the server.
- Use expiring, single-use setup links and two-step administrator sign-in.
- Keep credentials, employee records, mail and backups private.
- Limit concurrent assessment sessions and record full-screen exits.
- Retry pending answers after connection loss. Browser full-screen events have limits and cannot lock the operating system.
- Back up SQLite and verify a restored copy before switching databases.

## 8. Validation and constraints

Run `npm test` and `npm run test:browser`. Test real email delivery and company sign-in in staging. The current design assumes one server process and a persistent local database. Scaling across multiple instances would require shared session storage, coordinated assessment locks and a database strategy for concurrent writes.

See the [detailed design](design.md), [administrator guide](admin-guide.md) and [operations guide](operations.md) for implementation and setup details.
