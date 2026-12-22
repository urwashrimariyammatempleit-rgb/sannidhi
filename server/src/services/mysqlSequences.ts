import type { RowDataPacket } from 'mysql2'
import type { PoolConnection } from 'mysql2/promise'

type SequenceRow = RowDataPacket & { current_number?: string | number; next_number?: string | number }

export type MysqlReceiptSeries = 'CP' | 'NS' | 'SHW' | 'DO' | 'MR' | 'HB' | 'SAL'

export function financialYearStartYear(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).formatToParts(date)
  const year = Number(parts.find((part) => part.type === 'year')?.value)
  const month = Number(parts.find((part) => part.type === 'month')?.value)
  if (!Number.isSafeInteger(year) || !Number.isSafeInteger(month)) {
    throw new Error('Unable to determine the receipt financial year.')
  }
  return month >= 4 ? year : year - 1
}

export async function issueMysqlReceiptNumber(
  connection: PoolConnection,
  series: MysqlReceiptSeries,
  issuedAt = new Date(),
): Promise<string> {
  if (!Number.isFinite(issuedAt.getTime())) {
    throw new Error('A valid receipt issue date is required.')
  }
  const startYear = financialYearStartYear(issuedAt)
  await connection.execute(
    `INSERT INTO receipt_sequences (series, financial_year_start, current_number)
     VALUES (?, ?, 0)
     ON DUPLICATE KEY UPDATE current_number = current_number`,
    [series, startYear],
  )
  const [rows] = await connection.execute<SequenceRow[]>(
    'SELECT current_number FROM receipt_sequences WHERE series = ? AND financial_year_start = ? FOR UPDATE',
    [series, startYear],
  )
  const currentNumber = Number(rows[0]?.current_number)
  if (!Number.isSafeInteger(currentNumber) || currentNumber < 0 || currentNumber >= Number.MAX_SAFE_INTEGER) {
    throw new Error(`The receipt number sequence is exhausted for ${series}.`)
  }
  const nextNumber = currentNumber + 1
  await connection.execute(
    'UPDATE receipt_sequences SET current_number = ? WHERE series = ? AND financial_year_start = ?',
    [nextNumber, series, startYear],
  )
  const year = `${String(startYear % 100).padStart(2, '0')}/${String((startYear + 1) % 100).padStart(2, '0')}`
  const padding = series === 'CP' ? 6 : 3
  return `${series}${year}-${String(nextNumber).padStart(padding, '0')}`
}

export async function reserveMysqlCouponUnitNumbers(
  connection: PoolConnection,
  prefix: string,
  quantity: number,
): Promise<string[]> {
  const normalizedPrefix = prefix.trim().toUpperCase()
  if (!/^C[1-9]\d*$/.test(normalizedPrefix)) {
    throw new Error('A coupon serial prefix such as C1 is required.')
  }
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new Error('Coupon unit quantity must be a positive whole number.')
  }
  await connection.execute(
    `INSERT INTO coupon_sequences (coupon_prefix, current_number)
     VALUES (?, 0)
     ON DUPLICATE KEY UPDATE current_number = current_number`,
    [normalizedPrefix],
  )
  const [rows] = await connection.execute<SequenceRow[]>(
    'SELECT current_number FROM coupon_sequences WHERE coupon_prefix = ? FOR UPDATE',
    [normalizedPrefix],
  )
  const currentNumber = Number(rows[0]?.current_number)
  const finalNumber = currentNumber + quantity
  if (!Number.isSafeInteger(currentNumber) || currentNumber < 0 || !Number.isSafeInteger(finalNumber)) {
    throw new Error(`The coupon unit sequence is exhausted for ${normalizedPrefix}.`)
  }
  await connection.execute(
    'UPDATE coupon_sequences SET current_number = ? WHERE coupon_prefix = ?',
    [finalNumber, normalizedPrefix],
  )
  return Array.from({ length: quantity }, (_, index) =>
    `${normalizedPrefix}-${String(currentNumber + index + 1).padStart(6, '0')}`,
  )
}

export async function reserveMysqlNityaSevaTokenNumbers(
  connection: PoolConnection,
  nityaSevaIds: string[],
): Promise<number[]> {
  if (nityaSevaIds.some((id) => !id.trim())) {
    throw new Error('A Nitya Seva ID is required to reserve a token number.')
  }
  if (nityaSevaIds.length === 0) return []

  const uniqueIds = [...new Set(nityaSevaIds)].sort()
  const nextById = new Map<string, number>()
  for (const id of uniqueIds) {
    await connection.execute(
      `INSERT INTO nitya_seva_token_sequences (nitya_seva_id, next_number, updated_at)
       VALUES (?, 1, UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE nitya_seva_id = nitya_seva_id`,
      [id],
    )
    const [rows] = await connection.execute<SequenceRow[]>(
      'SELECT next_number FROM nitya_seva_token_sequences WHERE nitya_seva_id = ? FOR UPDATE',
      [id],
    )
    const nextNumber = Number(rows[0]?.next_number)
    if (!Number.isSafeInteger(nextNumber) || nextNumber < 1) {
      throw new Error(`The token number sequence is invalid for Nitya Seva ${id}.`)
    }
    nextById.set(id, nextNumber)
  }

  const tokenNumbers = nityaSevaIds.map((id) => {
    const nextNumber = nextById.get(id)
    if (nextNumber === undefined || !Number.isSafeInteger(nextNumber)) {
      throw new Error('Unable to reserve a Nitya Seva token number.')
    }
    nextById.set(id, nextNumber + 1)
    return nextNumber
  })
  for (const [id, nextNumber] of nextById) {
    if (!Number.isSafeInteger(nextNumber)) {
      throw new Error(`The token number sequence is exhausted for Nitya Seva ${id}.`)
    }
    await connection.execute(
      'UPDATE nitya_seva_token_sequences SET next_number = ?, updated_at = UTC_TIMESTAMP(3) WHERE nitya_seva_id = ?',
      [nextNumber, id],
    )
  }
  return tokenNumbers
}

export async function resetMysqlNityaSevaTokenCounter(
  connection: PoolConnection,
  nityaSevaId: string,
): Promise<void> {
  if (!nityaSevaId.trim()) {
    throw new Error('A Nitya Seva ID is required to reset its token number.')
  }
  await connection.execute(
    `INSERT INTO nitya_seva_token_sequences (nitya_seva_id, next_number, updated_at)
     VALUES (?, 1, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE next_number = 1, updated_at = UTC_TIMESTAMP(3)`,
    [nityaSevaId],
  )
}
