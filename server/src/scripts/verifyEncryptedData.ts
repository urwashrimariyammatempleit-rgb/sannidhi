import type { RowDataPacket } from 'mysql2'
import { closeMysqlPool, getMysqlPool } from '../config/mysql.js'
import { decryptSensitiveField, loadSensitiveDataKey } from '../utils/sensitiveData.js'

type EncryptedRow = RowDataPacket & {
  ciphertext: Buffer
  nonce: Buffer
  auth_tag: Buffer
  key_version: string
}

const encryptedFieldQueries = [
  ['sevedar PAN fields', 'SELECT pan_ciphertext AS ciphertext, pan_nonce AS nonce, pan_auth_tag AS auth_tag, pan_key_version AS key_version FROM sevedars'],
  ['bank account fields', 'SELECT account_ciphertext AS ciphertext, account_nonce AS nonce, account_auth_tag AS auth_tag, account_key_version AS key_version FROM banks'],
  ['Nitya receipt PAN snapshots', 'SELECT sevedar_pan_ciphertext AS ciphertext, sevedar_pan_nonce AS nonce, sevedar_pan_auth_tag AS auth_tag, sevedar_pan_key_version AS key_version FROM nitya_seva_bookings'],
  ['Shashwatha receipt PAN snapshots', 'SELECT sevedar_pan_ciphertext AS ciphertext, sevedar_pan_nonce AS nonce, sevedar_pan_auth_tag AS auth_tag, sevedar_pan_key_version AS key_version FROM shashwatha_seva_bookings'],
  ['donation receipt PAN snapshots', 'SELECT sevedar_pan_ciphertext AS ciphertext, sevedar_pan_nonce AS nonce, sevedar_pan_auth_tag AS auth_tag, sevedar_pan_key_version AS key_version FROM donation_bookings'],
  ['miscellaneous receipt PAN snapshots', 'SELECT sevedar_pan_ciphertext AS ciphertext, sevedar_pan_nonce AS nonce, sevedar_pan_auth_tag AS auth_tag, sevedar_pan_key_version AS key_version FROM miscellaneous_receipts'],
  ['receipt bank account snapshots', `SELECT bank_account_ciphertext AS ciphertext, bank_account_nonce AS nonce, bank_account_auth_tag AS auth_tag, bank_account_key_version AS key_version FROM receipt_payments WHERE bank_account_ciphertext IS NOT NULL`],
  ['sales bank account snapshots', `SELECT bank_account_ciphertext AS ciphertext, bank_account_nonce AS nonce, bank_account_auth_tag AS auth_tag, bank_account_key_version AS key_version FROM sales_transactions WHERE bank_account_ciphertext IS NOT NULL`],
] as const

async function run(): Promise<void> {
  const args = process.argv.slice(2)
  if (args.some((argument) => argument !== '--allow-production')) {
    throw new Error('Usage: verifyEncryptedData.js [--allow-production]')
  }
  const database = process.env.DB_NAME?.trim()
  const isTestDatabase = database?.toLowerCase().includes('test') ?? false
  const isApprovedProductionRun =
    args.includes('--allow-production') &&
    process.platform === 'linux' &&
    database === 'temple_erp'
  if (!isTestDatabase && !isApprovedProductionRun) {
    throw new Error('Encrypted-data verification requires a test database; production requires Linux and --allow-production.')
  }

  await loadSensitiveDataKey()
  const pool = getMysqlPool()
  let verified = 0
  for (const [label, sql] of encryptedFieldQueries) {
    const [rows] = await pool.execute<EncryptedRow[]>(sql)
    for (const row of rows) {
      decryptSensitiveField({
        ciphertext: row.ciphertext,
        nonce: row.nonce,
        authTag: row.auth_tag,
        keyVersion: row.key_version,
      })
      verified += 1
    }
    console.info(`Verified encrypted ${label}: ${rows.length} records.`)
  }
  if (verified === 0) throw new Error('No encrypted fields were found to verify.')
}

run()
  .catch((error: unknown) => {
    const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
      ? ` (${error.code})`
      : ''
    console.error(`Encrypted-data verification failed${code}.`)
    if (error instanceof Error && !('code' in error)) console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeMysqlPool()
  })
