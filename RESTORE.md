# Restore the Temple ERP on a new VPS

This procedure assumes the replacement server is authorized, hardened, and running Ubuntu LTS, MySQL 8, and the required application runtime. Use a private maintenance window. Never restore customer/temple data into a public or disposable system.

## Recovery items

Before starting, retrieve through the temple's approved secure process:

- A verified compressed database archive (`.sql.gz`) from R2 (`daily/YYYY-MM-DD/` or `monthly/YYYY-MM/YYYY-MM-DD/`) or the temple's external monthly copy.
- The exact `FIELD_ENCRYPTION_KEY` used by the source database from its separate safe copy.
- The matching application release/configuration, MySQL credentials, Cloudflare Tunnel credentials, and Access/DNS recovery details.
- The backup archive's `.sha256` sidecar and the preflight/import reconciliation report.

The field-encryption key is not stored in the database archive. If it is missing or incorrect, stop; do not generate a replacement and overwrite encrypted values.

## 1. Secure and prepare the new VPS

Follow [DEPLOY.md](./DEPLOY.md) sections 1 through 5 to:

1. Harden SSH and firewall; expose SSH only.
2. Set `Asia/Kolkata`, create the 2 GB swap file, and install the loopback-only MySQL config.
3. Create the empty `utf8mb4` database and least-privilege app/backup accounts.
4. Install Nginx, Cloudflared, Node.js, PM2, application files, and systemd units.
5. Install `/etc/temple-erp/erp.env`, but keep `temple-erp` stopped until the database and key are restored.

Install the field-encryption key to `/etc/temple-erp/field-encryption-key`, owned by `temple-erp:temple-erp` and mode `0600`. Transfer it only over an approved encrypted channel. Verify locally that the service account can read it without printing it:

```bash
sudo -u temple-erp test -r /etc/temple-erp/field-encryption-key
sudo stat -c '%U:%G %a %n' /etc/temple-erp/field-encryption-key
```

The expected ownership and mode are `temple-erp:temple-erp` and `600`. Never put the key into the database, R2 bucket, shell history, or source tree.

## 2. Download and verify an archive

Use a separate, temporary private R2 credential with read access to the selected bucket, or retrieve the encrypted archive from the temple drive. Do not grant the VPS backup token broader access just for restore. Download both archive and matching checksum sidecar to a restricted directory:

```bash
install -d -m 0700 "$HOME/temple-restore"
cd "$HOME/temple-restore"
# Download archive and its .sha256 sidecar using the approved R2 method.
sha256sum --check temple-erp-ARCHIVE.sql.gz.sha256
```

If the checksum fails, the sidecar is missing, or archive identity/date is unclear, stop and retrieve another verified copy.

## 3. Restore without writing plaintext SQL to disk

Ensure the target `temple_erp` database is empty. If it is not empty, do not overwrite or drop it; isolate it and follow the incident/recovery approval process. Import the compressed SQL archive as a stream so plaintext SQL is not written to disk:

```bash
set -o pipefail
if ! gzip -dc temple-erp-ARCHIVE.sql.gz | sudo mysql --default-character-set=utf8mb4 temple_erp; then
    echo "Restore failed; keep the database isolated for investigation." >&2
    exit 1
fi
```

The SQL stream is sensitive while in memory; run this only on the secured VPS over a trusted session.

Create/recreate the least-privilege MySQL users separately as documented in [DEPLOY.md](./DEPLOY.md#3-create-least-privilege-mysql-accounts); MySQL account grants are not restored from the application database dump.

## 4. Verify before opening access

1. Keep the ERP and public hostname unavailable to staff until verification is complete.
2. Keep the application stopped. Confirm the protected key file is owned by `temple-erp:temple-erp`, mode `600`, and readable by the service account.
3. Confirm restored schema metadata and table counts. Compare every receipt type's count and `SUM(total_amount)` against the approved preflight/import report. Investigate any difference before opening access.
4. Run the production-only, read-only PAN/bank decrypt verification on the VPS. It prints category counts only; it never prints decrypted values:

   ```bash
   sudo systemd-run --wait --pipe --collect --unit=temple-erp-data-verify \
     --property=User=temple-erp --property=Group=temple-erp \
     --property=WorkingDirectory=/opt/temple-erp/current/server \
     --property=EnvironmentFile=/etc/temple-erp/erp.env \
     --property=Environment=FIELD_ENCRYPTION_KEY_FILE=/etc/temple-erp/field-encryption-key \
     /usr/bin/node /opt/temple-erp/current/server/dist/scripts/verifyEncryptedData.js --allow-production
   ```

   The production flag works only on Linux with `DB_NAME=temple_erp`. The verifier loads the protected key and attempts authenticated decryption for every encrypted PAN and bank field; any missing key or decryption error fails the command.
5. Start the API. Its normal startup loads and validates the protected Linux key file; confirm it starts successfully and check `http://127.0.0.1:8080/health` returns healthy. Confirm a controlled MySQL outage returns 503.
6. Start Next.js, Cloudflared, and Access-protected routing. Confirm only exact `/health` is publicly reachable without Access.
7. Have authorized staff verify a small, approved set of records and totals through the protected UI before resuming transactions. Do not expose PAN/bank values in logs or reports.

If any check fails, stop writes and preserve the failed restore for investigation. Do not reinitialize or overwrite the only valid archive.

## 5. Resume operations and rebuild backups

After verification and approval:

```bash
sudo systemctl enable --now nginx mysql temple-erp cloudflared temple-erp-backup.timer
sudo systemctl status temple-erp nginx mysql cloudflared temple-erp-backup.timer
```

Run a fresh compressed R2 backup and test restoring it into a separate disposable database before closing the recovery event. Each month, an authorized operator manually downloads the monthly R2 archive and checksum sidecar, verifies SHA-256, copies both to the temple's physical drive, and verifies the copied archive checksum again. Do not configure a VPN mount or network drive on the VPS.

Retain the field-encryption key in a controlled offline location. Retain the source JSON snapshot and reconciliation report according to temple policy; routine SQL backups do not include source JSON or application uploads.
