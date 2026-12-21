<div align="center">

# PalC Networks · Training Portal

**A seven-day onboarding course with role-specific puzzles, progress reports and PDF certificates.**

[Operations guide](docs/operations.md) · [Run the demo](#run-the-demo) · [Explore the dashboard](#explore-the-dashboard) · [Course rules](#course-rules) · [Administrator guide](docs/admin-guide.md)

![PalC admin dashboard showing 12 trainees, 67% average progress, two blocked accounts and four issued certificates](docs/dashboard.png)

</div>

## Run the demo

Install **Node.js 24** and Git. The portal runs locally with SQLite, so you can explore the full dashboard without setting up a database server.

```sh
git clone https://github.com/Taarunkarthik/Palc-Networks.git
cd Palc-Networks
npm ci
npm run demo
```

Open **[127.0.0.1:3180](http://127.0.0.1:3180)** and choose a view.

| View | Employee ID | Initial password |
| --- | --- | --- |
| Admin dashboard | `ADMIN` | Open `admin-password.txt` in the project folder after the first start. |
| Trainee portal | `DEMO01` or `DEMO02` | `demo` |

If you set `ADMIN_PASSWORD` before the first start, use that value instead of the file. Once you change the password in the portal, use the new password.

> [!TIP]
> Sign in as **ADMIN** first. The 12 fictional **SAMPLE** records populate the reports. Use **DEMO01** or **DEMO02** to take the course yourself. A private browser window lets you keep both views open.

## Explore the dashboard

A fresh demo has **4 completed trainees**, **6 still training** and **2 blocked accounts**. Here are four places to start.

| Open | Try this |
| --- | --- |
| **Trainees → Kabir Singh** | Expand a module to see segment marks and attempts. Download his performance report as a PDF or export the whole cohort to Excel. |
| **Account access → Nisha Menon** | Review the two full-screen exits and see how an admin restores access. |
| **Roles & difficulty** | Set experience ranges for a role. In **Course editor**, preview a segment and try the puzzle with that profile. Practice leaves trainee records untouched. |
| **Certificates → Preview** | Compare four templates with the same recipient details. Save a different design to update future downloads while keeping the certificate ID. |

<details>
<summary><strong>See the certificate picker</strong></summary>

![A completed trainee’s certificate beside four personalized template thumbnails](docs/certificates.png)

</details>

For Excel templates, course publishing, question banks and account management, see the **[administrator guide](docs/admin-guide.md)**.

## Portal tools

- **Administrator accounts** · Create individual logins from ADMIN, use the notification bell and review actions by account ID.
- **Cohort management** · Select trainees to extend deadlines, restore access, assign roles or remove records in bulk.
- **Course updates** · Replenish an existing question bank or migrate an unfinished enrollment to a published version. Review [progress and recovery rules](docs/admin-guide.md#helping-a-trainee-resume).
- **Assessment recovery** · The portal pauses when the deadline expires or connectivity drops. Keep the tab open to retry unconfirmed submissions.
- **Certificate status** · Revoke a certificate or issue a replacement with a new ID and QR code.

- **Account recovery** · Verify an address in My profile, then use Forgot password on the sign-in page. The local demo writes test messages to the private `local-mail/` directory. Set up SMTP to deliver email.
- **Deadlines** · Extend an individual deadline from a report. Verified users receive reminders as the deadline approaches.
- **Reports** · Filter by role and status, sort by progress or date, search the activity log and review trainee ratings. The Excel export includes a Feedback sheet.
- **Question coverage** · Review warnings in the editor before publishing. Check both first attempts and retakes.
- **Certificate verification** · Each PDF includes a QR code. Set `PUBLIC_URL` to the address accessible to your trainees before issuing certificates.
- **Appearance** · Select the sun and moon icon to switch between light and dark themes.

See [Operations and deployment](docs/operations.md) for email configuration, directory imports, HTTPS and scheduled backups.

## Course rules

The seven-day deadline starts when a trainee begins training. The default course has **6 modules**, each with **5 segments**. Each segment includes a short slideshow, notes with optional read-aloud audio and a **4 × 4 puzzle**.

1. **Choose any tile.** Each tile reveals one question with four choices. Role and experience determine which scenarios appear.
2. **Pass the segment.** Eight consecutive correct answers finish the puzzle early. Otherwise, continue through all 16 tiles and answer at least 12 correctly to meet the 70% threshold. Only admins see marks.
3. **Unlock the next module.** Pass all five segments. A failed assignment restarts the module with fresh questions from the available bank.
4. **Submit the course.** After the final assignment, submit to receive a PDF certificate. Designs rotate automatically. The 100% seal refers to completion.

| Default experience | Difficulty | Example task |
| --- | --- | --- |
| Under 2 years | Easy | Classify a workplace scenario |
| 2 to under 5 years | Medium | Choose an example that fits a principle |
| 5 years or more | Hard | Evaluate two scenarios together |

Admins can change these ranges for each role. The built-in exercises use authored scenarios and rules. No LLM or external API key is required.

<details>
<summary><strong>Full-screen exits and retakes</strong></summary>

The first full-screen exit during an assessment triggers an account warning. A second exit blocks the account and ends the session. An admin can restore access and reset the warning. The trainee restarts the interrupted segment with the original deadline. Browser full-screen mode cannot lock the device or reliably detect tab closures.

Each built-in segment contains 32 cases. After two standard attempts, the portal reverses the matching exercises for two more attempts. If eligible questions run out, the dashboard flags the shortage. For custom banks, allow 16 eligible questions per attempt for each profile.

</details>

## Local commands

Run these from the repository root. Stop the server with **Ctrl+C** before managing sample records.

| Command | Effect |
| --- | --- |
| `npm test` | Check permissions, recovery, reminders, reporting and certificate verification with temporary data. |
| `npm run backup` | Create and check a database snapshot. |
| `npm run demo` | Add missing sample IDs and start the portal. Existing records keep their progress. |
| `npm start` | Start the portal with the current database, without adding samples. |
| `npm run seed` | Run [seed-demo.js](seed-demo.js) without starting the server. |
| `npm run seed:clear` | Remove marked sample trainees, including edits to those records, and their associated logins and template choices. |

To reset the demo dates and progress, run `npm run seed:clear` followed by `npm run demo`. To start without samples after clearing, run `npm start`.

## How it works

| Layer | Implementation |
| --- | --- |
| Interface | HTML, CSS, JavaScript and Lucide icons in [public/](public/) |
| Server | Node.js 24 and Express in [server.js](server.js) |
| Storage | SQLite via `node:sqlite` for progress, course versions, attachments and account settings |
| Course | [Lesson content](course.js), [topics](topics.js), [profile matching](personalize.js) and [role settings](role-settings.js) |
| Documents | ExcelJS for spreadsheets, PDFKit for reports and certificates, PDF.js for browser previews |

The server listens on `127.0.0.1`. Set `PORT` to change the default port or `DB_FILE` to select another database. Sessions end on restart. Training progress, warnings and access restrictions persist.

> [!IMPORTANT]
> This is a local demo for a trusted computer. Keep `training.sqlite`, backups and `admin-password.txt` private. Review authentication, course content and company policies before using real employee data.

[PalC Networks](https://palcnetworks.com/) provided the public product descriptions, logo and homepage imagery used in the course. The sample onboarding policies and trainee records are illustrative.
