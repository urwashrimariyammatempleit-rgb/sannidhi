import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise'
import type { ExecuteValues } from 'mysql2'

let pool: Pool | undefined

function getRequiredSetting(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`Missing required database configuration: ${name}.`)
  return value
}

export function getMysqlPool(): Pool {
  if (pool) return pool
  const connectionLimit = Number(process.env.DB_POOL_SIZE ?? 6)
  if (!Number.isSafeInteger(connectionLimit) || connectionLimit < 1 || connectionLimit > 12) {
    throw new Error('DB_POOL_SIZE must be a whole number between 1 and 12.')
  }
  pool = mysql.createPool({
    host: getRequiredSetting('DB_HOST'),
    port: Number(process.env.DB_PORT ?? 3306),
    user: getRequiredSetting('DB_USER'),
    password: getRequiredSetting('DB_PASSWORD'),
    database: getRequiredSetting('DB_NAME'),
    charset: 'utf8mb4',
    timezone: 'Z',
    waitForConnections: true,
    connectionLimit,
    queueLimit: 0,
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true',
    decimalNumbers: false,
    supportBigNumbers: true,
    bigNumberStrings: true,
  })
  return pool
}

export async function closeMysqlPool(): Promise<void> {
  if (!pool) return
  const current = pool
  pool = undefined
  await current.end()
}

function isRetryableTransactionError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  const code = error.code
  return code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT'
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export async function withMysqlTransaction<T>(
  operation: (connection: PoolConnection) => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  if (!Number.isSafeInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 5) {
    throw new Error('MySQL transaction retry attempts must be between 1 and 5.')
  }

  for (let attempt = 1; ; attempt += 1) {
    const connection = await getMysqlPool().getConnection()
    try {
      await connection.beginTransaction()
      const result = await operation(connection)
      await connection.commit()
      return result
    } catch (error) {
      try {
        await connection.rollback()
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], 'MySQL transaction and rollback both failed.')
      }
      if (!isRetryableTransactionError(error) || attempt >= maxAttempts) throw error
      await wait(20 * 2 ** (attempt - 1) + Math.floor(Math.random() * 25))
    } finally {
      connection.release()
    }
  }
}

export async function queryRows<T extends RowDataPacket>(
  sql: string,
  values: ExecuteValues[] = [],
): Promise<T[]> {
  const [rows] = await getMysqlPool().execute<T[]>(sql, values)
  return rows
}
