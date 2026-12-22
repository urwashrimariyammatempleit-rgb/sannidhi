import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serializeMasterWrite } from './masterWriteQueue.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const dataDirectory = resolve(repositoryDirectory, '../../data')

export class ReceiptCancellationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReceiptCancellationError'
  }
}

const moduleFiles: Record<string, string> = {
  nitya: 'nitya-seva-bookings.json',
  shashwatha: 'shashwatha-seva-bookings.json',
  donation: 'donation-transactions.json',
  miscellaneous: 'miscellaneous-receipts.json',
  coupons: 'coupon-transactions.json',
  sales: 'sales-transactions.json',
  hall: 'hall-bookings.json',
}

async function readRecords(fileName: string): Promise<Array<Record<string, unknown>>> {
  const path = resolve(dataDirectory, fileName)
  let contents: string
  try {
    contents = await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }
  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed)) throw new ReceiptCancellationError('Receipt data is invalid.')
  return parsed as Array<Record<string, unknown>>
}

async function writeRecords(fileName: string, records: Array<Record<string, unknown>>): Promise<void> {
  const path = resolve(dataDirectory, fileName)
  await mkdir(dirname(path), { recursive: true })
  const temporaryPath = `${path}.cancel.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(records, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'w',
  })
  await rename(temporaryPath, path)
}

export async function cancelReceipt(
  module: string,
  receiptId: string,
  cancelledByUserId: string,
  reason: string,
): Promise<Record<string, unknown>> {
  const fileName = moduleFiles[module]
  if (!fileName) throw new ReceiptCancellationError('Unknown receipt module.')
  if (!receiptId) throw new ReceiptCancellationError('A valid receipt ID is required.')

  return serializeMasterWrite(async () => {
    const records = await readRecords(fileName)
    const index = records.findIndex((record) => record.id === receiptId)
    if (index === -1) throw new ReceiptCancellationError('Receipt not found.')
    const existingStatus = records[index].status
    if (existingStatus === 'CANCELLED') return records[index]
    const now = new Date().toISOString()
    const cancelled = {
      ...records[index],
      status: 'CANCELLED',
      cancelledAt: now,
      cancelledByUserId,
      cancellationReason: reason.trim() || 'Cancelled from ERP report',
    }
    records[index] = cancelled
    await writeRecords(fileName, records)
    return cancelled
  })
}
