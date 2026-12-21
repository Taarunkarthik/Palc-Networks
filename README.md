# Palc Networks training portal

Run locally with Node.js 24 and npm. From the repository directory run `npm ci`, then `npm start`. Open http://127.0.0.1:3180 in a browser with full-screen support. The server listens on loopback. Set PORT to change the port or DB_FILE to select another SQLite file.

## Demo accounts

Choose DEMO01 or DEMO02 for a trainee, or ADMIN to review attempts. All three use the password `demo`. These sample identities are deliberately available on the login screen. Keep this build local until employee authentication and administrator permissions are configured. Sessions live in memory. Restarting the server signs everyone out and preserves progress in training.sqlite.

## Course

- Enrollment starts a seven-day clock. The profile controls the scenario context. Three years is the example cutoff for a lead scenario. Both tracks share questions and standards.
- Six modules have short introductory slides, two lessons each, optional speech playback and one 16-tile puzzle per lesson. The slideshow runs in the browser for about 20 seconds and can be paused.
- Eight consecutive correct answers end the assessment early. Otherwise the learner must get at least 12 of 16. A failed assessment restarts the module. An interrupted assessment requires a new attempt at that segment.
- Browser full-screen exit events prompt two warnings, then sign-out. Browser events cannot enforce a device lock or reliably capture closing a tab.
- Each segment contains 32 sample cases. Two complete attempts exhaust the bank. The admin dashboard flags a shortage when another attempt is requested. Extend each topic with equal numbers of new cases in course.js. Append cases in place to preserve existing IDs.
- After the last module, submit training to receive a sample PDF. The ID can be checked against the admin record.
- Admin reporting is read-only. Company content, branding, user provisioning, password policy and question approval workflows are pending.

## Files

- server.js handles login, progress, scoring, admin records and certificates.
- course.js defines the syllabus and question material. Keep this file outside the static directory.
- public/ contains the browser interface, module introductions and artwork.

