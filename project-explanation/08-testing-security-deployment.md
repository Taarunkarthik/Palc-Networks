# 8. Testing, security and deployment

[Build plan](07-build-plan-and-tasks.md) · Back to [Product requirements](01-prd.md)

This page is the overview. The [operations guide](../docs/operations.md) has the detailed instructions for IT.

## Testing plan

### Automatic tests

GitHub runs these on every push and pull request, along with a check for known dependency problems.

| Command | Covers |
| --- | --- |
| `npm test` (54 tests) | Accounts, sign-in limits, permissions, tests and retakes, deadlines, email, uploads, certificates, exports, events, security limits, SQL injection and restore |
| `npm run test:browser` (7 tests) | Dashboard and editor, first and second full-screen exit, reloading during a test, employee upload, choosing a password, presentation uploads, training days |

On 27 December 2026, the 50 backend tests passed on Linux, and the 5 browser tests passed in Chrome on Linux, with the password changes on top of commit `47e24a7`. `npm audit` found no known problems.

### Manual tests

| Check | Status |
| --- | --- |
| Main trainee and administrator steps in Firefox on Linux | Done |
| Chrome and Edge on PalC laptops | To do |
| Safari | To do |
| Real email, including spam folders | To do |
| Real company sign-in | To do, if used |
| Phone layout, read-aloud and video | To do |
| Backup restored on another machine | To do |

**[ASSUMPTION A7]** Chrome, Edge and Firefox on laptops and desktops are the supported browsers.

### Load test results

Made-up data on one Linux machine, with the portal limited to 2 processor cores. Caddy and HTTPS were not included.

| Test | Result |
| --- | --- |
| 500 trainees answering every 2 to 4 seconds | No errors. 95% of answers took under 15 ms. |
| 1,000 trainees answering every 8 to 16 seconds | No errors. The slowest answer took 0.8 seconds. |
| 300 people signing in at the same second | No errors. The slowest sign-in took 2.5 seconds. |
| 150 trainees completing the whole course | All passed, with 150 different certificates |

These results are a guide. Repeat a short test on the real server.

## Security checklist

### Built into the portal

**Accounts**

- [x] Passwords chosen by people are stored as salted scrypt hashes. Temporary ones are random and stored as SHA-256 hashes.
- [x] Common passwords, and short ones built on the employee ID or company name, are refused by the server in all four places. The list is local, so nothing about a password leaves the portal.
- [x] Five wrong passwords make an account wait 5 minutes, then up to 15, whichever address is used. A restart does not clear this. A browser that signed in before is counted separately, so others cannot lock its owner out.
- [x] Sign-in gives the same message, and takes about the same time, for real and unknown IDs. So does asking for a registration code.
- [x] Two-step sign-in is required for administrators in production.
- [x] Sessions end after 30 minutes without activity, and after 12 hours in any case.
- [x] Invitation links work once and expire after seven days. Codes expire after 10 minutes.
- [x] Demo logins work only with `npm run demo`, and never in production.

**Permissions**

- [x] The server checks every request against the person's access level.
- [x] Managers can open only their own trainees.
- [x] Trainees never receive correct answers, during or after a test. Only administrators can review them.

**Input and files**

- [x] SQL uses prepared statements, and a test tries classic injection payloads. Text is escaped before it is shown.
- [x] Database and code errors in events, Trash, bulk work, course editing and trainee changes are logged on the server and replaced with a plain message.
- [x] Files are checked by content, not only by name.
- [x] Excel files have an unpacked size limit. SQLite files are read in a separate process that is stopped after 10 seconds.
- [x] Large requests are accepted only from administrators.

**Web protection**

- [x] [Request limits](06-api-and-integrations.md#request-limits) on sign-in, codes and invitations.
- [x] HTTPS is required in production, with a one-year browser rule (HSTS).
- [x] A content security policy blocks scripts from other sites.
- [x] Email is sent only over an encrypted connection.
- [x] Cookies are hidden from scripts and not sent from other sites.
- [x] Error messages hide technical details.

### For IT to do

- [ ] Set `NODE_ENV=production`.
- [ ] Use a new database that never held demo data.
- [ ] Keep settings in `/etc/palc/portal.env`, readable only by administrators and the service.
- [ ] Use a new, long `ADMIN_PASSWORD`, and change it after the first sign-in.
- [ ] Save the two-step recovery codes somewhere safe.
- [ ] Allow only ports 80 and 443 from outside. Keep the portal's own port closed.
- [ ] Protect the database and backups. They hold names, emails, phone numbers and two-step secrets, and are **not encrypted by the portal**.
- [ ] Install system updates, and Node.js security updates.
- [ ] Arrange an independent security review.

### Limits to know about

- Full-screen checks depend on the browser. They discourage cheating, but cannot prevent someone using a second device.
- Anyone with a certificate's QR link can see the name, certificate number and date.
- The repository is public. No secrets were found in its history during the December 2026 audit.

## Deployment steps

**[ASSUMPTION A5]** One Linux server managed by PalC's IT. Example files are in [`deploy/`](../deploy/). The commands for each step are in the [installation guide](../Installation.md). These steps are for an installation without Docker. The guide also covers Docker.

1. Point the public host name at the server.
2. Install Node.js 24, Git, Apache, LibreOffice Impress and PyMuPDF.
3. Create a service user called `palc`.
4. Put the code in `/opt/palc`, then run `npm ci --omit=dev` and `npm test`.
5. Copy [`.env.example`](../.env.example) to `/etc/palc/portal.env` and fill in the [settings](06-api-and-integrations.md#settings).
6. Install `palc.service`, `palc-backup.service` and `palc-backup.timer` with systemd. Check the path to Node in each service file.
7. Copy `apache-training.conf` to `/etc/apache2/sites-available/zz-training.conf`. Set the address and the certificate files in it, then enable the site.
8. Start the portal and the backup timer, then restart Apache.
9. Open the public address, sign in as `ADMIN`, set up two-step sign-in and change the password.
10. Test an invitation, a full test, a certificate QR code from a phone, and a backup.

Run **one copy only**. Set `PUBLIC_URL` to the final address before giving out certificates, because the QR codes use it.

### Updating

1. Choose a quiet time. A restart signs everyone out.
2. Run `npm run backup` with the production settings.
3. Note the current commit with `git rev-parse HEAD`.
4. Get the new code, then run `npm ci --omit=dev` and `npm test`.
5. Restart the service and repeat a short check: sign in, open a lesson and open a report.

## Rollback plan

**If the new version has a problem but the data is fine**

1. Stop the service.
2. Check out the commit you noted, and run `npm ci --omit=dev`.
3. Start the service and sign in to check.

The portal adds tables and columns but does not remove them, so the previous version should normally still open the database. Check this in staging when an update changes the data.

**If the data is damaged**

1. Stop the service and keep a copy of the damaged database.
2. Run `npm run restore -- <snapshot> <new-file>`. It checks the snapshot and never overwrites a file.
3. Make sure the `palc` user owns the new file, and set `DB_FILE` to it.
4. Start the service and check several trainees and certificates.
5. Tell people that work since the snapshot is lost.

## Backups

| Type | When | Kept |
| --- | --- | --- |
| Automatic, inside the portal | Daily, if `BACKUP_DIR` is set | Latest 14 |
| Systemd timer | Daily at 02:00 server time | **Until IT deletes them** |
| `npm run backup` | When you run it | Until IT deletes them |

- **[ASSUMPTION A10]** Copy a snapshot to another machine each day, encrypted, and keep copies for 30 days.
- Practise a restore before launch, then every three months.
- Each snapshot includes all lesson files, so check the free disk space.

## Monitoring

**[ASSUMPTION A11]** IT runs the check every five minutes and receives the alerts. The portal has no monitoring service of its own.

| Watch | How | Act when |
| --- | --- | --- |
| Portal is running | Open `PUBLIC_URL` + `/api/config` | Two checks in a row fail |
| Errors | `journalctl -u palc` | Repeated errors or restarts |
| Email | **Reminder**, **Invitation** and **Code delivery failed** in the activity log | Several fail in a row |
| Backups | Age of the newest file | Older than 26 hours |
| Disk space | Server monitoring | Less than 20% free |
| HTTPS certificate | Uptime service | Fewer than 14 days left |
| People needing help | Account access (S25) and overdue notices | Daily, by the training administrator |

Check through the public address. In production the portal refuses requests that did not come through HTTPS.

## Launch checklist

**Content**

- [ ] Lessons and questions approved by PalC
- [ ] **Check coverage** shows no shortage for the roles in use
- [ ] Draft published

**Server**

- [ ] HTTPS works and the portal's own port is closed
- [ ] Production settings in place, and no demo data
- [ ] Portal and backup timer start again after a server restart
- [ ] A backup has been restored and checked
- [ ] Monitoring alerts reach the right person

**People and access**

- [ ] Every administrator has their own account and two-step sign-in
- [ ] Access levels checked, including a team manager
- [ ] Email arrives in a normal inbox
- [ ] Someone is ready to restore blocked accounts and extend deadlines
- [ ] Approval limit set for the expected number of registrations

**Final check**

- [ ] One person completed the full course on a PalC laptop
- [ ] The certificate QR code works on a phone
- [ ] The **[ASSUMPTION A9]** pilot is finished and its problems are fixed
- [ ] The rollback steps are printed or saved where IT can find them
