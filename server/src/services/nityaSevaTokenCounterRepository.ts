import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

type TokenCounters = Record<string, number>

function isTokenCounters(value: unknown): value is TokenCounters {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return Object.entries(value).every(([sevaId, nextTokenNumber]) =>
    sevaId.length > 0 &&
    typeof nextTokenNumber === 'number' &&
    Number.isSafeInteger(nextTokenNumber) &&
    nextTokenNumber > 0,
  )
}

export function createNityaSevaTokenCounterStore(filePath: string) {
  let writeQueue: Promise<void> = Promise.resolve()

  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = writeQueue.then(operation, operation)
    writeQueue = result.then(() => undefined, () => undefined)
    return result
  }

  async function readCounters(): Promise<TokenCounters> {
    let contents: string
    try {
      contents = await readFile(filePath, 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {}
      throw error
    }

    const parsed: unknown = JSON.parse(contents)
    if (!isTokenCounters(parsed)) {
      throw new Error('The local Nitya Seva token counters data file has an invalid format.')
    }
    return parsed
  }

  async function writeCounters(counters: TokenCounters): Promise<void> {
    await mkdir(dirname(filePath), { recursive: true })
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(counters, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    })
    await rename(temporaryPath, filePath)
  }

  return {
    reserve(nityaSevaIds: string[]): Promise<number[]> {
      return serialize(async () => {
        if (nityaSevaIds.some((id) => !id.trim())) {
          throw new Error('A Nitya Seva ID is required to reserve a token number.')
        }

        if (nityaSevaIds.length === 0) return []

        const counters = await readCounters()
        const tokenNumbers = nityaSevaIds.map((id) => {
          const nextTokenNumber = counters[id] ?? 1
          if (!Number.isSafeInteger(nextTokenNumber + 1)) {
            throw new Error(`The token number sequence is exhausted for Nitya Seva ${id}.`)
          }
          counters[id] = nextTokenNumber + 1
          return nextTokenNumber
        })
        await writeCounters(counters)
        return tokenNumbers
      })
    },
    reset(nityaSevaId: string): Promise<void> {
      return serialize(async () => {
        if (!nityaSevaId.trim()) {
          throw new Error('A Nitya Seva ID is required to reset its token number.')
        }
        const counters = await readCounters()
        counters[nityaSevaId] = 1
        await writeCounters(counters)
      })
    },
  }
}

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const tokenCounterFilePath = resolve(repositoryDirectory, '../../data/nitya-seva-token-counters.json')
const tokenCounterStore = createNityaSevaTokenCounterStore(tokenCounterFilePath)

export function reserveNityaSevaTokenNumbers(nityaSevaIds: string[]): Promise<number[]> {
  return tokenCounterStore.reserve(nityaSevaIds)
}

export function resetStoredNityaSevaTokenCounter(nityaSevaId: string): Promise<void> {
  return tokenCounterStore.reset(nityaSevaId)
}
