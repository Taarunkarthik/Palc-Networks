# Operating the training portal

[Project overview](../README.md) · [Administrator guide](admin-guide.md)

## Try the new features locally

- Sign in, select the avatar and open **My profile → Verify email**. Enter your current password. With SMTP unset, open the newest text file in `local-mail/` beside the server. Enter its six-digit code within ten minutes. The directory is private to this computer and excluded from Git. Remove local test messages when finished.
- Select **Forgot password?** on the login screen. Use the employee ID and a fresh code from the verified address. Successful recovery ends the previous sessions. Codes expire after five guesses or ten minutes. A new password that is refused, for example because it is too common, does not use up the code. Restarting the server clears outstanding codes. An admin can reset a trainee's password if the trainee has no verified address. Set up the admin recovery address before rollout.
- After five wrong passwords an account waits 5 minutes, then 10, then 15 after each further mistake. This counts all network addresses together, and restarting the server does not clear it. A browser that signed in to the account in the last 90 days has its own count, so other people's mistakes do not affect it. On a new browser, a password reset by email or by an administrator ends the wait. Company sign-in is not affected.
- People in one office often share a network address, so working invitation links do not count towards the limits. In any ten minutes, one address can try 200 links that do not work and request 300 registration codes. Each employee ID can request five registration codes.
- If someone says their registration code never arrived, look for **Code delivery failed** in the activity log. The registration page cannot tell them, because that would show which IDs can register. If there is no such entry, check that the ID is in the portal and has no email address or password yet.
- Use the sun and moon icon to switch themes. The choice stays in the browser.
- The server checks deadlines at startup and every 15 minutes while running. For each verified, unfinished account it sends at most one message per deadline in each window. The windows cover 24–72 hours remaining, the last 24 hours and the first 24 hours overdue. Missed windows are skipped. A deadline extension sends a separate message and starts a new schedule.
- In a trainee report select **Extend deadline**. Add 1–365 days to the later of the current deadline and now. Trainees keep their progress and any account restrictions.
- **Activity log** searches up to 1,000 recent events. The log includes successful admin changes, downloads of reports, password changes and recovery events. It also records reminder delivery outcomes. Each administrator appears under their own ID. The primary ADMIN account manages additional administrators.
- Search the directory by name, ID, role, status, certificate or feedback text. Filter by status or role and sort by deadline, progress, attempts, exits, rating or completion. **Export all trainees** always includes the full cohort and the Feedback sheet.
- Run **Course editor → Check coverage** before publication. The editor repeats this check when you select Publish course. For each active role it checks the configured difficulty and inclusive question limits across fractional experience ranges. Warnings identify the smallest eligible pool in each band. Fewer than 16 can stop a first attempt. Fewer than 32 can require paired questions for a retake. Resolve shortages before assigning that profile. When coverage is low, the administrator must acknowledge the risk before publishing. Every segment must still have at least 16 questions in total.
- Trainees must submit one named rating to download their certificate. They can add an optional comment. Admins can read responses under **Feedback**, in individual reports and in Excel.
- When PUBLIC_URL points to a non-loopback address, a QR code on the PDF opens a public lookup showing the name, certificate ID and date. Anyone with the link can see those fields. Sample records carry a demo label. A deleted trainee's code stops resolving. Local PDFs omit the QR code by default. Set the final public origin before distributing certificates. Download fresh copies for the new address.

## Company directory

The default login uses portal credentials. Administrators can also upload an employee file. For the optional read-only directory, set `EMPLOYEE_DB` to an accessible SQLite snapshot prepared by IT. Provide a table or view named `portal_employees` with an `id` field (text). Include `email` (text) so people receive their link, and `name` (text), `role` (text), `years` (number) and `manager` (an administrator ID) if available. Keep employee IDs as text to preserve leading zeros.

Open **Employee directory** in the dashboard. After you confirm, accounts are created and links are emailed immediately, for up to 5,000 people, with the same rules as an [uploaded list](admin-guide.md#managing-trainees). IT still needs to supply the actual directory mapping and identity provider requirements. This import does not synchronize password changes or disable departures.

## Sign-in options

**Two-step sign-in for administrators.** In production every administrator must set it up at the first sign-in. Set `ADMIN_TWO_STEP=optional` to let them choose, or `ADMIN_TWO_STEP=required` to enforce it elsewhere. The server clock must be accurate, because the codes depend on the time.

**Company sign-in.** The portal supports OpenID Connect, which Microsoft Entra ID, Google Workspace and Okta provide. Register the portal as a web application with the redirect URI `PUBLIC_URL/api/sso/callback`, then set these variables.

| Variable | Value |
| --- | --- |
| `OIDC_ISSUER` | The provider's issuer address. |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | The values from the registration. |
| `OIDC_ID_CLAIM` | The claim that holds the employee ID. Leave it blank to match a verified email address instead. |
| `OIDC_LABEL` | The name on the sign-in button. |
| `OIDC_SCOPE` | Optional. The default is `openid email profile`. |
| `OIDC_TRUST_EMAIL` | Set to `true` only if the provider controls every address and does not send `email_verified`. |

Company sign-in does not create accounts. Add or import the person first. Administrators with two-step sign-in still enter their code. Password sign-in stays available. The automated tests use a stand-in provider, so test with the real one in staging.

## Deployment checklist for IT

The commands for a new server, with or without Docker, are in the [installation guide](../Installation.md).

1. Review the demo lessons and replace them with company-approved materials. Verify the question pools, email retention, certificate disclosure and access policy. Test with a pilot group.
2. Install Node.js 24 and the project under `/opt/palc` on a Linux host. Run `npm ci --omit=dev` and `npm test`. Use a dedicated `palc` service user. Verify the Node executable path in the supplied unit files.
3. Store a private copy of [.env.example](../.env.example) at `/etc/palc/portal.env`. Set a fresh administrator password, a new persistent database path, the real HTTPS origin, the sender address and the authenticated SMTP URL. Use an SMTP service that supports TLS. The portal refuses to send without it, and the activity log then shows that the delivery failed. The sender address must be one the SMTP account may send as: a branded address like `noreply@palcnetworks.com` requires the company mail server or a transactional service with the domain verified. Keep demo databases separate. Production startup rejects sample cohorts and disables the two demo logins. Outside production they work only when the portal is started with `npm run demo`. Use one process because sessions, practice and one-time codes live in memory.
4. The files under [deploy](../deploy) are configuration examples. Install the service and backup timer with systemd. For Apache, copy `apache-training.conf`, then set the public DNS hostname and the certificate files in it. Configure DNS and HTTPS on that host. Keep the Node listener on loopback behind the local proxy. Use the same port for both services. Enable the portal and backup timer after confirming the environment and file permissions.
5. Verify sign-in, two-step setup, invitations, mail delivery, a complete training attempt, certificate lookup from a second device and a backup restore in staging. Arrange an independent security review before using real employee data.

## Backups and recovery

Run `npm run backup` from the project root with the same database configuration as the portal. The script takes a SQLite snapshot, runs a consistency check and reads the trainee count. The example systemd timer schedules this daily at 02:00 server time. The default location is `backups/`. Set `BACKUP_DIR` to change it. The commands that load or change course modules save their safety copies in the same folder. Restrict access to snapshots, arrange encrypted off-host copies and choose a retention policy. The script does not delete old backups.

The default local SQLite database also gets a verified daily snapshot on startup and an hourly check for a new UTC day. Automatic snapshots retain 14 daily files. Manual snapshots are separate. Set AUTO_BACKUP=off to disable automatic snapshots. A custom DB_FILE requires a dedicated BACKUP_DIR to enable them.

Run `npm run restore -- backups/daily-YYYY-MM-DD.sqlite restored.sqlite` using an existing snapshot name and a new destination. The command checks SQLite integrity and refuses to overwrite an existing file. In PowerShell, set `$env:DB_FILE="restored.sqlite"` before starting the restored instance.

To test recovery, copy a snapshot to a new private location, point a separate instance at that copy using `DB_FILE`, and use a different port with external email disabled. Verify learner histories, issued certificates and attachments before any replacement. Keep a copy of the current database. Never overwrite a running database.
