<div align="center">

# PalC Networks · Training Portal

**An onboarding course with role-specific lessons and tests, progress reports and PDF certificates.**

[Download the PowerPoint presentation (27 slides)](docs/media/PalC-Training-Portal.pptx?raw=true) · [Download the narrated walkthrough (MP4, 3 min 36 sec)](docs/media/PalC-Portal-Walkthrough.mp4?raw=true)

[Run the demo](#run-the-demo) · [Explore the dashboard](#explore-the-dashboard) · [Trainee walkthrough](#trainee-walkthrough) · [Admin workflows](#admin-workflows) · [Course rules](#course-rules) · [Administrator guide](docs/admin-guide.md)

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

## Navigation and appearance

After signing in, trainees and admins can switch between light and dark mode in the sidebar or header. The login page has no theme switch. Open the profile menu to change your password or sign out.

Both portals use the same sidebar controls.

- **Find a page** with **Ctrl + K** (**⌘ + K** on Mac). Type part of its name and press **Enter** to open the first match.
- **Collapse the sidebar** with the arrow. Hover over an icon to see its label. The browser remembers the sidebar setting separately for each portal.
- **On smaller screens**, open the menu in the header. Choose a page or press **Esc** to close the menu.

Inactive sessions expire after 30 minutes by default. Connected full-screen tests stay active.

## Explore the dashboard

A fresh demo has **4 completed trainees**, **6 still training** and **2 blocked accounts**. The sidebar shows the current trainee count and how many accounts need restoring.

| Open | Try this |
| --- | --- |
| **Trainees → Kabir Singh** | Expand a module to see segment marks and attempts. Download his performance report as a PDF or export the whole cohort to Excel. |
| **Account access → Nisha Menon** | Review the two full-screen exits and see how an admin restores access. |
| **Roles & difficulty** | Set experience ranges for a role. In **Course editor**, preview a segment and try the test with that profile. Practice leaves trainee records untouched. |
| **Certificates → Preview** | Check the name, completion date and IDs in the standard cream-and-gold certificate, then download the PDF. |

<details>
<summary><strong>See the certificate preview</strong></summary>

![A completed trainee’s certificate in the admin preview](docs/certificates.png)

</details>

For Excel templates, course publishing, question banks and account management, see the **[administrator guide](docs/admin-guide.md)**.

## Trainee walkthrough

### First-time registration with admin approval

Employees whose ID has already been added to the portal can request access before choosing their first portal password or starting training. The employee list may omit their email address.

1. On the sign-in page, select **First time? Register here**, enter your employee ID, email address and phone number, and select **Send code**.
2. Enter the six-digit email code within ten minutes (check spam if it doesn’t arrive), choose a password and select **Request approval**. See [choosing a password](#choosing-a-password). Your email address receives a confirmation message and is kept with your account.
3. The owner administrator signs in as **ADMIN** and opens **Registration requests** in the sidebar. The email code verifies access to the inbox. Before selecting **Approve**, confirm the employee's identity. Select **Reject** if the details cannot be verified.
4. After approval, the employee receives an approval email and signs in with their employee ID and chosen password.

For a local test, upload a new employee ID with no email and use the code written to `local-mail/`. For delivery to employee inboxes, configure `SMTP_URL` and `MAIL_FROM` as described in the [operations guide](docs/operations.md). The phone number is kept on the employee record.

Use **Training** to resume your current lesson or assignment, **Modules** to browse your learning path and **Certificate** to check what you still need to do before downloading your certificate. Select the PalC Networks logo to return to **Training**.

1. Sign in as **DEMO01** in a private window. Choose a role and enter your experience to see how the course adapts.
2. Open the first segment. Play the slides, listen to the notes or read at your own pace. Start the test when you’re ready for full screen.
3. Answer the questions in any order. After the assignment, switch to the admin window and open the trainee’s report to compare the trainee’s result page with the full attempt history.
4. Open **My profile** to verify an email address for password recovery and deadline reminders. In the local demo, look in `local-mail/` for test messages. Check the bell for deadline and account updates.
5. After passing every assignment, select **Submit training**. Choose a rating, add an optional comment and select **Send feedback**. The **Download certificate** button then appears.

> [!TIP]
> If the connection drops during a test, stay in full screen and keep the tab open. The portal checks saved answers and retries pending submissions when you reconnect. Closing the tab can lose unconfirmed answers.

### Feedback and certificates

Submitting the course records completion and issues the certificate. **Trainees must give a 1–5 star rating before downloading it.** Closing the form or refreshing the page keeps the download locked. Return to **Certificate** and select **Rate training to unlock certificate** to finish. Admins can see who submitted each rating.

Admins can preview and download certificates while feedback is pending. Every PDF uses the same cream-and-gold design. Local PDFs omit the QR code by default. Set `PUBLIC_URL` to a reachable portal address to include a verification link in the QR code.

## Admin workflows

| When you need to… | Where to go |
| --- | --- |
| Review results by date | Open **Analytics**. Compare module failure rates, attempts per segment, missed questions, daily completions, feedback and certificate downloads. Filter the feedback comments by rating to see what trainees praised or struggled with. |
| Schedule a session | Open **Events** and create one with a date, place and optional capacity. Trainees see it in their **Calendar** and register while seats remain. |
| Control how many people can be approved | Open **Registration requests**. Approvals are capped (10 by default). Raise the limit at any time from the same dialog. |
| Recover deleted work | Use **Trash** for trainees or **Course editor → Course trash** for modules, segments and questions. Restored content goes into the draft. |
| Give another administrator access | Sign in as **ADMIN** and open **Administrators**. Save the one-time password for the new account. Only the original owner manages admin logins. |
| Let a team lead follow their own trainees | Add an administrator with **Team manager** access, then choose that person as **Manager** on each trainee. See [team managers](docs/admin-guide.md#team-managers). |
| Add everyone from an employee file | Choose **Upload employee list** and pick an Excel, CSV or SQLite file. The portal finds the employee IDs and emails, creates the accounts straight away and emails each person a link to choose a password. See [managing trainees](docs/admin-guide.md#managing-trainees). |
| Invite one person by email | Enter an email address in **Add trainee**. |
| Change how long new trainees get | Open **Training days** and enter 1 to 365 days (7 by default). People who have already started keep their deadline. |
| Extend several deadlines | Filter **Trainees**, choose **Select filtered → Manage selected**, then review the names. You can also assign roles, restore access or remove records here. |
| Help a trainee resume | Open their report. Extend an expired deadline or use **Add questions** to replenish a depleted bank between attempts. |
| Update an active course | Check question coverage for first attempts and retakes before publishing. Use **Migrate course** on an unfinished enrollment to review which passes carry over. Finish any active test first. |
| Review engagement | Check the notification bell for completions and feedback. Search the activity log by account and open the **Feedback** sheet in the Excel export for ratings. |
| Replace a certificate | Revoke it in the trainee’s report, then reissue it. The replacement keeps the completion date and receives a new ID. Existing verification links for the original stop validating. |

![Result of an employee list upload: 8 accounts created, 7 people emailed and one temporary password](docs/upload.png)

See the [recovery and migration guide](docs/admin-guide.md#helping-a-trainee-resume) for progress rules. To put the portal on a server, follow the [installation guide](Installation.md). The [operations guide](docs/operations.md) covers email delivery, backups and setting `PUBLIC_URL` so certificate QR codes work on other devices.

## Course rules

Trainees have seven days by default, starting when they begin training. A full administrator can change this for new trainees under **Training days**. The default course has **6 modules**, each with **5 segments**. Each segment includes a short slideshow, notes with optional read-aloud audio and a **16-question multiple-choice test**.

1. **Answer in any order.** Each question has four choices. Numbered boxes beside it open any unanswered question and turn green once an answer is submitted. A question that was opened and left without an answer turns red until it is answered. A submitted answer is final and cannot be reopened. Every test has a 20-minute limit. When the time runs out, the test ends and unanswered questions count as wrong. Role and experience determine which scenarios appear.
2. **Pass the segment.** Eight consecutive correct answers finish the test early. Otherwise, continue through all 16 questions and answer at least 12 correctly (75%).
3. **Learn from the result.** Each finished test shows the score, the number of wrong answers and the topics to revise. Only administrators can review the questions and answers. A failed test repeats that segment’s whole test with fresh questions where available. Earlier passes are kept.
4. **Unlock the next module.** Pass all five segments.
5. **Submit the course.** Submit the completed course, then [rate the training to unlock the PDF](#feedback-and-certificates).

![Result page after a failed test: 10 of 16 correct, with the topics to revise](docs/result.png)

| Default experience | Difficulty | Example task |
| --- | --- | --- |
| Under 2 years | Easy | Classify a workplace scenario |
| 2 to under 5 years | Medium | Choose an example that fits a principle |
| 5 years or more | Hard | Evaluate two scenarios together |

Admins can change these ranges for each role. The built-in exercises use authored scenarios and rules. No LLM or external API key is required.

<details>
<summary><strong>Full-screen exits and retakes</strong></summary>

The first full-screen exit during an assessment opens an amber illuminated **Warning 1 of 1** popup over a dimmed, blurred background. It explains that another exit will block the account and provides a button to return to the assignment. Closing the popup leaves the warning and return button on the page.

Reloading or closing the page during a test also counts as an exit. A browser crash or power cut does not.

A second exit blocks the account and ends the session. A persistent red illuminated **Account blocked** message explains that the trainee exited full-screen mode again after receiving a warning and must contact an administrator. It stays visible until the trainee chooses **Back to sign in**. The alerts respect reduced-motion preferences.

The warning applies across the training course. An admin can restore access and reset the warning. The trainee restarts the interrupted segment with the original deadline. Browser full-screen mode cannot lock the device or reliably detect tab closures.

Each built-in segment contains 32 cases. The portal uses fresh individual questions first, including reverse matching exercises. When these run short, it builds new two-part questions from eligible cases and checks the prompt against past attempts. No external service is involved. Prepare at least 16 eligible questions per profile and preferably 32 for a standalone retake. Admins receive an alert when fewer than 16 standalone questions remain.

Only one tab or device may control a test. If you close that tab, allow up to 25 seconds before resuming elsewhere.

</details>

## Learning tools

- Each default lesson has slides, longer reading for every topic and a note for the trainee’s role. The five default roles have their own notes.
- **See results** on the home page reopens the latest result after a failed test.

- Use **Bookmark segment** or **Save notes** on a lesson. Bookmarks appear on the training home page. Notes stay out of admin reports.
- Choose **Review** on a passed segment to revisit the material without opening another assessment. The countdown on Home shows the time remaining.
- Slides and uploaded audio and video resume in the same browser. **Listen** reads a segment aloud, slide by slide, and turns the slides as it goes. It continues from the same place later.
- Open **My profile → Accessibility** for larger text and reduced motion.

![Lesson notes ending with a note for the network operations role](docs/lesson.png)

## Sign-in and security

Administrators can turn on two-step sign-in in **My profile** with any authenticator app. It is required when `NODE_ENV=production`. Trainees and administrators can also use the company account once IT adds the OpenID Connect settings. The [operations guide](docs/operations.md#sign-in-options) lists both.

A session ends after 30 minutes without activity, and after 12 hours in any case. Someone in the middle of a test gets up to two more hours to finish it.

### Choosing a password

Invitations, registration, resets and **My profile** share one password box. A password needs 8 to 128 characters and no particular mix of letters, numbers or symbols, so a phrase of a few words works well. The portal refuses about 46,000 common passwords, simple changes to them such as `P@ssw0rd`, and short passwords built on the employee ID or the company name. **Use a strong password** suggests one such as `Velvet-Moth-Arcade-Tulip-9`. The [word lists](frontend/vendor/passwords/README.md) are part of the portal, and nothing is sent to another service. Passwords chosen earlier keep working.

### Security checks and maintenance

The reviewed Semgrep exception applies only to the HMAC used for authenticator codes. The access tests check six-digit results against RFC 6238 time vectors and exercise replay rejection. The 20 tracked files matched by Semgrep’s local default vendor exclusion are the two PDF.js browser bundles, fonts, licenses and vendor README under `frontend/vendor/pdfjs/`. Review these assets separately when updating PDF.js.

- The test workflow pins GitHub Actions to full commit hashes. Verify replacement commits against the upstream repositories when upgrading.
- The course editor creates slide fields with DOM methods. The server validates slide content and role notes before updating a lesson. The browser uses `html-escaper` for text in HTML templates.
- Company sign-in returns to fixed portal routes. The server checks the format of two-step tickets before including them in a redirect. Existing authenticator enrollments use RFC 6238 HMAC-SHA1. Changing the algorithm requires coordinating authenticator enrollment.
- Certificate previews use [browser-only PDF.js assets](frontend/vendor/pdfjs/README.md). Review and update these separately from npm dependencies. The portal does not require the native canvas package.

Run `npm audit`, `npm test` and `npm run test:browser` after dependency changes. To compare security findings across revisions, run the same Semgrep Code and Supply Chain policies against each commit and check the scan exclusions.

## Project layout

- `frontend/public/` contains the browser UI and static assets. `frontend/vendor/` contains the browser PDF viewer and the password word lists.
- `backend/src/` contains the Express server, application logic, SQLite utilities and tests.

Run `npm ci` and `npm start` from the repository root. Express serves the UI and the `/api` routes on the same origin. Local environment configuration and the default SQLite database stay at the repository root.

## Performance

- The dashboard batches trainee summary refreshes and Excel export reads. Analytics processes up to 20 learners per query and gives other requests a turn between batches.
- Event lists load seat counts and attendees in bulk. On startup, SQLite creates indexes for event start times and signup order if they are missing.
- Learner summaries are refreshed when SQLite records change or a new course version is published. Published course content is reused by version.
- Training attachment images load as they approach the viewport. Bookmark controls update immediately and restore their previous state if saving fails.

## Local commands

Run these from the repository root. Stop the server with **Ctrl+C** before managing sample records.

| Command | Effect |
| --- | --- |
| `npm test` | Check permissions, employee uploads, invitations, sign-in, recovery, reminders, reporting and certificate verification with temporary data. |
| `npm run test:browser` | Run the isolated browser walkthrough in Microsoft Edge. Set `BROWSER_CHANNEL=chrome` to use installed Chrome. |
| `npm run restore -- backups/daily-YYYY-MM-DD.sqlite restored.sqlite` | Verify a snapshot and restore it to a new file. Use that file as `DB_FILE` when starting the portal. |
| `npm run reset-two-step -- ADMIN` | Remove two-step sign-in for an administrator who lost the phone and the recovery codes. |
| `npm run backup` | Create and check a database snapshot. |
| `npm run demo` | Add missing sample IDs and start the portal with the `DEMO01` and `DEMO02` logins. Existing records keep their progress. |
| `npm start` | Start the portal with the current database, without adding samples. The demo logins are off. |
| `npm run seed` | Run [seed-demo.js](backend/src/seed-demo.js) without starting the server. |
| `npm run seed:clear` | Remove marked sample trainees, including edits to those records, and their associated logins and certificate records. |

The default local database gets a daily backup while the portal runs. The newest 14 daily snapshots are retained. [Read the recovery instructions](docs/operations.md) before restoring.

To reset the demo dates and progress, run `npm run seed:clear` followed by `npm run demo`. To start without samples after clearing, run `npm start`.

## How it works

| Layer | Implementation |
| --- | --- |
| Interface | HTML, CSS, JavaScript and Lucide icons in [frontend/public/](frontend/public/) |
| Server | Node.js 24 and Express in [server.js](backend/src/server.js) |
| Storage | SQLite via `node:sqlite` for progress, course versions, attachments and account settings |
| Course | [Lesson content](backend/src/course.js), [detailed reading](backend/src/lessons.js), [topics](backend/src/topics.js), [profile matching](backend/src/personalize.js) and [role settings](backend/src/role-settings.js) |
| Documents | ExcelJS for spreadsheets, PDFKit for reports and certificates, PDF.js for browser previews and QRCode for verification links |

The server listens on `127.0.0.1`. Set `PORT` to change the default port or `DB_FILE` to select another database. Sessions end on restart. Training progress, warnings and access restrictions persist.

> [!IMPORTANT]
> This is a local demo for a trusted computer. Keep `training.sqlite`, backups and `admin-password.txt` private. Review authentication, course content and company policies before using real employee data.

[PalC Networks](https://palcnetworks.com/) provided the public product descriptions, logo and homepage imagery used in the course. The sample onboarding policies and trainee records are illustrative.

## Lesson completion and repeat attempts

Before starting a new assessment, trainees must select **I have completed this lesson**, or finish the slide sequence and choose **Go to assignment**. The server records that confirmation for the current segment and rejects assessment starts without it. An existing assessment can be resumed. A retake of the same segment does not ask for the confirmation again. Confirmation records the trainee's declaration of completion and does not measure comprehension or time spent reading.

The assessment instructions include **Back to lesson**. If an assessment start is rejected because confirmation is missing, the portal returns the trainee to the lesson and displays the reason.

The browser tests cover the first-exit warning popup, returning to the assignment, and the second-exit blocked message.

Retakes prefer unused eligible questions, then unused combinations. When those are exhausted, previously used eligible questions fill the remaining places. Each test still contains 16 distinct questions with shuffled options. Repetition therefore never blocks another retake, provided the segment contains at least 16 eligible distinct questions for the trainee's profile. Administrators must supply that minimum when authoring a course.

GitHub runs the 55 backend tests and the seven browser tests on every push and pull request. See [test.yml](.github/workflows/test.yml). Firefox and Safari have not been verified.


### Presentation material and POSH training

PowerPoint uploads are converted into slide images for viewing inside the lesson. On Ubuntu install the conversion tools with `sudo apt install libreoffice-impress python3-fitz`. On Windows install Microsoft PowerPoint. A presentation can contain up to 40 slides and must meet the existing upload limits. Its text replaces the selected segment's reading material and clears the old question bank. Add matching questions and publish the reviewed draft.

The trainee material viewer provides slide navigation without a download button. The API refuses trainee requests for original PowerPoint, Word and text attachments and explicit material downloads. PDFs render inside the lesson. Displayed content can still be captured by a browser.

The supplied 2027 PalC POSH presentation has a prepared five-segment curriculum with 32 questions per segment. IC contact details are explicitly pending. To import it into the first module of a local draft, run the following from the repository root. The command creates a database backup and preserves other modules and existing course versions.

```powershell
node --env-file=.env backend/src/import-posh.js "C:/path/PalC_POSH_Awareness_Training_2027.pptx"
```

Review it in **Course editor > Preview**, then publish. Existing enrolled trainees continue with their assigned version until an administrator uses the existing course migration controls.


### Import training material

In Course editor, choose Import training module to create a new five-segment draft from a PowerPoint, PDF or text file. Video and audio imports require a transcript. PDF text extraction requires Python with PyMuPDF installed. On Ubuntu install the conversion tools with `sudo apt install libreoffice-impress python3-fitz`. On Windows install Microsoft PowerPoint. Scanned PDFs need searchable text.

The importer generates questions from the supplied text using local sentence extraction. Review the questions and answer keys before publishing. Material needs enough distinct facts to provide at least 16 questions per segment. The existing POSH draft contains 160 questions with topic-specific answer choices.


### Load the prepared training modules in a fresh clone

The repository includes POSH, Information Security and three Data Privacy modules with lesson notes, question banks and 140 slide images. After starting the portal once to create its database, stop it and run `npm run content:install` from the repository root. Start the portal again and open **Admin → Course editor**. The starter sequence is POSH, Information Security, then the three privacy modules. Each privacy segment has six slides and 32 eligible questions per difficulty. The command keeps existing trainees and other modules, creates a database backup and can be repeated safely. Review the draft before publishing.
