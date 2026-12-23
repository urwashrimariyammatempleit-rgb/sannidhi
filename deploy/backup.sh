#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
    printf 'Temple ERP backup failed: %s\n' "$1" >&2
    exit 1
}

: "${DB_NAME:?Set DB_NAME in /etc/temple-erp/backup.env}"
: "${R2_ACCOUNT_ID:?Set R2_ACCOUNT_ID in /etc/temple-erp/backup.env}"
: "${R2_BUCKET:?Set R2_BUCKET in /etc/temple-erp/backup.env}"
: "${R2_ACCESS_KEY_ID:?Set the bucket-scoped R2 access key}"
: "${R2_SECRET_ACCESS_KEY:?Set the bucket-scoped R2 secret}"
: "${AGE_RECIPIENT:?Set the age public recipient}"
: "${HEALTHCHECKS_PING_URL:?Set the Healthchecks success ping URL}"
: "${MONTHLY_DRIVE_MOUNT:?Set the temple external-drive mount path}"

MYSQL_CNF_FILE="${MYSQL_CNF_FILE:-/etc/temple-erp/backup.cnf}"
BACKUP_TMP_DIR="${BACKUP_TMP_DIR:-/var/lib/temple-erp-backups}"

for command_name in mysqldump gzip age aws curl sha256sum mountpoint install stat; do
    command -v "$command_name" >/dev/null 2>&1 || fail "required command is missing: $command_name"
done

[[ -r "$MYSQL_CNF_FILE" ]] || fail "MySQL client credentials file is not readable"
[[ "$DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || fail "DB_NAME contains unsupported characters"
[[ "$R2_ACCOUNT_ID" =~ ^[A-Za-z0-9]+$ ]] || fail "R2_ACCOUNT_ID contains unsupported characters"
[[ "$R2_BUCKET" =~ ^[a-z0-9.-]+$ ]] || fail "R2_BUCKET contains unsupported characters"
[[ "$AGE_RECIPIENT" =~ ^age1[[:alnum:]]+$ ]] || fail "AGE_RECIPIENT is not a valid age recipient"
[[ "$HEALTHCHECKS_PING_URL" == https://* ]] || fail "Healthchecks URL must use HTTPS"

export AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID"
export AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY"
export AWS_DEFAULT_REGION=auto
export AWS_EC2_METADATA_DISABLED=true

endpoint="https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com"
today_ist="$(TZ=Asia/Kolkata date +%F)"
time_ist="$(TZ=Asia/Kolkata date +%Y%m%dT%H%M%S%N)"
archive_name="temple-erp-${time_ist}-$$-IST.sql.gz.age"
backup_month="${BACKUP_MONTH:-}"
monthly_state_file="${BACKUP_TMP_DIR%/}/monthly-last-success"

install -d -m 0700 "$BACKUP_TMP_DIR"
if [[ -z "$backup_month" ]]; then
    current_month="${today_ist:0:7}"
    last_successful_month="$(cat "$monthly_state_file" 2>/dev/null || true)"
    if [[ "${today_ist##*-}" == "01" || "$last_successful_month" != "$current_month" ]]; then
        backup_month="$current_month"
    fi
fi
if [[ -n "$backup_month" && ! "$backup_month" =~ ^[0-9]{4}-(0[1-9]|1[0-2])$ ]]; then
    fail "BACKUP_MONTH must use YYYY-MM format"
fi

work_dir="$(mktemp -d "${BACKUP_TMP_DIR%/}/run.XXXXXXXX")"
trap 'rm -rf -- "$work_dir"' EXIT

archive="$work_dir/$archive_name"
checksum="$archive.sha256"

printf 'Creating encrypted backup for %s.\n' "$today_ist"
mysqldump \
    --defaults-extra-file="$MYSQL_CNF_FILE" \
    --single-transaction \
    --skip-lock-tables \
    --no-tablespaces \
    --set-gtid-purged=OFF \
    --default-character-set=utf8mb4 \
    --hex-blob \
    "$DB_NAME" |
    gzip -n -c |
    age --encrypt --recipient "$AGE_RECIPIENT" > "$archive"

[[ -s "$archive" ]] || fail "encrypted dump is empty"
archive_bytes="$(stat -c '%s' "$archive")"
archive_hash="$(sha256sum "$archive" | awk '{print $1}')"
printf '%s  %s\n' "$archive_hash" "$archive_name" > "$checksum"

aws s3 cp --only-show-errors --endpoint-url "$endpoint" \
    "$archive" "s3://${R2_BUCKET}/daily/${archive_name}"
aws s3 cp --only-show-errors --endpoint-url "$endpoint" \
    "$checksum" "s3://${R2_BUCKET}/daily/${archive_name}.sha256"
verify_daily_bytes="$(aws s3api head-object --endpoint-url "$endpoint" \
    --bucket "$R2_BUCKET" --key "daily/${archive_name}" \
    --query ContentLength --output text)"
[[ "$verify_daily_bytes" == "$archive_bytes" ]] || fail "R2 daily object size verification failed"

if [[ -n "$backup_month" ]]; then
    monthly_key="monthly/${backup_month}/${archive_name}"
    aws s3 cp --only-show-errors --endpoint-url "$endpoint" \
        "$archive" "s3://${R2_BUCKET}/${monthly_key}"
    aws s3 cp --only-show-errors --endpoint-url "$endpoint" \
        "$checksum" "s3://${R2_BUCKET}/${monthly_key}.sha256"
    verify_monthly_bytes="$(aws s3api head-object --endpoint-url "$endpoint" \
        --bucket "$R2_BUCKET" --key "$monthly_key" \
        --query ContentLength --output text)"
    [[ "$verify_monthly_bytes" == "$archive_bytes" ]] || fail "R2 monthly object size verification failed"

    if ! mountpoint -q "$MONTHLY_DRIVE_MOUNT"; then
        fail "monthly R2 copy succeeded, but the temple external drive is not mounted"
    fi
    [[ -d "$MONTHLY_DRIVE_MOUNT" ]] || fail "monthly-drive mount path is not a directory"
    drive_month_dir="${MONTHLY_DRIVE_MOUNT%/}/${backup_month}"
    install -d -m 0700 "$drive_month_dir"
    install -m 0600 "$archive" "$drive_month_dir/$archive_name"
    install -m 0600 "$checksum" "$drive_month_dir/$archive_name.sha256"
    (
        cd "$drive_month_dir"
        sha256sum --check "$archive_name.sha256"
    ) || fail "temple external-drive checksum verification failed"
    sync
    printf '%s\n' "$backup_month" > "$work_dir/monthly-last-success"
    install -m 0600 "$work_dir/monthly-last-success" "$monthly_state_file"
fi

printf 'Backup upload and required local mirror completed for %s.\n' "$today_ist"
if ! printf 'url = "%s"\n' "$HEALTHCHECKS_PING_URL" |
    curl --config - --fail --silent --max-time 10 >/dev/null 2>&1; then
    fail "backup completed, but Healthchecks success ping failed"
fi
