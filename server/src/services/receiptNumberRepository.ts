import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export type ReceiptSeries = 'CP' | 'NS' | 'SHW' | 'DO' | 'MR' | 'HB' | 'SAL'

type SequenceState = {
  receiptCounters: Record<string, number>
  couponCounters: Record<string, number>
}

const emptyState = (): SequenceState => ({ receiptCounters: {}, couponCounters: {} })

function isCounterMap(value: unknown): value is Record<string, number> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return Object.entries(value).every(([key, counter]) =>
    key.length > 0 &&
    typeof counter === 'number' &&
    Number.isSafeInteger(counter) &&
    counter >= 0,
  )
}

function isSequenceState(value: unknown): value is SequenceState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const state = value as Record<string, unknown>
  return isCounterMap(state.receiptCounters) && isCounterMap(state.couponCounters)
}

function financialYearStartYear(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date)
  const part = (type: string) => Number(parts.find((value) => value.type === type)?.value)
  const year = part('year')
  const month = part('month')
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(month)) {
    throw new Error('Unable to determine the receipt financial year.')
  }
  return month >= 4 ? year : year - 1
}

export function createReceiptNumberStore(filePath: string) {
  let writeQueue: Promise<void> = Promise.resolve()

  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = writeQueue.then(operation, operation)
    writeQueue = result.then(() => undefined, () => undefined)
    return result
  }

  async function readState(): Promise<SequenceState> {
    let contents: string
    try {
      contents = await readFile(filePath, 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        return emptyState()
      }
      throw error
    }

    const parsed: unknown = JSON.parse(contents)
    if (!isSequenceState(parsed)) {
      throw new Error('The local receipt sequence data file has an invalid format.')
    }
    return parsed
  }

  async function writeState(state: SequenceState): Promise<void> {
    await mkdir(dirname(filePath), { recursive: true })
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`
    await writeFile(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    })
    await rename(temporaryPath, filePath)
  }

  return {
    issueReceiptNumber(series: ReceiptSeries, issuedAt = new Date()): Promise<string> {
      if (!Number.isFinite(issuedAt.getTime())) {
        return Promise.reject(new Error('A valid receipt issue date is required.'))
      }
      if (!['CP', 'NS', 'SHW', 'DO', 'MR', 'HB', 'SAL'].includes(series)) {
        return Promise.reject(new Error('The receipt series is not supported.'))
      }

      return serialize(async () => {
        const startYear = financialYearStartYear(issuedAt)
        const counterKey = `${series}:${startYear}`
        const state = await readState()
        const nextNumber = (state.receiptCounters[counterKey] ?? 0) + 1
        if (!Number.isSafeInteger(nextNumber)) {
          throw new Error(`The receipt number sequence is exhausted for ${series}.`)
        }

        state.receiptCounters[counterKey] = nextNumber
        await writeState(state)
        const year = `${String(startYear % 100).padStart(2, '0')}/${String((startYear + 1) % 100).padStart(2, '0')}`
        const padding = series === 'CP' ? 6 : 3
        return `${series}${year}-${String(nextNumber).padStart(padding, '0')}`
      })
    },

    reserveCouponUnitNumbers(prefix: string, quantity: number): Promise<string[]> {
      const normalizedPrefix = prefix.trim().toUpperCase()
      if (!/^C[1-9]\d*$/.test(normalizedPrefix)) {
        return Promise.reject(new Error('A coupon serial prefix such as C1 is required.'))
      }
      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        return Promise.reject(new Error('Coupon unit quantity must be a positive whole number.'))
      }

      return serialize(async () => {
        const state = await readState()
        const lastNumber = state.couponCounters[normalizedPrefix] ?? 0
        const finalNumber = lastNumber + quantity
        if (!Number.isSafeInteger(finalNumber)) {
          throw new Error(`The coupon unit sequence is exhausted for ${normalizedPrefix}.`)
        }

        state.couponCounters[normalizedPrefix] = finalNumber
        await writeState(state)
        return Array.from({ length: quantity }, (_, index) =>
          `${normalizedPrefix}-${String(lastNumber + index + 1).padStart(6, '0')}`,
        )
      })
    },
  }
}

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const sequenceFilePath = resolve(repositoryDirectory, '../../data/receipt-sequences.json')
const sequenceStore = createReceiptNumberStore(sequenceFilePath)

export function issueReceiptNumber(
  series: ReceiptSeries,
  issuedAt?: Date,
): Promise<string> {
  return sequenceStore.issueReceiptNumber(series, issuedAt)
}

export function reserveCouponUnitNumbers(
  prefix: string,
  quantity: number,
): Promise<string[]> {
  return sequenceStore.reserveCouponUnitNumbers(prefix, quantity)
}
