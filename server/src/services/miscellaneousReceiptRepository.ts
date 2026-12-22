import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  MiscellaneousReceipt,
  MiscellaneousReceiptItem,
  MiscellaneousReceiptPaymentStatus,
  NewMiscellaneousReceipt,
  StoredMiscellaneousReceipt,
} from '../models/miscellaneousReceipt.js'
import { MiscellaneousReceiptValidationError } from '../validators/miscellaneousReceiptValidator.js'
import { miscellaneousReceiptItemsRepository } from './namedMasterRepository.js'
import { getSevedarById, SevedarNotFoundError } from './sevedarRepository.js'
import { resolvePaymentBank } from './paymentBank.js'
import { serializeMasterWrite } from './masterWriteQueue.js'
import { issueReceiptNumber } from './receiptNumberRepository.js'

const repositoryDirectory = dirname(fileURLToPath(import.meta.url))
const receiptsFilePath = resolve(repositoryDirectory, '../../data/miscellaneous-receipts.json')

export class MiscellaneousReceiptConflictError extends Error {
  constructor() {
    super('This receipt request key was already used for different receipt details.')
    this.name = 'MiscellaneousReceiptConflictError'
  }
}

export class MiscellaneousReceiptNotFoundError extends Error {
  constructor() {
    super('Miscellaneous receipt not found.')
    this.name = 'MiscellaneousReceiptNotFoundError'
  }
}

function requestFingerprint(input: NewMiscellaneousReceipt): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        sevedarId: input.sevedarId,
        remarks: input.remarks,
        paymentMode: input.paymentMode,
        bankId: input.bankId ?? null,
        ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
        ...(input.chequeNumber ? { chequeNumber: input.chequeNumber } : {}),
        ...(input.chequeDate ? { chequeDate: input.chequeDate } : {}),
        amountReceivedRupees: input.amountReceivedRupees,
        items: input.items,
      }),
    )
    .digest('hex')
}

function statusFromBalance(
  balancePaise: number,
  amountReceivedPaise: number,
): MiscellaneousReceiptPaymentStatus {
  if (balancePaise === 0) return 'PAID'
  return amountReceivedPaise > 0 ? 'PARTIAL' : 'UNPAID'
}

function isStoredReceipt(value: unknown): value is StoredMiscellaneousReceipt {
  if (typeof value !== 'object' || value === null) return false
  const receipt = value as Record<string, unknown>
  const payment = receipt.payment as Record<string, unknown> | undefined
  return (
    typeof receipt.id === 'string' &&
    typeof receipt.receiptNumber === 'string' &&
    typeof receipt.createdAt === 'string' &&
    typeof receipt.sevedarId === 'string' &&
    typeof receipt.sevedar === 'object' &&
    receipt.sevedar !== null &&
    Array.isArray(receipt.items) &&
    receipt.items.length > 0 &&
    typeof receipt.totalAmountRupees === 'number' &&
    typeof payment === 'object' &&
    payment !== null &&
    typeof payment.mode === 'string' &&
    typeof payment.amountReceivedRupees === 'number' &&
    typeof receipt.idempotencyKey === 'string' &&
    typeof receipt.requestFingerprint === 'string'
  )
}

async function readReceipts(): Promise<StoredMiscellaneousReceipt[]> {
  let contents: string
  try {
    contents = await readFile(receiptsFilePath, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }
  const parsed: unknown = JSON.parse(contents)
  if (!Array.isArray(parsed) || !parsed.every(isStoredReceipt)) {
    throw new Error('The local Miscellaneous receipts data file has an invalid format.')
  }
  return parsed
}

async function writeReceipts(receipts: StoredMiscellaneousReceipt[]): Promise<void> {
  await mkdir(dirname(receiptsFilePath), { recursive: true })
  const temporaryPath = `${receiptsFilePath}.${randomUUID()}.tmp`
  await writeFile(temporaryPath, `${JSON.stringify(receipts, null, 2)}\n`, {
    encoding: 'utf8',
    flag: 'wx',
  })
  await rename(temporaryPath, receiptsFilePath)
}

function toPublicReceipt(receipt: StoredMiscellaneousReceipt): MiscellaneousReceipt {
  const {
    idempotencyKey: _idempotencyKey,
    requestFingerprint: _requestFingerprint,
    ...publicReceipt
  } = receipt
  return publicReceipt
}

export function listMiscellaneousReceipts(): Promise<MiscellaneousReceipt[]> {
  return readReceipts().then((receipts) =>
    receipts
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map(toPublicReceipt),
  )
}

export async function getMiscellaneousReceiptById(
  receiptId: string,
): Promise<MiscellaneousReceipt | undefined> {
  const receipt = (await readReceipts()).find((record) => record.id === receiptId)
  return receipt ? toPublicReceipt(receipt) : undefined
}

export function createMiscellaneousReceipt(
  input: NewMiscellaneousReceipt,
  createdByUserId?: string,
): Promise<{ receipt: MiscellaneousReceipt; created: boolean }> {
  return serializeMasterWrite(async () => {
    const receipts = await readReceipts()
    const fingerprint = requestFingerprint(input)
    const existing = receipts.find((receipt) => receipt.idempotencyKey === input.idempotencyKey)
    if (existing) {
      if (existing.requestFingerprint !== fingerprint) {
        throw new MiscellaneousReceiptConflictError()
      }
      return { receipt: toPublicReceipt(existing), created: false }
    }

    const sevedar = await getSevedarById(input.sevedarId)
    if (!sevedar) throw new SevedarNotFoundError()
    const paymentBank = await resolvePaymentBank(
      input.bankId,
      (message) => new MiscellaneousReceiptValidationError(message),
    )

    const masters = await miscellaneousReceiptItemsRepository.list()
    const masterById = new Map(masters.map((master) => [master.id, master]))
    let totalAmountPaise = 0
    const items: MiscellaneousReceiptItem[] = []
    for (const [index, inputItem] of input.items.entries()) {
      const master = masterById.get(inputItem.itemId)
      if (!master) {
        throw new MiscellaneousReceiptValidationError(
          `Receipt item for entry ${index + 1} no longer exists.`,
        )
      }
      const amountPaise = Math.round(inputItem.amountRupees * 100)
      if (!Number.isSafeInteger(amountPaise) || !Number.isSafeInteger(totalAmountPaise + amountPaise)) {
        throw new MiscellaneousReceiptValidationError('The receipt total is too large to process.')
      }
      totalAmountPaise += amountPaise
      items.push({
        id: randomUUID(),
        itemId: master.id,
        itemName: master.name,
        incomeHead: master.name,
        amountRupees: amountPaise / 100,
      })
    }

    const amountReceivedPaise = Math.round(input.amountReceivedRupees * 100)
    if (amountReceivedPaise > totalAmountPaise) {
      throw new MiscellaneousReceiptValidationError(
        'Amount received cannot exceed the total payment.',
      )
    }
    const balanceAmountPaise = totalAmountPaise - amountReceivedPaise
    const now = new Date()
    const createdAt = now.toISOString()
    const receiptNumber = await issueReceiptNumber('MR', now)

    const receipt: StoredMiscellaneousReceipt = {
      id: randomUUID(),
      ...(createdByUserId ? { createdByUserId } : {}),
      receiptNumber,
      createdAt,
      sevedarId: sevedar.id,
      sevedar: {
        firstName: sevedar.firstName,
        lastName: sevedar.lastName,
        primaryMobile: sevedar.primaryMobile,
        address: sevedar.address,
        panCardNumber: sevedar.panCardNumber,
        familyCode: sevedar.familyCode,
      },
      remarks: input.remarks,
      items,
      totalAmountRupees: totalAmountPaise / 100,
      payment: {
        id: randomUUID(),
        mode: input.paymentMode,
        ...paymentBank,
        ...(input.transactionReference ? { transactionReference: input.transactionReference } : {}),
        ...(input.chequeNumber ? { chequeNumber: input.chequeNumber } : {}),
        ...(input.chequeDate ? { chequeDate: input.chequeDate } : {}),
        totalAmountRupees: totalAmountPaise / 100,
        amountReceivedRupees: amountReceivedPaise / 100,
        balanceAmountRupees: balanceAmountPaise / 100,
        status: statusFromBalance(balanceAmountPaise, amountReceivedPaise),
        createdAt,
      },
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: fingerprint,
    }

    await writeReceipts([...receipts, receipt])
    return { receipt: toPublicReceipt(receipt), created: true }
  })
}
