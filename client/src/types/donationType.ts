export type DonationTypeDetails = {
  donationType: string
  amount: number
  isCorpusFund: boolean
  ledgerName: string
  linkWithInventory: boolean
}

export type DonationType = DonationTypeDetails & {
  id: string
  createdAt: string
  updatedAt: string
}

export type NewDonationType = DonationTypeDetails
export type DonationTypeUpdate = DonationTypeDetails
