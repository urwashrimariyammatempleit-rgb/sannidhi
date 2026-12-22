import { findBank } from './bankRepository.js'

export type PaymentBankFields = {
  bankId?: string
  bankName?: string
  bankAccountNumber?: string
}

// Reads the optional bankId of a payment request. Modes that require a bank pass their label.
export function readPaymentBankId(
  isRequired: boolean,
  value: unknown,
  fail: (message: string) => Error,
  paymentModeLabel?: string,
): string | undefined {
  if (!isRequired) {
    if (value !== undefined && value !== null && value !== '') {
      throw fail(
        paymentModeLabel
          ? `A bank cannot be selected for ${paymentModeLabel} payments.`
          : 'A bank can only be selected for UPI payments.',
      )
    }
    return undefined
  }
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 120) {
    throw fail(`Select a bank for ${paymentModeLabel ?? 'UPI'} payments.`)
  }
  return value.trim()
}

// Confirms the bank is active and returns the reference plus a display snapshot for the transaction.
export async function resolvePaymentBank(
  bankId: string | undefined,
  fail: (message: string) => Error,
): Promise<PaymentBankFields> {
  if (!bankId) return {}
  const bank = await findBank(bankId)
  if (!bank || !bank.isActive) {
    throw fail('The selected bank is not available. Choose an active bank and try again.')
  }
  return {
    bankId: bank.id,
    bankName: `${bank.bankName} – ${bank.branch}`,
    bankAccountNumber: bank.accountNumber,
  }
}
