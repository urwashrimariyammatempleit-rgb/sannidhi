export type ShashwathaSevaDetails = {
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

export type ShashwathaSeva = ShashwathaSevaDetails & {
  id: string
  createdAt: string
  updatedAt: string
  deityName: string
}

export type NewShashwathaSeva = ShashwathaSevaDetails
export type ShashwathaSevaUpdate = ShashwathaSevaDetails
