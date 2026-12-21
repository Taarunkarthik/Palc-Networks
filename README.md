# PalC Networks training portal

Use Node.js 24. Run `npm ci`, then `npm start` in this directory and visit http://127.0.0.1:3180. The app listens on loopback. Set PORT to change the port or DB_FILE to select another SQLite file.

## Local accounts

- DEMO01 and DEMO02 initially use the password `demo`.
- ADMIN initially uses ADMIN_PASSWORD if set. Otherwise the first start generates a private password in admin-password.txt beside server.js. This file and SQLite records are excluded from Git and from the public directory. The local demo is for use on a trusted computer.
- The admin dashboard has Overview, Trainees, Account access and Certificates views. Click a trainee to see answers, attempts and events. Use Account access → Unblock to clear a restriction. Refresh to retrieve new activity.
- Sessions end on restart. Training progress, warnings and blocks persist in SQLite.

## Course

Enrollment starts a seven-day clock. The built-in questions use role-specific workplace examples. By default, under 2 years, trainees classify individual cases. From 2 to under 5 years, they also select examples that match a principle. From 5 years, they also evaluate pairs of cases. All roles share the same objectives and passing rules.

Each of six modules has five required segments. Each has four slides, read-aloud notes and a 16-tile assignment. Eight consecutive correct answers end the assignment early. Otherwise 12 of 16 pass. A failed assignment restarts the module.

The first browser full-screen exit during any assignment uses the account's warning. The second interrupts the assignment, signs out all sessions and blocks the account. An admin can restore access and reset the warning. A new attempt starts at the interrupted segment. The deadline remains unchanged. Browsers cannot enforce a device lock or reliably report a tab closure.

Each segment contains 32 cases. After two standard attempts, matching questions use those examples in reverse for two further attempts. If a segment runs out, the dashboard flags the shortage. Append cases to all four topics, preserving their order so earlier IDs remain valid.

After the last assignment the trainee submits the course and receives a PDF certificate. Four designs rotate in order of issue. Each certificate keeps its design on repeat downloads. Admins can download a copy from the completed trainee’s report. The 100% seal indicates completion, independent of marks.

## Sources and files

- [PalC Networks](https://palcnetworks.com/) supplied the public product and service descriptions, white logo and four homepage slider images. The onboarding examples and demo policies are illustrative pending company review.
- server.js handles authentication, scoring, restrictions, reporting and PDF certificates.
- course.js and topics.js contain lesson data and exercises. Keep these files outside public/.
- public/ contains the browser interface. Employee provisioning and the final company login policy are pending.
## Managing trainees

In Overview or Trainees, use Add trainee or Import Excel. The import dialog includes an .xlsx template. Put Employee ID, Name, Role and Years of experience on the first sheet, using text for IDs that start with zero. Imports accept up to 1,000 rows and 5 MB. Check the preview before importing. Duplicate IDs and invalid rows stop the entire batch.

IDs use uppercase letters, digits, periods, underscores, @ or hyphens and start with a letter or digit. Enter 0 to 80 years, including fractional years. Roles outside the sample list use generic scenarios.

After creation save the generated passwords from the one-time display. Each password works until the trainee changes it or an administrator resets it. Passwords are excluded from reports. The seven-day deadline starts when the trainee chooses Begin training.

Open a trainee report to edit the profile, reset their password or remove the account. Editing preserves past attempts and signs out active sessions. Removing permanently deletes the account, its training history and certificate record after confirmation.
## Course editor

Sign in as ADMIN and select Course editor. Add or rename a module, then select a segment to edit slides and notes, attach learning material or replace its questions. Removing a module removes its segments from the draft. Save edits as you go. Discard draft restores the published version.

- Files up to 25 MB each are stored in SQLite. PDF, MP4, MP3, PNG and JPEG display inside the lesson. PPTX, DOCX and TXT are downloadable. Slide text provides the read-aloud transcript.
- Download the Excel template from the assignment section. In the first sheet use Question, Option A, Option B, Option C, Option D, Correct answer (single letter A–D), and optionally Role, Min years, Max years and Difficulty. Role matches the trainee's role without regard to case. Both year boundaries are inclusive. Blank filters apply to all trainees. Preview the workbook before confirming the replacement. Each segment accepts 16–2,000 rows in one .xlsx file up to 5 MB.
- Plan at least 16 eligible questions per attempt, or 32 for two full attempts. A shortage for a specific profile stops the attempt and flags the trainee. Published custom banks are fixed for a trainee's course version.
- Publish course applies the draft to future starts, including provisioned accounts that have not yet begun. Existing trainees keep their original course, files and scoring history. The dashboard compares completion by module ID. Reports and exports use each trainee's version.
- Back up the SQLite database with its course versions and attachments. Version 1 contains the initial six modules. The original sample question generators use course.js and topics.js.
### Individual questions

Select a segment in Course editor and choose Manage questions to search the bank, expand answers, edit or remove a question. Add question works even in an empty segment. Each question has four choices, a correct answer and optional role and experience limits. Changes save to the draft. Publish course when ready.

Editing a sample bank turns its 32 base questions into a custom bank. The automatic reverse exercises apply only to untouched sample banks. Excel uploads still replace the entire selected bank. Include enough matching questions for all intended attempts.
### Preview before publishing

In Course editor, select Preview module to open its first lesson and use the segment list to jump between lessons. Preview segment opens the selected lesson directly. Try puzzle opens the practice profile form. Choose the role and experience level before starting the full-screen puzzle. It uses the selected draft, the same question filtering and grading as live assignments, and displays the answers for review afterwards.

Practice uses one temporary attempt per admin session. Each new practice run draws a fresh selection without retaining earlier runs. The second full-screen exit ends practice only. No learner record, restriction, certificate, or publication is created.

### Roles & difficulty

From Overview or Trainees, open Roles & difficulty. Create or rename roles and assign Easy, Medium or Hard to each experience range. Each start year is inclusive and the next start year ends the previous range. Changes apply to the next puzzle. Renames update assigned trainees and retain earlier question tags. Remove hides the role from new assignments and Restore makes it available again.

For custom banks, set Difficulty in the editor or Excel. A blank value works at all levels. Provide at least 16 matching questions per profile and use Try puzzle to check coverage before publishing.

### Profile matching

The five default roles have tailored work examples. Other roles use their title in general workplace scenarios. Admin-written questions use the entered role and inclusive year limits. The selector prioritises matching role and experience filters over unrestricted questions and shuffles within equal priorities. Add {role}, {years}, {task}, {team}, {tool} or {project} to question text in the editor or workbook for profile substitutions. Choices and answer keys stay as written. An existing assignment keeps the questions it started with.

### Certificate preview

In Certificates, select Preview beside a completed trainee or use Preview certificate in the trainee report. Choose a thumbnail to see that trainee’s PDF. Close to discard changes or select Save template to update future downloads for that certificate. Previously downloaded copies stay unchanged. Download saved PDF always uses the saved template.

### Account menu

Select the top-right avatar to view your profile, change your password or log out. Changing a password requires the current password and a new one of 8–128 characters. Other sessions for that account are signed out. Changes are stored as salted scrypt hashes in SQLite and persist across restarts. For ADMIN the saved password takes precedence over the initial environment variable or password file. The file is never updated with the new password.
