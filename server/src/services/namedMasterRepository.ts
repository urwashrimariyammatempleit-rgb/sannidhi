import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NamedMasterEntry, NamedMasterInput } from '../models/namedMaster.js'
import { serializeMasterWrite } from './masterWriteQueue.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))

export class NamedMasterNotFoundError extends Error {
  constructor(masterLabel: string) {
    super(`${masterLabel} entry not found.`)
    this.name = 'NamedMasterNotFoundError'
  }
}

export class NamedMasterDuplicateNameError extends Error {
  constructor(masterLabel: string) {
    super(`A ${masterLabel} entry with this name already exists.`)
    this.name = 'NamedMasterDuplicateNameError'
  }
}

export type NamedMasterRepository = {
  list(): Promise<NamedMasterEntry[]>
  create(input: NamedMasterInput): Promise<NamedMasterEntry>
  update(id: string, input: NamedMasterInput): Promise<NamedMasterEntry>
  remove(id: string): Promise<void>
}

function isNamedMasterEntry(value: unknown): value is NamedMasterEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.id === 'string' &&
    typeof entry.name === 'string' &&
    typeof entry.createdAt === 'string' &&
    typeof entry.updatedAt === 'string'
  )
}

function nameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('en-US')
}

export function createNamedMasterRepository(
  masterLabel: string,
  dataFileName: string,
): NamedMasterRepository {
  const dataFilePath = resolve(repositoryDirectory, '../../data', dataFileName)

  async function readEntries(): Promise<NamedMasterEntry[]> {
    let contents: string
    try {
      contents = await readFile(dataFilePath, 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
      throw error
    }

    const parsed: unknown = JSON.parse(contents)
    if (!Array.isArray(parsed) || !parsed.every(isNamedMasterEntry)) {
      throw new Error(`The local ${masterLabel} data file has an invalid format.`)
    }
    return parsed
  }

  async function writeEntries(entries: NamedMasterEntry[]): Promise<void> {
    await mkdir(dirname(dataFilePath), { recursive: true })
    const temporaryPath = `${dataFilePath}.${randomUUID()}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(entries, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    })
    await rename(temporaryPath, dataFilePath)
  }

  function assertUniqueName(
    entries: NamedMasterEntry[],
    name: string,
    exceptId?: string,
  ): void {
    if (entries.some((entry) => entry.id !== exceptId && nameKey(entry.name) === nameKey(name))) {
      throw new NamedMasterDuplicateNameError(masterLabel)
    }
  }

  return {
    list: () =>
      readEntries().then((entries) =>
        entries.sort((left, right) => left.name.localeCompare(right.name)),
      ),
    create: (input) =>
      serializeMasterWrite(async () => {
        const entries = await readEntries()
        assertUniqueName(entries, input.name)
        const now = new Date().toISOString()
        const entry: NamedMasterEntry = {
          id: randomUUID(),
          ...input,
          createdAt: now,
          updatedAt: now,
        }
        await writeEntries([...entries, entry])
        return entry
      }),
    update: (id, input) =>
      serializeMasterWrite(async () => {
        const entries = await readEntries()
        const index = entries.findIndex((entry) => entry.id === id)
        if (index === -1) throw new NamedMasterNotFoundError(masterLabel)
        assertUniqueName(entries, input.name, id)
        const updatedEntry = {
          ...entries[index],
          ...input,
          updatedAt: new Date().toISOString(),
        }
        entries[index] = updatedEntry
        await writeEntries(entries)
        return updatedEntry
      }),
    remove: (id) =>
      serializeMasterWrite(async () => {
        const entries = await readEntries()
        const index = entries.findIndex((entry) => entry.id === id)
        if (index === -1) throw new NamedMasterNotFoundError(masterLabel)
        entries.splice(index, 1)
        await writeEntries(entries)
      }),
  }
}

export const miscellaneousReceiptItemsRepository = createNamedMasterRepository(
  'miscellaneous receipt item',
  'miscellaneous-receipt-items.json',
)
