import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const storageDirectory = dirname(fileURLToPath(import.meta.url))

export const salesItemsFilePath = resolve(storageDirectory, '../../data/sales-items.json')
export const salesTransactionsFilePath = resolve(
  storageDirectory,
  '../../data/sales-transactions.json',
)

let writeQueue: Promise<void> = Promise.resolve()

export async function readJsonArray<T>(
  filePath: string,
  isValid: (value: unknown) => value is T,
  label: string,
): Promise<T[]> {
  let contents: string
  try {
    contents = await readFile(filePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }

  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isValid)) {
    throw new Error(`The local ${label} data file has an invalid format.`)
  }
  return parsed
}

export async function writeJsonArray(filePath: string, records: unknown[]): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, filePath)
}

// Item and transaction writes share one queue so deletes cannot race with bills.
export function serializeSalesWrite<T>(operation: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(operation, operation)
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}
