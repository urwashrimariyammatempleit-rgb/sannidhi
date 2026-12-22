import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { RowDataPacket } from 'mysql2'
import { closeMysqlPool, getMysqlPool } from '../config/mysql.js'

const migrationsDirectory = resolve(dirname(fileURLToPath(import.meta.url)), '../../migrations')

type MigrationRow = RowDataPacket & { checksum: string }

async function run(): Promise<void> {
  const pool = getMysqlPool()
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_name VARCHAR(190) PRIMARY KEY,
      checksum CHAR(64) NOT NULL,
      applied_at DATETIME(3) NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `)

  const migrationNames = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
    .sort()
  if (migrationNames.length === 0) {
    throw new Error('No valid SQL migration files were found.')
  }

  for (const name of migrationNames) {
    const sql = await readFile(resolve(migrationsDirectory, name), 'utf8')
    const checksum = createHash('sha256').update(sql).digest('hex')
    const [rows] = await pool.execute<MigrationRow[]>(
      'SELECT checksum FROM schema_migrations WHERE migration_name = ?',
      [name],
    )
    if (rows.length > 0) {
      if (rows[0].checksum !== checksum) {
        throw new Error(`Applied migration ${name} differs from its recorded checksum.`)
      }
      continue
    }

    for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
      await pool.query(statement)
    }
    await pool.execute(
      'INSERT INTO schema_migrations (migration_name, checksum, applied_at) VALUES (?, ?, UTC_TIMESTAMP(3))',
      [name, checksum],
    )
    console.info(`Applied database migration ${name}.`)
  }
}

run()
  .catch((error: unknown) => {
    console.error('Database migration failed.')
    if (error instanceof Error) console.error(error.message)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeMysqlPool()
  })
