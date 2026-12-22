import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  jsonFiles,
  resolveJsonMigrationSource,
  summarizeSource,
  type JsonMigrationSource,
} from './jsonMigrationData.js'

async function run(): Promise<void> {
  const sourceDirectory = await resolveJsonMigrationSource(process.argv[2] === '--source-dir' ? process.argv[3] : undefined)
  const source: JsonMigrationSource = new Map()
  for (const name of jsonFiles) {
    const parsed: unknown = JSON.parse(await readFile(resolve(sourceDirectory, name), 'utf8'))
    source.set(name, parsed)
  }

  const summary = summarizeSource(source)
  console.info(`Validated ${summary.files} JSON files from the copied-data directory.`)
  console.info(`Record counts: ${JSON.stringify(summary.records)}`)
  console.info(`Financial totals in paise: ${JSON.stringify(summary.totalsPaise)}`)
}

run().catch((error: unknown) => {
  console.error('JSON migration preflight failed.')
  if (error instanceof Error) console.error(error.message)
  process.exitCode = 1
})
