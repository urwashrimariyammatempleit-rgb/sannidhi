# Temple ERP VPS deployment

This guide prepares one Ubuntu LTS VPS; it does not deploy anything by itself. Use a fresh release directory for each application version and keep secrets and data outside Git.

## 1. Prepare accounts and secrets

You need:

- A Hostinger KVM VPS, a domain on Cloudflare, and a Cloudflare Tunnel.
- A private R2 bucket, a Healthchecks check, and a private VPN path to the temple's monthly backup drive.
- Node.js 22 LTS, MySQL 8, Nginx, PM2, Cloudflared, `age`, AWS CLI v2, `gzip`, and `curl`.
- A secure migration workstation with MySQL 8 client tools. The repository's JSON importer intentionally refuses a non-local database and any database name without `test`; it must not be pointed at production.

Create these secrets on a secured workstation, not in chat or source control:

1. Make a random 32-byte field-encryption key and a separate session secret. Keep the files on BitLocker-encrypted storage and restrict their Windows ACLs. The field key must be the same key used to encrypt imported PAN/bank values and must later be installed on the VPS.
2. Create an `age` identity on the secured workstation using `age-keygen`. Back up the private identity offline. Put only its public recipient in the backup configuration. Do not retain the private identity on the VPS; it is needed only for a restore.
3. Keep the generated field-encryption key in at least two controlled, separate safe locations. Do not lose or replace it for an existing database; doing so makes encrypted values unreadable.

On a secured Windows workstation, generate the field key and session secret directly into files on the encrypted volume (replace the example drive and directory). These commands do not print the generated values:

```powershell
openssl rand -base64 32 | Set-Content -NoNewline 'E:\secure-migration\field-encryption-key'
openssl rand -base64 48 | Set-Content -NoNewline 'E:\secure-migration\session-secret'
$env:FIELD_ENCRYPTION_KEY = (Get-Content -Raw 'E:\secure-migration\field-encryption-key').Trim()
$env:FIELD_ENCRYPTION_KEY_VERSION = 'prod-v1'
```

Apply restrictive Windows ACLs to those files and back them up separately. Transfer the session secret into `erp.env` and the field key to the protected VPS key file over an approved encrypted channel. The field key format is base64-encoded 32-byte data.

On the VPS, create the application account and protected configuration directory:

```bash
sudo adduser --system --group --home /opt/temple-erp temple-erp
sudo adduser --system --group --no-create-home cloudflared
sudo install -d -o root -g temple-erp -m 0750 /etc/temple-erp
sudo install -d -o root -g cloudflared -m 0750 /etc/cloudflared
```

Copy `.env.example` to `/etc/temple-erp/erp.env`; replace every placeholder locally and set permissions:

```bash
sudo install -o root -g temple-erp -m 0640 /path/to/erp.env /etc/temple-erp/erp.env
sudo install -o temple-erp -g temple-erp -m 0600 /secure-transfer/field-encryption-key /etc/temple-erp/field-encryption-key
```

The field-key file must contain the exact configured key bytes with no extra text. The application requires mode `0600` on Linux. Confirm its format against `server/src/utils/sensitiveData.ts` on the release being deployed. Do not paste the key into a terminal command, ticket, or chat.

Generate a different strong MySQL password for the app and backup accounts. Copy `deploy/backup.env.example` to `/etc/temple-erp/backup.env`, fill its placeholders locally, and install it as `root:temple-erp` mode `0640`. Copy `deploy/mysql/backup.cnf.example` to `/etc/temple-erp/backup.cnf`, fill it locally, and set it to `root:temple-erp` mode `0640`. The field-encryption key and `age` private identity are never in these backup files or the SQL dump.

## 2. Harden the VPS

Before enabling a firewall, confirm key-based SSH works in a second session. Keep the SSH port allowed in both Hostinger's firewall and UFW. Configure SSH key-only access and disable root SSH login only after confirming the administrative account works.

```bash
sudo timedatectl set-timezone Asia/Kolkata
sudo apt update
sudo apt full-upgrade
sudo apt install nginx mysql-server mysql-client git ufw logrotate age awscli curl gzip
```

Install Node.js 22 LTS, PM2, and Cloudflared from their official installation instructions. Confirm `/usr/bin/pm2-runtime` exists; otherwise update the `ExecStart` in `deploy/systemd/temple-erp.service` to the actual trusted installation path.

Allow inbound SSH only. The tunnel connects outbound, so do not open public HTTP, HTTPS, MySQL, API, or Next.js ports:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow OpenSSH
sudo ufw enable
sudo ufw status verbose
```

Also set the Hostinger firewall to allow only the SSH port. Do not expose ports 80, 443, 3306, 3000, or 4000.

Create and enable 2 GB swap, after checking that no existing swap file will be overwritten:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

Set a conservative MySQL memory ceiling and loopback-only listener:

```bash
sudo install -o root -g root -m 0644 deploy/mysql/temple-erp.cnf /etc/mysql/mysql.conf.d/temple-erp.cnf
sudo systemctl restart mysql
sudo ss -ltnp | grep ':3306'
```

The MySQL listener must show `127.0.0.1:3306`, never `0.0.0.0:3306`.

## 3. Create least-privilege MySQL accounts

Use the local MySQL root socket (`sudo mysql`) to create the production database and accounts. Replace the password placeholders interactively in your local SQL session; do not save real passwords in this repository.

```sql
CREATE DATABASE temple_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'temple_erp_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_LOCALLY';
GRANT SELECT, INSERT, UPDATE, DELETE ON temple_erp.* TO 'temple_erp_app'@'127.0.0.1';
CREATE USER 'temple_erp_backup'@'127.0.0.1' IDENTIFIED BY 'REPLACE_LOCALLY';
GRANT SELECT, SHOW VIEW, TRIGGER ON temple_erp.* TO 'temple_erp_backup'@'127.0.0.1';
```

Keep schema creation/migrations and production imports on the local root socket, not the runtime user. The app account has only database-scoped CRUD permissions; the backup user is read-only. Verify the app's `DB_USER`, password, database, and pool size in `/etc/temple-erp/erp.env`.

## 4. Configure Cloudflare Tunnel, Access, and R2

1. Create a named Cloudflare Tunnel and install its credential JSON under `/etc/cloudflared/` owned by `cloudflared`, mode `0640`. Copy `deploy/cloudflared/config.yml.example` to `/etc/cloudflared/config.yml`; set the real tunnel UUID and credential path locally, then use mode `0640`.
2. Copy `deploy/nginx/temple-erp.conf` to `/etc/nginx/sites-available/temple-erp`, replace `erp.example.org`, symlink it into `/etc/nginx/sites-enabled/`, and disable the package's default site after confirming it is the stock default. Validate with `sudo nginx -t` and reload Nginx. Ensure no other server block listens on a public interface; this server listens only on `127.0.0.1:8080`.
3. Configure Cloudflare Access to require the temple staff identity group and MFA for the app hostname. Create a narrowly scoped public-path policy for the exact `/health` path only. Do not bypass Access for `/`, `/api/health`, `/api/*`, or any other route.
4. Configure the tunnel hostname to this loopback Nginx listener. Verify external requests to the ERP require Access, while only `https://erp.example.org/health` is public. Do not add a public DNS record pointing directly at the VPS.
5. Create one private R2 bucket. Configure `deploy/r2/daily-lifecycle.json` so only `daily/` objects expire after 30 days. Configure native R2 Bucket Locks in the dashboard/API for `monthly/` with indefinite retention and `lock-test/` with a one-hour test lock. Do not apply a lock to the whole bucket or `daily/`.
6. Use a dedicated R2 token scoped to object read/write on this one bucket; do not grant bucket configuration, lock, lifecycle, account administration, or unrelated-bucket access to the VPS.
7. Test Bucket Locks only with disposable objects under `lock-test/`. Confirm deletion and overwrite are refused by the short test rule before enabling monthly backups. Bucket locks protect objects from deletion/overwrite; test the dashboard settings and clean up only unprotected test objects.
8. Configure Healthchecks to expect the daily timer schedule. Its ping URL belongs only in `/etc/temple-erp/backup.env`; the script pings after R2 uploads, size checks, and any required monthly-drive mirror all succeed.

Cloudflare Bucket Locks are retention policy, not encryption. The archive is encrypted client-side with `age` before it leaves the VPS.

## 5. Install the application and systemd services

Create a release checkout, keeping `current` as a symlink to the active release:

```bash
sudo install -d -o temple-erp -g temple-erp -m 0750 /opt/temple-erp/releases
sudo -u temple-erp git clone <approved-repository-url> /opt/temple-erp/releases/initial
sudo -u temple-erp ln -s /opt/temple-erp/releases/initial /opt/temple-erp/current
```

Use the repository's lockfiles and install dependencies reproducibly in each release:

```bash
cd /opt/temple-erp/current/server
npm ci
npm run build
cd /opt/temple-erp/current/client
npm ci
NEXT_PUBLIC_API_BASE_URL=/api npm run build
```

Production frontend requests use same-origin `/api`; do not set a localhost URL. The client build variable is baked into the build, so set it before every production frontend build.

Copy and enable the supplied services and logging configuration:

```bash
sudo install -o root -g root -m 0644 deploy/systemd/temple-erp.service /etc/systemd/system/
sudo install -o root -g root -m 0644 deploy/systemd/cloudflared.service /etc/systemd/system/
sudo install -o root -g root -m 0644 deploy/systemd/temple-erp-backup.service /etc/systemd/system/
sudo install -o root -g root -m 0644 deploy/systemd/temple-erp-backup.timer /etc/systemd/system/
sudo install -d -m 0755 /etc/systemd/journald.conf.d
sudo install -o root -g root -m 0644 deploy/systemd/journald.conf /etc/systemd/journald.conf.d/temple-erp.conf
sudo install -o root -g root -m 0644 deploy/logrotate/temple-erp-nginx /etc/logrotate.d/temple-erp-nginx
sudo systemctl daemon-reload
sudo systemctl restart systemd-journald
sudo systemctl enable --now nginx mysql
```

Do not start or enable the ERP, tunnel, or backup timer until the production import and backup configuration are verified. `systemd` will supervise PM2 Runtime and Cloudflared across crashes and reboots once enabled; PM2 restarts either application process after a crash. Logs go to journald; Nginx logs rotate daily with a 14-file cap and journald is limited to 250 MB/14 days.

## 6. Final data import (old app stopped)

Do this only during the approved cutover window. Keep `server/data/` on the original system unchanged. Stop the old application, make a read-only copy of its JSON data to a separate encrypted migration volume, and record the copy location. Never point a migration command at the original `server/data/` directory.

The checked-in JSON importer rejects non-loopback DB hosts, requires a database name containing `test`, and requires an empty database. It cannot safely import directly into production. Run preflight/import on the secured Windows migration workstation where the local test database and the exact production field-encryption key are available. Do not bypass these guards. On Linux, this importer does not currently load the protected key file itself; do not run it there.

From the repository on that workstation, build the server and use a local MySQL 8 test database such as `temple_erp_final_test`. Set `DB_HOST=127.0.0.1`, that test database name, and the same field key that will be installed on the VPS in the workstation's process environment. Avoid putting the key in command history or a `.env` file in the repo.

```powershell
cd server
npm ci
npm run build
$env:DB_HOST = '127.0.0.1'
$env:DB_NAME = 'temple_erp_final_test'
# Set DB_PORT, DB_USER and DB_PASSWORD for the local test DB in this process only.
# Load FIELD_ENCRYPTION_KEY from the protected local key file without printing it.
npm run preflight:json -- --source-dir 'E:\secure-migration\temple-data-copy'
npm run migrate:db
npm run migrate:json -- --source-dir 'E:\secure-migration\temple-data-copy'
npm run verify:encrypted-data
```

Save preflight/import count and rupee-total reports on the secured migration volume. The importer verifies source totals in paise and relational counts; resolve any mismatch, invalid reference, or duplicate before proceeding. Never paste source records or key material into a report.

Export the validated staging database without `--databases` so the dump does not create/use the `_test` database on the VPS. Write the plaintext SQL only to a BitLocker-encrypted volume with restricted ACLs, compress and encrypt it immediately to the VPS `age` recipient, then delete the plaintext after confirming the encrypted artifact. Transfer only the encrypted artifact over SSH/SFTP. Do not include MySQL users/grants, JSON originals, environment files, or keys in the dump.

On the VPS, create the empty production schema and restore the encrypted artifact through a pipe so plaintext SQL is not written to disk:

```bash
age --decrypt --identity /secure/offline-transfer/age-identity.txt /secure-transfer/final.sql.gz.age \
  | gzip -dc \
  | sudo mysql --default-character-set=utf8mb4 temple_erp
```

Install the matching field-encryption key at `/etc/temple-erp/field-encryption-key` before starting the API. Compare production `financial_receipts` counts and `SUM(total_amount)` by receipt type against the saved preflight/import totals. `verify:encrypted-data` deliberately refuses non-test DB names: run it against the local Windows staging DB before export, not production. On production, confirm the API starts with the protected key and have authorized staff verify the relevant records through the Access-protected UI without exposing PAN/bank values in logs or reports. Check all expected financial categories and booking totals; investigate every difference before go-live.

The aggregate financial comparison can be read without exposing devotee data:

```bash
sudo mysql temple_erp -e "SELECT receipt_type, COUNT(*) AS receipt_count, SUM(total_amount) AS rupees FROM financial_receipts GROUP BY receipt_type ORDER BY receipt_type;"
```

There are no application-managed upload directories in this release. If uploads are introduced later, add their persistent path to backups and restore tests before enabling the feature. Retain the protected pre-import JSON snapshot separately until the temple has approved reconciliation and retention; never place it unencrypted in R2.

## 7. Configure monthly off-site copy and daily backup

The temple external drive is not physically attached to a VPS. Mount the temple's storage through a private VPN (for example, WireGuard-protected NFS/SMB) at `/mnt/temple-monthly`; never expose SMB/NFS to the public internet. Configure the VPN and mount to be available before the monthly timer runs, create the mount point, and test it under the `temple-erp` service account. The backup job deliberately fails and sends no Healthchecks success ping on the monthly copy date if this path is unavailable.

Install the backup configuration files with root ownership and mode `0640`. Create a writable temporary backup directory:

```bash
sudo install -d -o temple-erp -g temple-erp -m 0700 /var/lib/temple-erp-backups
sudo install -d -o temple-erp -g temple-erp -m 0700 /mnt/temple-monthly
sudo chown root:temple-erp /etc/temple-erp/backup.env /etc/temple-erp/backup.cnf
sudo chmod 0640 /etc/temple-erp/backup.env /etc/temple-erp/backup.cnf
```

The script streams `mysqldump` through gzip and `age`, uploads encrypted daily archives and SHA-256 sidecars to `daily/`, and verifies object size. It also stores a unique archive under `monthly/YYYY-MM/` and verifies the temple-drive copy on the first successful backup each IST month. If the first-of-month run fails or the VPS is offline, the next daily run retries the monthly copy. Do not rerun an intentionally forced monthly job with the same object name: indefinite Bucket Locks reject overwrites. Monthly objects have no expiry; daily objects expire after 30 days. Keep an independent offline copy of the `age` identity and field key.

Run one supervised manual test before enabling the timer:

```bash
sudo systemctl start temple-erp-backup.service
sudo systemctl status temple-erp-backup.service
sudo journalctl -u temple-erp-backup.service --since today
```

Use the documented `BACKUP_MONTH=YYYY-MM` only when intentionally testing the monthly path in a disposable bucket and drive location; it forces a monthly copy even if the month already has a successful copy. Confirm encrypted R2 archive sizes/checksums, test a decrypt-and-restore into a disposable database, confirm the monthly external copy, and confirm the Healthchecks success ping occurred last. Then enable the timer and verify it:

```bash
sudo systemctl enable --now temple-erp-backup.timer
systemctl list-timers temple-erp-backup.timer
```

After successful import reconciliation and the manual backup test, enable and start the application and tunnel:

```bash
sudo systemctl enable --now temple-erp cloudflared
sudo systemctl status temple-erp cloudflared
```

## 8. Go-live checklist

- [ ] Access policy requires staff identity and MFA; public bypass is exact `/health` only.
- [ ] Hostinger firewall and UFW allow inbound SSH only; Nginx, API, Next.js, and MySQL are loopback-only.
- [ ] `erp.env`, backup credentials, tunnel credentials, field-encryption key, and age identity have restrictive permissions and are not in Git.
- [ ] App and backup MySQL accounts have only the listed database-scoped grants.
- [ ] The copied-data preflight/import counts and money totals match the final production totals; duplicate or inconsistent source data was resolved.
- [ ] Login, donations, sales, miscellaneous receipts, coupons, cancellations, and report totals were checked by staff.
- [ ] `curl -fsS http://127.0.0.1:8080/health` returns healthy; stopping MySQL makes it return HTTP 503; `/api/health` is not publicly bypassed.
- [ ] Public `https://erp.example.org/health` works without Access; the app and API require Access.
- [ ] Confirm `sudo ss -ltnp` shows only loopback for 3000, 4000, 8080, and 3306.
- [ ] Backup test decrypts and restores into a disposable database, checksum passes, Healthchecks receives success only after completion, and field-key decryption works.
- [ ] Monthly R2 Bucket Lock and the temple's private-drive mirror are independently verified.
- [ ] Reboot test confirms MySQL, Nginx, ERP, Cloudflared, and the backup timer start automatically.
- [ ] Graceful-shutdown test on Linux: run `sudo systemctl stop temple-erp`, inspect `sudo journalctl -u temple-erp --since '-5 minutes'`, confirm API/Next ports close without a systemd timeout or forced kill, then run `sudo systemctl start temple-erp` and confirm health is restored.
- [ ] Staff know the recovery contacts and where the offline field key and age identity are held.

## 9. Update and rollback

1. Schedule a maintenance window, verify a recent encrypted backup and its restore test, and record the current release ID.
2. Clone the reviewed tag/commit into a new `/opt/temple-erp/releases/<release-id>` directory. Never build over the active release.
3. Run `npm ci`, the backend build, and the frontend production build in that release. Set `NEXT_PUBLIC_API_BASE_URL=/api` at frontend build time.
4. Review any database migration and its compatibility/rollback plan before applying it. Take an additional backup immediately before schema changes. Do not assume reverting application code reverses a database migration.
5. After validating the new release, atomically switch `/opt/temple-erp/current` to it, then restart `temple-erp` and check health, Access, staff login, and core totals.
6. If the application fails, switch `current` back to the previous release and restart the service. If a database migration makes the old version incompatible, stop writes and restore the pre-update database backup only under the approved recovery plan; never improvise destructive SQL.
7. Keep the previous release until the update and its next backup are verified. Do not delete the original JSON data or alter it as part of application updates.

See [RESTORE.md](./RESTORE.md) for a new-VPS recovery procedure.
