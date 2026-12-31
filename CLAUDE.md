# Instructions for AI agents

Rules for any AI tool or developer working on this repository. This is a copy of `project-explanation/03-ai-agent-instructions.md`, placed here so AI tools read it at the start of each session. **When you change one, change both.** Only the links differ.

## Project summary

The PalC Networks Training Portal is an onboarding course, seven days by default, with role-based lessons, full-screen multiple-choice tests, reports and PDF certificates. It is one Node.js 24 process with Express 5, a SQLite file and a plain JavaScript frontend. It is working software, so **change it carefully and do not rewrite it**.

Read the document that matches the task:

- What it does and why: [01-prd.md](project-explanation/01-prd.md)
- Modules, tables and performance: [02-architecture-and-data.md](project-explanation/02-architecture-and-data.md)
- Colours and components: [04-design-system.md](project-explanation/04-design-system.md)
- Screens and edge cases: [05-user-flows-and-screens.md](project-explanation/05-user-flows-and-screens.md)
- Endpoints, limits and settings: [06-api-and-integrations.md](project-explanation/06-api-and-integrations.md)
- What is left to do: [07-build-plan-and-tasks.md](project-explanation/07-build-plan-and-tasks.md)
- Tests, security and deployment: [08-testing-security-deployment.md](project-explanation/08-testing-security-deployment.md)

If a document and the code disagree, the code is right. Tell the person and correct the document.

## Folder structure

```text
backend/src/          Express server, all logic, command-line tools and *.test.js files
frontend/public/      Pages, styles, scripts and images, served as they are
frontend/vendor/      PDF.js and the password word lists. Do not edit them by hand.
deploy/               Example Apache, Caddy and systemd files
Dockerfile            The portal as a Docker image, run by docker-compose.yml. Optional.
docs/                 README images, administrator, operations and older design guides
project-explanation/  These eight documents
.github/workflows/    Tests that run on every push and pull request
```

These are created locally, ignored by Git, and must stay private: `training.sqlite`, `admin-password.txt`, `backups/`, `local-mail/` and `.env`.

## Commands

Run them from the project root.

| Task | Command |
| --- | --- |
| Install | `npm ci` |
| Run with sample people and demo logins | `npm run demo` |
| Run with the current database | `npm start` |
| Backend tests | `npm test` |
| Browser tests, in Edge | `npm run test:browser` |
| Browser tests, in Chrome | Set `BROWSER_CHANNEL=chrome`, then `npm run test:browser` |
| Check dependencies | `npm audit --audit-level=high` |
| Back up | `npm run backup` |
| Restore into a new file | `npm run restore -- <snapshot> <new-file>` |

There is **no build step** and no lint command. The portal opens at `http://127.0.0.1:3180`.

## Coding conventions

**Everywhere**

- Two spaces, double quotes and semicolons.
- Small functions and plain names. Comments explain why, in a full sentence.
- Match the file you are in. Do not reformat lines you are not changing.

**Backend**

- ES modules. A module usually exports one function that receives what it needs, such as `events(db)`, and creates its own tables.
- Always use prepared statements with `?`. Never build SQL from user input.
- Wrap changes to several rows in `BEGIN IMMEDIATE`, `COMMIT` and `ROLLBACK`.
- Reply to errors with `fail("Plain sentence.", status)`. In a `catch`, use `publicMessage(e)` from `errors.js`, not `e.message`. Never send a stack trace or file path.
- Store times as milliseconds. Certificates and exports use India time (`Asia/Kolkata`).
- A new table linked to a trainee needs triggers for **deletion and a changed employee ID**. Copy the pattern in `events.js`.

**Frontend**

- The scripts are ordinary files that share global names. Load order is set in `index.html`. Check that a new global name is unused.
- Call the server through `api()` or `request()`, never `fetch` directly, unless you need a file.
- Put every piece of user or database text through `esc()` before it goes into HTML.
- Build pages with `shell()`, dialogs with `managementDialog()` or `featureForm()`, and buttons with `btn()`.

## Hard rules

1. **Ask before adding, removing or upgrading a dependency.**
2. **Ask before changing a course rule:** the pass mark (12 of 16, or 8 in a row), the 20-minute test limit, the default of seven days, repeating only the failed segment, or one warning then a block.
3. **Never commit secrets or real employee data.** The repository is public. Write setting names only, never values.
4. **Never run tests or experiments on a real database.** Tests create their own temporary one.
5. **Check permissions on the server.** Hiding a button is not protection. A new endpoint needs a decision for each access level in `permitted()` in `records.js`.
6. **Never send correct answers to a trainee,** during or after a test. Trainees see the score and topics to revise. Only administrators can review the answers.
7. **Never change a published course version.** Changes go through the draft.
8. **Keep old databases working.** Add tables or columns safely at start-up. Do not rename or drop them without a tested migration and a backup.
9. **Do not weaken a security control** to make something work. This covers request limits, file checks, security headers and two-step sign-in.
10. **Do not skip or delete a failing test** to get a pass.
11. **Do not push, merge or deploy** unless the person asks. Stage files by name, never with `git add -A`.

## Working method

1. Read the code involved before proposing a change.
2. Make the smallest change that solves the problem.
3. For a bug, write a test that fails first, then fix it.
4. Run the affected tests while working, then the full suite once at the end.
5. Report what changed, what was tested and what was not.

## Definition of done

- [ ] The change does what was asked and nothing extra.
- [ ] `npm test` passes, and `npm run test:browser` passes if the interface changed.
- [ ] New behaviour has a test, including one case that should be refused.
- [ ] Each access level can do only what it should.
- [ ] Empty, loading and error states work in both light and dark mode, and at phone width.
- [ ] No secrets, personal data or leftover debug output.
- [ ] The matching document here, and the guides in `docs/`, are up to date.
