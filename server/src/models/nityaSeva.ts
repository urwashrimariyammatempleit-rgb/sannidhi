export type NityaSevaDetails = {
  sevaNumber: number
  deityId: string
  sevaName: string
  amount: number
  tokenPrefix: string
  bhatSevaPayment: number
  actualExpense: number
  sevaToGod: number
  minimumAmount: number
  ledgerName: string
  isAmountEditable: boolean
  requireSevedarDetails: boolean
  disableSevaDate: boolean
  isCapping: boolean
  linkWithInventory: boolean
}

export type NityaSeva = Omit<NityaSevaDetails, 'sevaNumber'> & {
  id: string
  // Missing on records created before Seva Numbers existed, until assigned via Edit.
  sevaNumber?: number
  createdAt: string
  updatedAt: string
}

export type NewNityaSeva = NityaSevaDetails
export type NityaSevaUpdate = NityaSevaDetails
export type NityaSevaWithDeity = NityaSeva & {
  deityName: string
}
