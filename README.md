# PalC Networks training portal

Use Node.js 24. Run `npm ci`, then `npm start` in this directory and visit http://127.0.0.1:3180. The app listens on loopback. Set PORT to change the port or DB_FILE to select another SQLite file.

## Local accounts

- DEMO01 and DEMO02 use the password `demo`.
- ADMIN uses ADMIN_PASSWORD if set. Otherwise the first start generates a private password in admin-password.txt beside server.js. This file and SQLite records are excluded from Git and from the public directory. The local demo is for use on a trusted computer.
- The admin dashboard has Overview, Trainees, Account access and Certificates views. Click a trainee to see answers, attempts and events. Use Account access → Unblock to clear a restriction. Refresh to retrieve new activity.
- Sessions end on restart. Training progress, warnings and blocks persist in SQLite.

## Course

Enrollment starts a seven-day clock. The selected role and experience affect scenario context, with a sample cutoff of three years for lead scenarios. All roles share the same objectives.

Each of six modules has five required segments. Each has four slides, read-aloud notes and a 16-tile assignment. Eight consecutive correct answers end the assignment early. Otherwise 12 of 16 pass. A failed assignment restarts the module.

The first browser full-screen exit during any assignment uses the account's warning. The second interrupts the assignment, signs out all sessions and blocks the account. An admin can restore access and reset the warning. A new attempt starts at the interrupted segment. The deadline remains unchanged. Browsers cannot enforce a device lock or reliably report a tab closure.

Each segment contains 32 cases. After two standard attempts, matching questions use those examples in reverse for two further attempts. If a segment runs out, the dashboard flags the shortage. Append cases to all four topics, preserving their order so earlier IDs remain valid.

After the last assignment the trainee submits the course and receives a sample PDF. The admin can check its certificate ID.

## Sources and files

- [PalC Networks](https://palcnetworks.com/) supplied the public product and service descriptions, white logo and four homepage slider images. The onboarding examples and demo policies are illustrative pending company review.
- server.js handles authentication, scoring, restrictions, reporting and PDF certificates.
- course.js and topics.js contain lesson data and exercises. Keep these files outside public/.
- public/ contains the browser interface. Employee provisioning and the final company login policy are pending.
