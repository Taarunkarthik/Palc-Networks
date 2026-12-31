# Install the training portal on a server

This guide takes an empty Ubuntu server to a working portal. Run the commands in order, as a user who can use `sudo`.

There are two ways to install it. Choose one, and never run both on the same database.

- **Without Docker:** follow steps 1 to 7.
- **With Docker:** follow [Install with Docker](#install-with-docker), which sends you back here for the shared steps.

For changing or reviewing the course, see the [administrator guide](docs/admin-guide.md).

The portal is one Node.js program with a SQLite database file. It needs no database server, and it can run beside other applications that already use Apache.

## Before you start

You need:

- Ubuntu 22.04 or 24.04. Other versions have not been tried.
- An address used only by the portal, such as `training.example.com`, pointing at the server. The portal does not work under a path such as `example.com/training`.
- An HTTPS certificate and its private key for that address.
- A mail account that supports TLS: server, port, username, password and an address it may send from.
- Internet access from the server while installing and updating.

## 1. Install the software

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs git apache2 libreoffice-impress python3-fitz fonts-dejavu-core fonts-crosextra-carlito
node --version
```

The version must start with `v24`. LibreOffice and `python3-fitz` turn PowerPoint and PDF files into lessons. The font packages stand in for fonts that are missing on Linux. Without the DejaVu fonts, the text read from some slides has spaces inside its words.

On a server that already runs other applications:

- Leave `apache2` out of the command if Apache is installed, because the command would update and restart it.
- If `node --version` already shows a version before you start, check first that the application using it also works with version 24, because this replaces it.
- If a screen asks which services should be restarted, choose **Cancel**. The portal does not need it.

## 2. Get the portal

```bash
sudo useradd --system palc
sudo git clone https://github.com/Taarunkarthik/Palc-Networks.git /opt/palc
cd /opt/palc
sudo npm ci --omit=dev
```

The code belongs to `root`, and the portal runs as `palc`. The portal can therefore read its code but not change it.

## 3. Fill in the settings

```bash
sudo install -d /etc/palc
sudo install -m 640 -o root -g palc .env.example /etc/palc/portal.env
sudo nano /etc/palc/portal.env
```

| Setting | Value |
| --- | --- |
| `PUBLIC_URL` | The final address, starting with `https://`. Certificates and invitations use it, so set it before inviting anyone. |
| `ADMIN_PASSWORD` | A new, long password for the first `ADMIN` sign-in. |
| `SMTP_URL` | `smtp://username:password@server:587` |
| `MAIL_FROM` | The sender address. The mail account must be allowed to use it. |

All four are needed. Keep the other values unless you have a reason to change them. They are explained in the [settings list](project-explanation/06-api-and-integrations.md#settings).

- In `SMTP_URL`, replace symbols in the username and password with their codes: `@` is `%40`, `#` is `%23`, `/` is `%2F`, `:` is `%3A` and `$` is `%24`.
- In `ADMIN_PASSWORD`, use letters, numbers and hyphens. Quotes, spaces, `#`, `$` and `\` can be read differently by the service and by the commands below.

## 4. Start the portal and the daily backup

```bash
sudo cp deploy/palc.service deploy/palc-backup.service deploy/palc-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now palc palc-backup.timer
sudo systemctl status palc
```

The status should say `active (running)`. The first start creates the database in `/var/lib/palc`.

## 5. Connect Apache

```bash
sudo cp deploy/apache-training.conf /etc/apache2/sites-available/zz-training.conf
sudo nano /etc/apache2/sites-available/zz-training.conf
```

Keep the `zz-` at the start of the name. Apache reads its files in alphabetical order and gives the first one every request that matches no site, such as one to the server's IP address. Loaded last, the portal cannot take visitors from another application.

Replace `training.example.com` in all three places, and the two certificate paths. Then:

```bash
sudo a2enmod ssl proxy proxy_http headers
sudo a2ensite zz-training
sudo apache2ctl configtest
```

Continue only if the last command says `Syntax OK`. Restarting Apache interrupts the other sites on the server for a moment, so choose a quiet time.

```bash
sudo systemctl restart apache2
```

Open the address in a browser. The sign-in page should appear.

## 6. Add the prepared modules

This adds the prepared modules to the course draft: POSH, Information Security and three Data Privacy modules. It saves a copy of the database in `/var/lib/palc/backups` first, and trainees see nothing until the draft is published.

```bash
cd /opt/palc
sudo systemctl stop palc
sudo -u palc node --env-file=/etc/palc/portal.env backend/src/install-training-content.js
sudo systemctl start palc
```

## 7. Check it before inviting people

- [ ] Sign in as `ADMIN` and set up the authenticator app. Keep the recovery codes somewhere safe.
- [ ] Review the new modules in **Course editor**, then publish.
- [ ] Set the number of training days.
- [ ] Invite one test person and check that the email arrives.
- [ ] Finish the course as that person, and scan the certificate's QR code from a phone.
- [ ] Upload a PowerPoint file in **Course editor**.
- [ ] Run a backup with `sudo systemctl start palc-backup`, then look for the new file with `sudo ls -l /var/lib/palc/backups`.
- [ ] Restart the server and check that the portal comes back.

Backups stay on the same disk until IT copies them to another machine. The portal does not do that.

## Install with Docker

The image holds the code, Node.js, LibreOffice and the fonts. The database, the backups and the settings stay on the server, so the image can be replaced without losing data. Apache still handles HTTPS, with the same file as without Docker.

**1. Install Docker, Apache and Git.** Leave out the three Docker packages if the server already has Docker with Compose, and `apache2` if it already has Apache.

```bash
sudo apt update
sudo apt install -y git apache2 docker.io docker-buildx docker-compose-v2
sudo git clone https://github.com/Taarunkarthik/Palc-Networks.git /opt/palc
cd /opt/palc
```

**2. Create the data folder and the settings file.** The number `10001` is the portal's user inside the image.

```bash
sudo install -d -m 700 -o 10001 -g 10001 /var/lib/palc
sudo install -d /etc/palc
sudo install -m 600 .env.example /etc/palc/portal.env
sudo nano /etc/palc/portal.env
```

Fill in the four settings described in [step 3](#3-fill-in-the-settings).

**3. Build the image and start the portal.** The first build downloads several hundred megabytes.

```bash
sudo docker compose build
sudo docker compose up -d
sudo docker compose ps
```

After about half a minute the status should say `healthy`. Docker starts the portal again after a restart of the server.

**4. Connect Apache.** Follow [step 5](#5-connect-apache).

**5. Add the prepared modules.**

```bash
sudo docker compose stop
sudo docker compose run --rm portal node backend/src/install-training-content.js
sudo docker compose up -d
```

**6. Check it.** Use the list in [step 7](#7-check-it-before-inviting-people).

### Everyday commands with Docker

Run these in `/opt/palc`.

| Task | Command |
| --- | --- |
| Read the portal's messages | `sudo docker compose logs --tail 50` |
| Make a backup now | `sudo docker compose exec portal node backend/src/backup.js` |
| Restart after changing the settings | `sudo docker compose up -d --force-recreate` |
| Remove `ADMIN`'s two-step sign-in | `sudo docker compose exec portal node backend/src/reset-two-step.js ADMIN` |

The portal also makes its own backup every day and keeps the latest 14, so the separate backup timer is not needed. The files are in `/var/lib/palc/backups`.

### Update with Docker

A restart signs everyone out, so update outside working hours. The second command keeps the current image under the name `previous`.

```bash
sudo docker compose exec portal node backend/src/backup.js
sudo docker tag palc-training:latest palc-training:previous
sudo git pull --ff-only
sudo docker compose build
sudo docker compose up -d
```

To go back to the version before the update:

```bash
sudo env PALC_TAG=previous docker compose up -d --no-build
```

### Move an existing installation to Docker

The database stays where it is. Only its owner changes.

```bash
sudo systemctl disable --now palc palc-backup.timer
sudo chown -R 10001:10001 /var/lib/palc
sudo docker compose build
sudo docker compose up -d
```

To move back:

```bash
sudo docker compose down
sudo chown -R palc:palc /var/lib/palc
sudo systemctl enable --now palc palc-backup.timer
```

## Update the portal

These steps are for the installation without Docker. A restart signs everyone out, so update outside working hours.

```bash
cd /opt/palc
sudo systemctl start palc-backup
sudo git rev-parse HEAD
sudo git pull --ff-only
sudo npm ci --omit=dev
sudo systemctl restart palc
```

Write down the code that `sudo git rev-parse HEAD` prints. It is the version to return to if something goes wrong. If the update changed a file in `deploy/`, copy it again as in step 4 or 5.

Afterwards sign in, open a lesson and open a report.

## Go back to the previous version

```bash
cd /opt/palc
sudo systemctl stop palc
sudo git checkout <the code you wrote down>
sudo npm ci --omit=dev
sudo systemctl start palc
```

Before the next update, run `sudo git checkout main`.

If the data itself is damaged, follow the [rollback plan](project-explanation/08-testing-security-deployment.md#rollback-plan).

## If something does not work

The commands here are for the installation without Docker. The causes are the same with it.

Read the portal's messages first:

```bash
sudo journalctl -u palc -n 50
```

| What you see | Likely cause | What to do |
| --- | --- | --- |
| The service stops straight after starting | A setting from step 3 is missing | Read the messages, correct `/etc/palc/portal.env` and run `sudo systemctl restart palc` |
| `status=203/EXEC` in the status | Node.js is not at `/usr/bin/node` | Run `which node` and correct the path in `palc.service` and `palc-backup.service` |
| "Service Unavailable" (503) from Apache | The portal is not running, or the ports differ | Check `sudo systemctl status palc`, and that `PORT` matches the Apache file |
| Every page answers 403 | The request did not arrive over HTTPS through Apache | Open the `https://` address, and check the `RequestHeader` line and the `headers` module |
| Another site opens at the portal's address | Apache is not using the portal's file | Run `sudo apache2ctl -S` and check the address in `ServerName` |
| Emails do not arrive | The mail settings, or a mail server without TLS | Look for failed deliveries in the activity log, then check `SMTP_URL` and `MAIL_FROM` |
| A PowerPoint file cannot be converted | LibreOffice or `python3-fitz` is missing | Repeat the `apt install` command in step 1 |
| Docker says `bind source path does not exist` | The data folder is missing | Create `/var/lib/palc` as described under [Install with Docker](#install-with-docker) |
| `ADMIN` lost the phone and the recovery codes | | `cd /opt/palc && sudo -u palc node --env-file=/etc/palc/portal.env backend/src/reset-two-step.js ADMIN` |
