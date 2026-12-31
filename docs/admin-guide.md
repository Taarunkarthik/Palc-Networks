# Administrator guide

[Return to the portal overview](../README.md) · [Run the demo](../README.md#run-the-demo)

## Daily administration

- **Administrators** is available to the original `ADMIN` account. Create a named login for each administrator and save the generated password from the one-time display. Choose **Full administrator**, **Course editor only**, **Report viewer only** or **Team manager (own trainees only)**. Editors manage and preview course content without trainee reports. Viewers can read and export reports and certificates without changing them. Changing access ends that administrator’s sessions. Only the owner can create administrators, disable or enable them, and reset their passwords. Disabling an account or resetting a password closes that account’s sessions.
- **Notifications** opens the bell inbox for the signed-in account. Opening it marks the displayed updates and earlier entries as read. Admins receive notices for training completions, blocked accounts, question shortages, certificate changes and feedback. Trainees receive deadline, access and enrollment updates. When a deadline passes, administrators get one notice and one email listing the overdue trainees. Emails go to administrators with a verified address.
- In **Trainees**, select individual checkboxes or **Select filtered**. Choose **Manage selected** to review all selected people, including those hidden by a later filter. Apply an extension, restore blocked accounts, change roles or remove trainees. Review the names before entering `REMOVE` to move those accounts to Trash. If anyone is ineligible, the whole batch stays unchanged.
- Under **Certificates**, open a trainee’s report to revoke a certificate. The old QR lookup stops validating and the download disappears. Reissuing creates a fresh ID while keeping the original completion date. Copies already saved on another device cannot be recalled.

## Team managers

A team manager sees the dashboard, reports and exports for assigned trainees only, and cannot change them or open the activity log. Create the account under **Administrators**, then pick the manager in **Add trainee** or **Edit trainee**. To assign several people at once, select them in **Trainees**, choose **Manage selected** and set the manager. An uploaded employee list can include the manager’s administrator ID in a **Manager ID** column.

## Two-step sign-in

Open **My profile** from the account menu and choose **Set up two-step sign-in**. Scan the code with an authenticator app, enter the six digits and store the eight recovery codes somewhere safe. Each recovery code works once. If an administrator loses the phone, **ADMIN** can reset it under **Administrators**. If ADMIN loses both the phone and the codes, run `npm run reset-two-step -- ADMIN` on the server.

## Helping a trainee resume

**Add questions** in a trainee report keeps the original course and progress. It targets the current segment between attempts. Upload a question workbook in the editor format, or leave it blank to pull new custom questions from the same segment in the latest published version. The portal checks profile eligibility, repeats and the remaining pool before saving. For an exhausted segment, provide at least 16 fresh eligible questions.

**Migrate course** appears for unfinished enrollments on an older version. Finish an active test first. Review the number of retained passes, removed passes and outstanding segments before confirming. Matching segment IDs keep their passes, including renamed segments. Recreating a deleted segment assigns a new ID. The trainee resumes at the first incomplete segment and skips previously passed work. The deadline stays unchanged. The report archives attempts for removed segments. Completed training records remain on their original version.

**Deadlines and connections** update in the open portal about every five seconds. When time expires, the assessment pauses without a full-screen strike. Extend the deadline in the report to unlock it again. During a connection loss, stay in full screen and keep the same tab open. The browser queues unconfirmed submissions for that tab and checks the saved attempt on reconnect. Closing the tab can lose unconfirmed work. Confirmed answers persist on the server.

**Inactivity** signs users out after 30 minutes by default. Change `IDLE_MINUTES` in the server environment to adjust the timeout. Connected full-screen tests and admin practice sessions remain active. If a prolonged outage ends a session, sign back in using the same tab.

## Managing trainees

In Overview or Trainees, use **Add trainee** for one person or **Upload employee list** for everyone.

**Upload employee list** accepts an Excel (.xlsx), CSV or SQLite file of up to 20 MB and 5,000 people. **There is no review step. Accounts are created and emails are sent as soon as you upload**, so remove people who have left or don't need training first. An Excel file can hold up to 30 MB once opened, and a database that takes longer than 10 seconds to read is refused.

- **Columns.** Only an employee ID is required. The portal recognises common headings, such as Employee ID, Emp Code or Staff No. for IDs and Email, Official Email or Work Mail for addresses, in any order. It also uses names, roles, years of experience and a manager's administrator ID when they are present. The result shows which ID and email columns were used. The dialog includes an Excel template. Format IDs as text to keep leading zeros.
- **Missing details.** People without a usable name, role or experience in the file enter it when they first sign in. Question difficulty depends on experience, so include it if you don't want people to enter their own.
- **People without an email address.** Save their generated passwords from the result. They are shown once.
- **Mistakes.** Rows with an invalid or duplicate ID or an invalid email address are skipped and listed. Everyone else is still added.
- **Uploading again.** People who already have accounts are not added twice, and their details and progress stay the same. Anyone who still needs a password gets a new link if the last email failed, the portal restarted before sending it, the link expired or the address changed. People with no email before get their first link.

IDs use uppercase letters, digits, periods, underscores, @ or hyphens and start with a letter or digit. Enter 0 to 80 years, including fractional years. Roles outside the sample list use generic scenarios. A manager listed by name, or without an administrator account, is ignored in an uploaded list.

Trainees with an email address receive a link to choose their own password. It works once and expires after seven days. Choose **Resend invitation** in the trainee report to send a new one, which cancels the old link. For everyone else, save the generated passwords from the one-time display after creation. Each password works until the trainee changes it or an administrator resets it. A reset also ends the wait after too many wrong passwords. Passwords are excluded from reports. The deadline starts when the trainee chooses Begin training.

**Training days** sets how long new trainees get to finish: 7 days by default, or any whole number from 1 to 365. Only full administrators can change it, and each change appears in the activity log. It applies to everyone who has not started yet. People already in training keep their deadline, so extend theirs from the report or with **Manage selected**. The number does not follow the length of the course, so review it after adding modules. One slide in the built-in first lesson, Training dashboard, still mentions a seven-day deadline. Edit it in the course editor if you choose another number.

Open a trainee report to edit the profile, reset their password or remove the account. Editing preserves past attempts and signs out active sessions. Removing a trainee deactivates access and moves the record into Trash. Select **Restore** to recover progress and issue a new password. The employee ID must be free. A previously issued certificate can validate again after restoration.

## Course editor

**Compare versions** shows additions, removals, moves and edits between two published versions or the current draft. **Course trash** recovers individually removed modules, segments and questions. Restore parents before children. Discarding a draft and replacing a whole workbook are separate operations.

Module, segment and question forms retain unsaved edits in the current tab for the same draft revision. Reopen the same form to recover them. Save to the shared draft before closing the tab or switching revisions. **Discard local edits** clears the form copy.

Sign in as ADMIN and select Course editor. Add or rename a module, then select a segment to edit slides, detailed reading and role notes, attach learning material or replace its questions. Removing a module removes its segments from the draft. Save edits as you go. Discard draft restores the published version.

- Files up to 25 MB each are stored in SQLite. The contents must match the file type. PDF, MP4, MP3, PNG and JPEG display inside the lesson. PPTX, DOCX and TXT are downloadable. **Listen** reads each slide and then its notes. The prepared lessons have recordings in `backend/content/narration`. A slide, note or role note that you add or edit has none, so a voice on the trainee's own device reads it.
- Download the Excel template from the assignment section. In the first sheet use Question, Option A, Option B, Option C, Option D, Correct answer (single letter A–D), and optionally Role, Min years, Max years, Difficulty and Topic. Topic names appear under **Topics to revise** on the trainee’s result page. Role matches the trainee's role without regard to case. Both year boundaries are inclusive. Blank filters apply to all trainees. Preview the workbook before confirming the replacement. Each segment accepts 16–2,000 rows in one .xlsx file up to 5 MB.
- Plan at least 16 eligible questions per attempt, or 32 for two full attempts. The portal warns about low coverage and uses paired questions if standalone questions run out. Fewer than 16 eligible source questions can still block an assignment. Use Add questions in a trainee report to supplement an existing enrollment.
- Publish course applies the draft to future starts, including provisioned accounts that have not yet begun. Existing trainees keep their original course, files and scoring history. The dashboard compares completion by module ID. Reports and exports use each trainee's version.
- The detailed reading supplied with the default course is a draft. Have the relevant team review it before real use.
- Back up the SQLite database with its course versions and attachments. Version 1 contains the initial six modules. The original sample question generators use course.js and topics.js.

### Individual questions

Select a segment in Course editor and choose Manage questions to search the bank, expand answers, edit or remove a question. Add question works even in an empty segment. Each question has four choices, a correct answer and optional role and experience limits. Changes save to the draft. Publish course when ready.

Editing a sample bank turns its 32 base questions into a custom bank. The automatic reverse exercises apply only to untouched sample banks. Excel uploads still replace the entire selected bank. Include enough matching questions for all intended attempts.

### Preview before publishing

In Course editor, select Preview module to open its first lesson and use the segment list to jump between lessons. Preview segment opens the selected lesson directly. Try test opens the practice profile form. Choose the role and experience level before starting the full-screen test. It uses the selected draft, the same question filtering and grading as live assignments, and displays the answers for review afterwards.

Practice uses one temporary attempt per admin session. Each new practice run draws a fresh selection without retaining earlier runs. The second full-screen exit ends practice only. No learner record, restriction, certificate, or publication is created.


### Roles & difficulty

From Overview or Trainees, open Roles & difficulty. Create or rename roles and assign Easy, Medium or Hard to each experience range. Each start year is inclusive and the next start year ends the previous range. Changes apply to the next test. Renames update assigned trainees and retain earlier question tags. Remove hides the role from new assignments and Restore makes it available again.

For custom banks, set Difficulty in the editor or Excel. A blank value works at all levels. Provide at least 16 matching questions per profile and use Try test to check coverage before publishing.


### Profile matching

The five default roles have tailored work examples. Other roles use their title in general workplace scenarios. Admin-written questions use the entered role and inclusive year limits. The selector prioritises matching role and experience filters over unrestricted questions and shuffles within equal priorities. Add {role}, {years}, {task}, {team}, {tool} or {project} to question text in the editor or workbook for profile substitutions. Choices and answer keys stay as written. An existing assignment keeps the questions it started with.


### Certificate preview

In Certificates, select Preview beside a completed trainee or use Preview certificate in the trainee report. Every trainee uses the same cream-and-gold design. Select Download PDF to save a copy. Earlier downloads stay unchanged. Admin previews and downloads remain available while trainee feedback is pending.


### Account menu

Select the top-right avatar to view your profile, change your password or log out. Changing a password requires the current password and a new one of 8–128 characters that is not a common password or based on the employee ID or company name. Other sessions for that account are signed out. Changes are stored as salted scrypt hashes in SQLite and persist across restarts. For ADMIN the saved password takes precedence over the initial environment variable or password file. The file is never updated with the new password.


### Presentation material and POSH training

PowerPoint uploads are converted into slide images for viewing inside the lesson. Conversion currently requires Windows and Microsoft PowerPoint on the server. A presentation can contain up to 40 slides and must meet the existing upload limits. Its text replaces the selected segment's reading material and clears the old question bank. Add matching questions and publish the reviewed draft.

The trainee material viewer provides slide navigation without a download button. The API refuses trainee requests for original PowerPoint, Word and text attachments and explicit material downloads. PDFs render inside the lesson. Displayed content can still be captured by a browser.

The supplied 2027 PalC POSH presentation has a prepared five-segment curriculum with 32 questions per segment. IC contact details are explicitly pending. To import it into the first module of a local draft, run the following from the repository root. The command creates a database backup and preserves other modules and existing course versions.

```powershell
node --env-file=.env backend/src/import-posh.js "C:/path/PalC_POSH_Awareness_Training_2027.pptx"
```

Review it in **Course editor > Preview**, then publish. Existing enrolled trainees continue with their assigned version until an administrator uses the existing course migration controls.

## Test time limit

After a test, a trainee sees the score, the number of wrong answers and the topics to revise. They never see the questions again or the correct answers. To review those, open the trainee report and expand a segment under **Module progress**.

Every assignment has a 20-minute limit, including practice tests. The clock starts with the first full-screen start and does not stop for a reload, a full-screen warning or a closed tab. When it reaches zero, the portal ends the test. Unanswered questions count as wrong, so the trainee passes only with 12 correct answers already submitted. The trainee report shows “Time ran out” and the number of unanswered questions. A failed test can be retaken in the usual way.
