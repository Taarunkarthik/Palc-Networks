# 7. Build plan and tasks

[API and integrations](06-api-and-integrations.md) · Next: [Testing, security and deployment](08-testing-security-deployment.md)

**[ASSUMPTION A8]** Built work is shown as done, followed by what is needed before real employees use the portal. New features are optional.

| Milestone | Status |
| --- | --- |
| [1. Data model](#milestone-1-data-model) | Done |
| [2. API](#milestone-2-api) | Done |
| [3. Interface](#milestone-3-interface) | Done |
| [4. Polish and safety](#milestone-4-polish-and-safety) | Done |
| [5. Ready for real employees](#milestone-5-ready-for-real-employees) | **Next** |
| [6. Pilot and launch](#milestone-6-pilot-and-launch) | Not started |

## Milestone 1: Data model

- [x] Learner records, accounts and administrators
- [x] Course versions, drafts and files
- [x] Certificates and verification
- [x] Notifications, activity log and Trash
- [x] Events and registrations
- [x] Triggers that follow a changed or removed employee ID
- [x] Daily snapshots and restore (F15)

## Milestone 2: API

- [x] Sign-in, recovery, two-step and company sign-in (F3)
- [x] Employee upload, invitations and self-registration (F1, F2)
- [x] Lessons, puzzles, results and retakes (F4, F5, F7)
- [x] Full-screen rule and restoring access (F6)
- [x] Deadlines and reminders (F8)
- [x] Feedback and certificates (F9)
- [x] Course editor, trainee support, analytics and exports (F10 to F12)
- [x] Events and administrator access (F13, F14)

## Milestone 3: Interface

- [x] Sign-in, invitation and registration screens
- [x] Trainee portal: Training, Modules, Calendar and Certificate
- [x] Full-screen puzzle, warning and result screens
- [x] Admin dashboard, trainee report and analytics
- [x] Course editor with preview and practice
- [x] Light and dark mode, and phone layouts

## Milestone 4: Polish and safety

- [x] Answers survive a lost connection
- [x] Larger text and reduced motion
- [x] 50 backend tests and 5 browser tests, run by GitHub on every push
- [x] One password box with hints and suggested passwords, and common passwords refused
- [x] Security audit of 18 points, with all four findings fixed
- [x] Longer waits after wrong passwords, and the same reply time for real and unknown IDs
- [x] Load test with up to 1,000 trainees
- [x] Main steps checked in Firefox on Linux
- [x] A whole office can accept invitations or register through one network address
- [x] Administrator and operations guides

## Milestone 5: Ready for real employees

### Decisions and content from PalC

- [ ] Have the right teams review all 30 lessons and their questions. The detailed reading is still a draft.
- [ ] Add real training videos or documents where needed.
- [ ] Replace the example workplace rules with PalC's own.
- [ ] Decide how long to keep training records, phone numbers and the activity log.
- [ ] Decide whether a public certificate check may show the person's name.
- [ ] Name the owner administrator and a backup person.

### Set-up by IT

- [ ] Provide the Linux server and public address. ([Steps](08-testing-security-deployment.md#deployment-steps))
- [ ] **Choose the mail service.** Microsoft 365 needs special care. ([Why](02-architecture-and-data.md#choosing-the-mail-service))
- [ ] Set up the sender address and domain records (SPF and DKIM).
- [ ] Provide a sample of the real employee file, with made-up people, and test the upload.
- [ ] Decide on company sign-in. If yes, provide the details and test with the real provider.
- [ ] Set up copies of backups on another machine, and practise a restore.

### Small fixes in the code

- [x] Hide **Events** from report viewers and team managers, who cannot open it.
- [ ] Raise the limit on password-reset and email-verification requests for a shared office address. It now allows about 20 people in 10 minutes.
- [ ] Check the company sign-in limit of 30 a minute for each address against the office size.
- [x] Send registration codes without making the page wait for the email, so the reply time does not show which IDs can register.

### Documents to correct

- [ ] `docs/design.md` and `docs/hld.md` say a failed test restarts the module. It repeats the segment.
- [ ] `docs/design.md` says 12 of 16 is a 70% pass mark. It is 75%.
- [ ] `docs/hld.md`, and the PDF made from it, still describe commit `6c28fd9`.
- [ ] `README.md` says there are 32 backend tests and that Firefox has not been checked.
- [ ] The video and slides do not show self-registration or events.

### Checks still to do

- [ ] Real email delivery, including spam folders
- [ ] Safari, and Firefox on Windows
- [ ] Read-aloud sound and video lessons on PalC laptops
- [ ] An independent security review

## Milestone 6: Pilot and launch

**[ASSUMPTION A9]** The pilot lasts one week, with 10 to 20 employees from different roles.

- [ ] Complete the [launch checklist](08-testing-security-deployment.md#launch-checklist).
- [ ] Invite the pilot group and tell them who to contact.
- [ ] Look at failure rates, missed questions and feedback each day.
- [ ] Fix unclear lessons and questions, then publish a new version.
- [ ] Invite everyone else in groups that fit the mail service's daily limit.
- [ ] Compare the result with the [success metric](01-prd.md#success-metric) after three months.

## Optional later features

Not needed for launch. Listed in suggested order.

1. **Final exam** covering all modules. PalC would need to set the pass mark, the number of tries and what happens after a fail.
2. **Regular employee updates** that disable people who left.
3. **Calendar invitations** by email for events.
4. **Yearly refresher** course and certificate expiry dates.
5. **Email through OAuth**, for Microsoft 365.

## Cut list

If time runs short, drop from the top.

1. All optional later features
2. New video and slides
3. Company sign-in. Passwords already work.
4. Employee directory connection. Uploading a file does the same job.
5. Safari support. Name the supported browsers in the invitation instead.

**Never cut:** lesson review, real email testing, HTTPS, two-step sign-in for administrators, a tested restore, or the pilot.
