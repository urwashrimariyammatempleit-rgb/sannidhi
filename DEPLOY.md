# Temple ERP VPS deployment

This guide prepares one Ubuntu LTS VPS; it does not deploy anything by itself. Use a fresh release directory for each application version and keep secrets and data outside Git.

## 1. Prepare accounts and secrets

You need:

- A Hostinger KVM VPS, a domain on Cloudflare, and a Cloudflare Tunnel.
- A private R2 bucket, a Healthchecks check, and an MFA-protected password-manager vault for the ERP field-encryption key. A physical backup copy is optional.
- Node.js 22 LTS, MySQL 8, Nginx, PM2, Cloudflared, `age`, AWS CLI v2, `gzip`, and `curl`.
- A secured Windows migration workstation with Node.js 22, MySQL 8 client tools, `age`, `gzip`, AWS CLI v2, and OpenSSH `scp`. The repository's JSON importer intentionally refuses a non-local database and any database name without `test`; it must not be pointed at production.

Create these secrets on a secured workstation, not in chat or source control:

1. Use the exact field-encryption key that protects the existing encrypted data. Never generate a replacement for existing data. If this is a genuinely new database with no encrypted records, generate a random 32-byte field key and a separate session secret; keep the key in the approved password-manager vault and restrict workstation file permissions.
2. Keep the exact field-encryption key in the MFA-protected password-manager vault, separate from the VPS and Cloudflare. Keep vault recovery codes separate from the vault login. Do not lose or replace the field key for an existing database; doing so makes encrypted values unreadable.

The recurring R2 backup is compressed but is not client-side encrypted. Cloudflare R2 encrypts stored objects at rest using Cloudflare-managed keys. Anyone with sufficient access to the Cloudflare account or the R2 token can download and read backup data. Keep the bucket private, enable MFA on Cloudflare, and tightly restrict the token.

The `age` tool and identity used in the one-time data migration below are separate; recurring R2 backups do not use them.

For a new database only, generate the field key and session secret on a secured Windows workstation (replace the example drive and directory):

```powershell
openssl rand -base64 32 | Set-Content -NoNewline 'E:\secure-migration\field-encryption-key'
openssl rand -base64 48 | Set-Content -NoNewline 'E:\secure-migration\session-secret'
```

### Convert an existing Windows DPAPI-protected field key

Use the same Windows account and computer that created the DPAPI file. Replace the paths below with the existing DPAPI-protected key path and a destination on a BitLocker-encrypted volume. This decrypts the key only in the PowerShell process and writes the base64 text without a BOM or newline; it does not display the key. Do not run this for a different key or overwrite an existing export. The PowerShell process briefly holds the key in managed memory, so close it after migration and transfer are complete.

```powershell
$ErrorActionPreference = 'Stop'
$dpapiPath = 'E:\secure-migration\field-encryption-key.dpapi'
$clearPath = 'E:\secure-migration\field-encryption-key'
if (Test-Path -LiteralPath $clearPath) { throw 'Refusing to overwrite the key export.' }
$protectedText = (Get-Content -LiteralPath $dpapiPath -Raw).Trim()
$secure = ConvertTo-SecureString -String $protectedText -ErrorAction Stop
$pointer = [IntPtr]::Zero
$plainKey = $null
$rawKey = $null
$exportComplete = $false
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    $rawKey = [Convert]::FromBase64String($plainKey)
    if ($rawKey.Length -ne 32 -or [Convert]::ToBase64String($rawKey) -cne $plainKey) {
        throw 'The DPAPI-protected value is not a canonical base64-encoded 32-byte key.'
    }
    [IO.File]::WriteAllText($clearPath, $plainKey, [Text.Encoding]::ASCII)
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    & icacls.exe $clearPath /inheritance:r /grant:r "*${sid}:(F)" '*S-1-5-18:(F)' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the exported key file ACL.' }
    $exportComplete = $true
}
finally {
    if (-not $exportComplete) { Remove-Item -LiteralPath $clearPath -Force -ErrorAction SilentlyContinue }
    if ($null -ne $rawKey) { [Array]::Clear($rawKey, 0, $rawKey.Length) }
    $plainKey = $null
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $secure.Dispose()
}
```

Keep the DPAPI-protected source as a separate recovery copy. The exported plaintext key is temporary and must remain only on BitLocker storage with the restricted ACL. After creating the VPS service account and `/etc/temple-erp` directory below, transfer it into a RAM-backed directory over SSH/SFTP and install it as the service-owned mode-`0600` key file. The transfer commands are below.

For any newly generated session secret, transfer it into `/etc/temple-erp/erp.env` over an approved encrypted channel. The field key and `age` private identity are never in the backup configuration or SQL dump.

On the VPS, create the application account and protected configuration directory:

```bash
sudo adduser --system --group --home /opt/temple-erp temple-erp
sudo adduser --system --group --no-create-home cloudflared
sudo install -d -o root -g temple-erp -m 0750 /etc/temple-erp
sudo install -d -o root -g cloudflared -m 0750 /etc/cloudflared
```

Replace the host and account below. These commands transfer file bytes and never print them:

```powershell
$target = 'admin@vps.example.org'
$remoteStage = (& ssh.exe -T $target 'install -d -m 0700 "/run/lock/temple-erp-key-$(id -u)" && printf "/run/lock/temple-erp-key-%s\n" "$(id -u)"').Trim()
if ($LASTEXITCODE -ne 0 -or $remoteStage -notmatch '^/run/lock/temple-erp-key-\d+$') { throw 'Could not prepare the VPS RAM-backed key-transfer directory.' }
& scp.exe -p 'E:\secure-migration\field-encryption-key' "${target}:$remoteStage/field-encryption-key"
if ($LASTEXITCODE -ne 0) { throw 'Secure key transfer failed.' }
& ssh.exe -t $target "sudo install -o temple-erp -g temple-erp -m 0600 '$remoteStage/field-encryption-key' /etc/temple-erp/field-encryption-key && sudo -u temple-erp test -r /etc/temple-erp/field-encryption-key && rm -- '$remoteStage/field-encryption-key' && rmdir -- '$remoteStage'"
if ($LASTEXITCODE -ne 0) { throw 'Could not install or verify the protected VPS key file; remove any remaining staged file from /run.' }
```

The VPS key file must contain the exact base64-encoded 32-byte key. Its required ownership and mode are `temple-erp:temple-erp` and `600`. Do not put the key in `erp.env`, a command argument, the SQL dump, R2, a ticket, or chat. Remove the temporary BitLocker export after import and VPS key verification are complete; retain the DPAPI source and approved vault recovery copy.

Copy `.env.example` to `/etc/temple-erp/erp.env`; replace every placeholder locally and set permissions:

```bash
sudo install -o root -g temple-erp -m 0640 /path/to/erp.env /etc/temple-erp/erp.env
```

The DPAPI conversion step above installs `/etc/temple-erp/field-encryption-key`; verify it with `sudo stat -c '%U:%G %a %n' /etc/temple-erp/field-encryption-key`. It must be `temple-erp:temple-erp` mode `600` and contain the exact configured key bytes with no extra text. Confirm its format against `server/src/utils/sensitiveData.ts` on the release being deployed. Do not paste the key into a terminal command, ticket, or chat.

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

The application and backup client connect to MySQL over `127.0.0.1` TCP and use MySQL 8's `caching_sha2_password`. Keep MySQL bound to loopback as above; the app's `DB_ALLOW_PUBLIC_KEY_RETRIEVAL=true` and backup client's `get-server-public-key=1` allow password authentication without writing MySQL TLS secrets into the app. Do not enable this for a database listener reachable from an untrusted network.

## 4. Configure Cloudflare Tunnel, Access, and R2

1. Create a named Cloudflare Tunnel and install its credential JSON under `/etc/cloudflared/` owned by `cloudflared`, mode `0640`. Copy `deploy/cloudflared/config.yml.example` to `/etc/cloudflared/config.yml`; set the real tunnel UUID and credential path locally, then use mode `0640`.
2. Copy `deploy/nginx/temple-erp.conf` to `/etc/nginx/sites-available/temple-erp`, replace `erp.example.org`, symlink it into `/etc/nginx/sites-enabled/`, and disable the package's default site after confirming it is the stock default. Validate with `sudo nginx -t` and reload Nginx. Ensure no other server block listens on a public interface; this server listens only on `127.0.0.1:8080`.
3. Configure a Cloudflare Access self-hosted application for the exact ERP hostname. Require an `Allow` policy containing the exact email addresses of authorized staff; do not allow everyone or create a bypass policy. Select only the intended identity provider(s). Test that an authorized staff identity reaches the ERP login and an unauthorized identity is denied. Cloudflare Tunnel hides the origin IP but does not authenticate visitors by itself.
4. Configure the tunnel hostname to this loopback Nginx listener. Do not create a DNS record pointing directly at the VPS.
5. Create one private R2 bucket. R2 encrypts stored objects at rest with Cloudflare-managed keys; the recurring backup is not client-side encrypted. Configure `deploy/r2/daily-lifecycle.json` so only `daily/` objects expire after 30 days. The hourly snapshots are stored under `daily/YYYY-MM-DD/`, so this keeps up to about 720 hourly restore points. Configure native R2 Bucket Locks in the dashboard/API for `monthly/` with indefinite retention and `lock-test/` with a one-day test lock. Do not apply a lock to the whole bucket or `daily/`.
6. Use a dedicated R2 token scoped to object read/write on this one bucket; do not grant bucket configuration, lock, lifecycle, account administration, or unrelated-bucket access to the VPS.
7. Test Bucket Locks only with disposable objects under `lock-test/`. Confirm deletion and overwrite are refused by the short test rule before enabling monthly backups. Bucket locks protect objects from deletion/overwrite; test the dashboard settings and clean up only unprotected test objects.
8. Configure Healthchecks to expect an hourly timer schedule. Its ping URL belongs only in `/etc/temple-erp/backup.env`; the script pings only after the R2 uploads and size checks succeed. A physical monthly copy is optional and separate.

Cloudflare Bucket Locks are retention policy, not encryption. The backup archive is sent over HTTPS and protected at rest by Cloudflare-managed R2 encryption, but it is not encrypted client-side.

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

The checked-in JSON importer rejects non-loopback DB hosts, requires a database name containing `test`, and requires an empty database. It cannot safely import directly into production. Run preflight/import on the secured Windows migration workstation using a fresh local MySQL 8 database and the exact production field-encryption key. Do not bypass these guards or run the importer against the VPS.

From the repository on that workstation, build the server and create a fresh, empty local MySQL 8 test database named `temple_erp_final_test`. Set its connection values in the current PowerShell process only. Set `FIELD_ENCRYPTION_KEY` from the temporary BitLocker export without displaying it, and use the production key version. Never place either secret in command history or a repository `.env` file.

```powershell
$migrationComplete = $false
Push-Location server
try {
   & mysql.exe --host=127.0.0.1 --user=root --password -e "CREATE DATABASE temple_erp_final_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
   if ($LASTEXITCODE -ne 0) { throw 'Create a new, empty local test database before continuing.' }
   $env:DB_HOST = '127.0.0.1'
   $env:DB_PORT = '3306'
   $env:DB_NAME = 'temple_erp_final_test'
   $env:DB_USER = 'root'
   $dbPassword = Read-Host 'Local MySQL test password' -AsSecureString
   $dbPointer = [IntPtr]::Zero
   try {
       $dbPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbPassword)
       $env:DB_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbPointer)
   }
   finally {
       if ($dbPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbPointer) }
       $dbPassword.Dispose()
   }
   $env:DB_ALLOW_PUBLIC_KEY_RETRIEVAL = 'true'
   $env:FIELD_ENCRYPTION_KEY = (Get-Content -LiteralPath 'E:\secure-migration\field-encryption-key' -Raw).Trim()
   $env:FIELD_ENCRYPTION_KEY_VERSION = 'prod-v1'
   npm ci
   if ($LASTEXITCODE -ne 0) { throw 'Server dependency installation failed.' }
   npm run build
   if ($LASTEXITCODE -ne 0) { throw 'Server build failed.' }
   npm run preflight:json -- --source-dir 'E:\secure-migration\temple-data-copy'
   if ($LASTEXITCODE -ne 0) { throw 'JSON preflight failed.' }
   npm run migrate:db
   if ($LASTEXITCODE -ne 0) { throw 'Local test schema creation failed.' }
   npm run migrate:json -- --source-dir 'E:\secure-migration\temple-data-copy'
   if ($LASTEXITCODE -ne 0) { throw 'JSON import or reconciliation failed.' }
   npm run verify:encrypted-data
   if ($LASTEXITCODE -ne 0) { throw 'Local PAN/bank decryption verification failed.' }
   $migrationComplete = $true
}
finally {
   Remove-Item Env:FIELD_ENCRYPTION_KEY, Env:FIELD_ENCRYPTION_KEY_VERSION, Env:DB_ALLOW_PUBLIC_KEY_RETRIEVAL -ErrorAction SilentlyContinue
   if (-not $migrationComplete) {
       Remove-Item Env:DB_PASSWORD, Env:DB_USER, Env:DB_NAME, Env:DB_PORT, Env:DB_HOST -ErrorAction SilentlyContinue
   }
   Pop-Location
}
```

Save preflight/import counts and rupee totals on the secured migration volume. The importer verifies source totals in paise and relational counts; the verifier decrypts all PAN and bank fields without printing their values. Resolve any mismatch, invalid reference, duplicate, or decryption error before proceeding. Never paste source records or key material into a report.

Dump the validated staging database without `--databases`, so the dump contains table DDL/data but does not create or select the `_test` database on the VPS. This sequence keeps the temporary plaintext SQL only on BitLocker storage, checks each command, encrypts it with the VPS `age` recipient, and removes plaintext before transfer. Replace the example archive name and recipient; `mysqldump --password` prompts without putting the password in command history.

```powershell
$plainSql = 'E:\secure-migration\temple-erp-final.sql'
$gzipSql = 'E:\secure-migration\temple-erp-final.sql.gz'
$archive = 'E:\secure-migration\temple-erp-final.sql.gz.age'
$ageRecipient = (Get-Content -LiteralPath 'E:\secure-migration\age-recipient.txt' -Raw).Trim()
$archiveComplete = $false
try {
    if ((Test-Path -LiteralPath $plainSql) -or (Test-Path -LiteralPath $gzipSql) -or (Test-Path -LiteralPath $archive)) {
        throw 'Refusing to overwrite an existing export; choose fresh BitLocker-volume filenames.'
    }
    & mysqldump.exe --host=127.0.0.1 --port=$env:DB_PORT --user=$env:DB_USER --password `
      --single-transaction --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF `
      --default-character-set=utf8mb4 --hex-blob --result-file="$plainSql" $env:DB_NAME
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $plainSql) -or (Get-Item $plainSql).Length -eq 0) {
        throw 'The staging database dump failed.'
    }
    $gzipCommand = 'gzip.exe -n -c "' + $plainSql + '" > "' + $gzipSql + '"'
    & $env:ComSpec /d /s /c $gzipCommand
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $gzipSql) -or (Get-Item $gzipSql).Length -eq 0) {
        throw 'The SQL compression failed.'
    }
    & age.exe --encrypt --recipient $ageRecipient --output $archive $gzipSql
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $archive) -or (Get-Item $archive).Length -eq 0) {
        throw 'The age encryption failed.'
    }
    $archiveName = Split-Path -Leaf $archive
    $archiveHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
    [IO.File]::WriteAllText("$archive.sha256", "$archiveHash  $archiveName`n", [Text.Encoding]::ASCII)
    $archiveComplete = $true
}
finally {
    Remove-Item -LiteralPath $plainSql, $gzipSql -Force -ErrorAction SilentlyContinue
    Remove-Item Env:FIELD_ENCRYPTION_KEY, Env:FIELD_ENCRYPTION_KEY_VERSION, Env:DB_ALLOW_PUBLIC_KEY_RETRIEVAL, Env:DB_PASSWORD, Env:DB_USER, Env:DB_NAME, Env:DB_PORT, Env:DB_HOST -ErrorAction SilentlyContinue
    if (-not $archiveComplete) { Remove-Item -LiteralPath $archive, "$archive.sha256" -Force -ErrorAction SilentlyContinue }
}
```

Upload only `$archive` and its `.sha256` sidecar to the secured VPS over SSH/SFTP. This creates a private archive directory in the SSH account's home, transfers the two files, restricts their permissions, and checks the sidecar on the VPS before any restore:

```powershell
$target = 'admin@vps.example.org'
$remoteDir = (& ssh.exe -T $target 'install -d -m 0700 "$HOME/temple-restore" && printf "%s\n" "$HOME/temple-restore"').Trim()
if ($LASTEXITCODE -ne 0 -or $remoteDir -notmatch '^/home/[A-Za-z0-9._-]+/temple-restore$') {
    throw 'Could not prepare the private VPS archive directory.'
}
& scp.exe -p $archive "$archive.sha256" "${target}:$remoteDir/"
if ($LASTEXITCODE -ne 0) { throw 'Encrypted archive transfer failed.' }
$archiveName = Split-Path -Leaf $archive
& ssh.exe -T $target "chmod 0600 '$remoteDir/$archiveName' '$remoteDir/$archiveName.sha256' && cd '$remoteDir' && sha256sum --check '$archiveName.sha256'"
if ($LASTEXITCODE -ne 0) { throw 'VPS archive checksum verification failed.' }
```

Create the empty production database, then restore through a pipe so plaintext SQL is never written to disk:

```bash
cd "$HOME/temple-restore"
sha256sum --check temple-erp-final.sql.gz.age.sha256
sudo mysql -e "CREATE DATABASE temple_erp CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"
set -o pipefail
age --decrypt --identity /run/temple-restore/age-identity.txt temple-erp-final.sql.gz.age \
  | gzip -dc \
  | sudo mysql --default-character-set=utf8mb4 temple_erp
```

Install and permission-check the matching field key before running verification or starting the API:

```bash
sudo stat -c '%U:%G %a %n' /etc/temple-erp/field-encryption-key
sudo -u temple-erp test -r /etc/temple-erp/field-encryption-key
sudo systemd-run --wait --pipe --collect --unit=temple-erp-data-verify \
  --property=User=temple-erp --property=Group=temple-erp \
  --property=WorkingDirectory=/opt/temple-erp/current/server \
  --property=EnvironmentFile=/etc/temple-erp/erp.env \
  --property=Environment=FIELD_ENCRYPTION_KEY_FILE=/etc/temple-erp/field-encryption-key \
  /usr/bin/node /opt/temple-erp/current/server/dist/scripts/verifyEncryptedData.js --allow-production
```

The explicit production flag is accepted only on Linux when `DB_NAME` is exactly `temple_erp`. The read-only verifier loads the protected key and attempts authenticated decryption of all stored PAN and bank fields; it reports only category/count results and fails on any decryption error. Compare its counts and all per-type receipt counts/totals against the saved local reports before starting the API. Do not display or log PAN/bank values.

The aggregate financial comparison can be read without exposing devotee data:

```bash
sudo mysql temple_erp -e "SELECT receipt_type, COUNT(*) AS receipt_count, SUM(total_amount) AS rupees FROM financial_receipts GROUP BY receipt_type ORDER BY receipt_type;"
```

There are no application-managed upload directories in this release. If uploads are introduced later, add their persistent path to backups and restore tests before enabling the feature. Retain the protected pre-import JSON snapshot separately until the temple has approved reconciliation and retention; never place it unencrypted in R2.

## 7. Configure hourly cloud backups and optional physical copy

The VPS writes one compressed archive each hour (with up to a two-minute scheduling delay) under `daily/YYYY-MM-DD/`. It also writes one daily snapshot under `monthly/YYYY-MM/YYYY-MM-DD/`. The `daily/` lifecycle expires each hourly object 30 days after its creation, giving about 720 hourly restore points. Objects under `monthly/` have no expiry and are locked indefinitely, so this retains about 365 daily snapshots per year. The same daily snapshot exists in both prefixes during its first 30 days. There is no VPN, network share, or drive mount on the VPS. R2 encrypts objects at rest with Cloudflare-managed keys, but a person or token with R2 read access can download and read the database backup. The exact ERP field-encryption key remains important for reading encrypted PAN and bank fields after a restore; keep it in the MFA-protected password-manager vault described in section 1.

Install the backup configuration files with root ownership and mode `0640`. Create a writable temporary backup directory:

```bash
sudo install -d -o temple-erp -g temple-erp -m 0700 /var/lib/temple-erp-backups
sudo chown root:temple-erp /etc/temple-erp/backup.env /etc/temple-erp/backup.cnf
sudo chmod 0640 /etc/temple-erp/backup.env /etc/temple-erp/backup.cnf
```

The script streams `mysqldump` through gzip, uploads each hourly archive and SHA-256 sidecar to `daily/YYYY-MM-DD/`, and verifies object size. The first successful backup of each IST day also stores one daily snapshot and sidecar under `monthly/YYYY-MM/YYYY-MM-DD/`. The daily state is recorded only after that upload is verified, so if it fails or the VPS is offline, the next hourly run retries it; later hourly runs that day do not create more permanent monthly copies. Do not rerun an intentionally forced monthly job with the same object name: indefinite Bucket Locks reject overwrites. Monthly-prefix objects have no expiry; hourly objects under `daily/` expire after 30 days. Bucket Locks protect monthly objects from deletion/overwrite, but are not encryption.

The following physical-drive procedure is optional. Skip it for cloud-only operation; do not wait for a physical drive before setting up and testing the R2 backups. If a drive is acquired later, use a temporary R2 token scoped to read/list for this bucket, verify the checksum before and after copying, and revoke the token afterward.

```powershell
$ErrorActionPreference = 'Stop'
$accountId = 'CLOUDFLARE_ACCOUNT_ID'
$bucket = 'PRIVATE_BUCKET_NAME'
$month = 'YYYY-MM'
$day = 'YYYY-MM-DD'
$endpoint = "https://$accountId.r2.cloudflarestorage.com"
$downloadDir = "E:\temple-monthly\$month\$day"
if ($month -notmatch '^\d{4}-(0[1-9]|1[0-2])$') { throw 'Month must use YYYY-MM format.' }
if ($day -notmatch '^\d{4}-\d{2}-\d{2}$' -or $day.Substring(0, 7) -ne $month) { throw 'Day must use YYYY-MM-DD and match the selected month.' }
New-Item -ItemType Directory -Path $downloadDir -Force | Out-Null
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls.exe $downloadDir /inheritance:r /grant:r "*${sid}:(F)" '*S-1-5-18:(F)' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Could not restrict the BitLocker download directory ACL.' }
try {
    $env:AWS_ACCESS_KEY_ID = Read-Host 'Temporary R2 read-only access key ID'
    $secret = Read-Host 'Temporary R2 secret access key' -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try { $env:AWS_SECRET_ACCESS_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
        $secret.Dispose()
    }
    $env:AWS_DEFAULT_REGION = 'auto'
    $env:AWS_EC2_METADATA_DISABLED = 'true'
    aws s3 ls "s3://$bucket/monthly/$month/$day/" --endpoint-url $endpoint
    if ($LASTEXITCODE -ne 0) { throw 'Could not list the selected daily monthly R2 prefix.' }
    $archiveName = 'temple-erp-REPLACE_WITH_EXACT_LISTED_NAME.sql.gz'
    if ($archiveName -notmatch '^temple-erp-[0-9T.-]+-IST\.sql\.gz$') { throw 'Set the exact archive name shown by the R2 listing.' }
    $objectKey = "monthly/$month/$day/$archiveName"
    $archive = Join-Path $downloadDir $archiveName
    $sidecar = "$archive.sha256"
    if ((Test-Path -LiteralPath $archive) -or (Test-Path -LiteralPath $sidecar)) { throw 'Refusing to overwrite an existing download; inspect it first.' }
    aws s3 cp --only-show-errors --endpoint-url $endpoint "s3://$bucket/$objectKey" $archive
    if ($LASTEXITCODE -ne 0) { throw 'R2 archive download failed.' }
    aws s3 cp --only-show-errors --endpoint-url $endpoint "s3://$bucket/$objectKey.sha256" $sidecar
    if ($LASTEXITCODE -ne 0) { throw 'R2 checksum sidecar download failed.' }
    $expected = (Get-Content -LiteralPath $sidecar -Raw).Trim().Split()[0].ToLowerInvariant()
    $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $archive).Hash.ToLowerInvariant()
    if ($expected -notmatch '^[0-9a-f]{64}$' -or $actual -ne $expected) { throw 'Downloaded archive checksum failed.' }

    $templeDrive = 'F:\Temple ERP Backups'
    $driveMonth = Join-Path $templeDrive $month
    New-Item -ItemType Directory -Path $driveMonth -Force | Out-Null
    $driveArchive = Join-Path $driveMonth $archiveName
    $driveSidecar = "$driveArchive.sha256"
    if ((Test-Path -LiteralPath $driveArchive) -or (Test-Path -LiteralPath $driveSidecar)) { throw 'Refusing to overwrite an existing temple-drive copy; inspect it first.' }
    Copy-Item -LiteralPath $archive, $sidecar -Destination $driveMonth
    $driveExpected = (Get-Content -LiteralPath $driveSidecar -Raw).Trim().Split()[0].ToLowerInvariant()
    $driveActual = (Get-FileHash -Algorithm SHA256 -LiteralPath $driveArchive).Hash.ToLowerInvariant()
    if ($driveExpected -notmatch '^[0-9a-f]{64}$' -or $driveActual -ne $driveExpected) { throw 'Temple-drive copy checksum failed; do not mark the monthly copy complete.' }
}
finally {
    Remove-Item Env:AWS_ACCESS_KEY_ID, Env:AWS_SECRET_ACCESS_KEY, Env:AWS_DEFAULT_REGION, Env:AWS_EC2_METADATA_DISABLED -ErrorAction SilentlyContinue
}
```

Keep the compressed archive and sidecar together on the temple drive. Revoke the temporary R2 token after the copy and record the month, object name, checksum result, and operator—never the credentials or key material.

Run one supervised manual test before enabling the timer:

```bash
sudo systemctl start temple-erp-backup.service
sudo systemctl status temple-erp-backup.service
sudo journalctl -u temple-erp-backup.service --since today
```

Use the documented `BACKUP_MONTH=YYYY-MM` only when intentionally testing the monthly path in a disposable bucket; it forces a daily snapshot under that month even if a snapshot for that day already exists. Confirm R2 archive sizes/checksums, test a decompress-and-restore into a disposable database, confirm the monthly R2 archive, and confirm the Healthchecks success ping occurred last. Never test a restore over the live database. Then enable the timer and verify it:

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

- [ ] Cloudflare Access protects the exact ERP hostname, allows only approved staff emails, and has no public bypass; every staff member also has a separate ERP account and a unique, strong password.
- [ ] Hostinger firewall and UFW allow inbound SSH only; Nginx, API, Next.js, and MySQL are loopback-only.
- [ ] `erp.env`, backup credentials, tunnel credentials, and field-encryption key have restrictive permissions and are not in Git.
- [ ] App and backup MySQL accounts have only the listed database-scoped grants.
- [ ] The copied-data preflight/import counts and money totals match the final production totals; duplicate or inconsistent source data was resolved.
- [ ] Login, donations, sales, miscellaneous receipts, coupons, cancellations, and report totals were checked by staff.
- [ ] `curl -fsS http://127.0.0.1:4000/health` returns healthy; stopping MySQL makes it return HTTP 503. The public hostname serves the ERP login over HTTPS only after Cloudflare Access authentication.
- [ ] Confirm `sudo ss -ltnp` shows only loopback for 3000, 4000, 8080, and 3306.
- [ ] Backup test decompresses and restores into a disposable database, checksum passes, Healthchecks receives success only after completion, and field-key decryption works.
- [ ] Monthly R2 Bucket Lock is verified; if a physical copy is used, its checksum also matches.
- [ ] Reboot test confirms MySQL, Nginx, ERP, Cloudflared, and the backup timer start automatically.
- [ ] Graceful-shutdown test on Linux: run `sudo systemctl stop temple-erp`, inspect `sudo journalctl -u temple-erp --since '-5 minutes'`, confirm API/Next ports close without a systemd timeout or forced kill, then run `sudo systemctl start temple-erp` and confirm health is restored.
- [ ] The exact field key can be recovered from the MFA-protected vault, and vault recovery codes are stored separately.

## 9. Update and rollback

1. Schedule a maintenance window, verify a recent encrypted backup and its restore test, and record the current release ID.
2. Clone the reviewed tag/commit into a new `/opt/temple-erp/releases/<release-id>` directory. Never build over the active release.
3. Run `npm ci`, the backend build, and the frontend production build in that release. Set `NEXT_PUBLIC_API_BASE_URL=/api` at frontend build time.
4. Review any database migration and its compatibility/rollback plan before applying it. Take an additional backup immediately before schema changes. Do not assume reverting application code reverses a database migration.
5. After validating the new release, atomically switch `/opt/temple-erp/current` to it, then restart `temple-erp` and check health, staff login, and core totals.
6. If the application fails, switch `current` back to the previous release and restart the service. If a database migration makes the old version incompatible, stop writes and restore the pre-update database backup only under the approved recovery plan; never improvise destructive SQL.
7. Keep the previous release until the update and its next backup are verified. Do not delete the original JSON data or alter it as part of application updates.

See [RESTORE.md](./RESTORE.md) for a new-VPS recovery procedure.
