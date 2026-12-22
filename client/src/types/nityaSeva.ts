export type NityaSevaDetails = {
  sevaNumber?: number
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

export type NityaSeva = NityaSevaDetails & {
  id: string
  sevaNumber?: number
  createdAt: string
  updatedAt: string
  deityName: string
}

export type NewNityaSeva = NityaSevaDetails
export type NityaSevaUpdate = NityaSevaDetails
