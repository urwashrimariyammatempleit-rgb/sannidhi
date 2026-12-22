export type SevedarDetails = {
  firstName: string
  lastName: string
  primaryMobile: string
  address: string
  panCardNumber: string
  familyCode: string
}

export type Sevedar = SevedarDetails & {
  id: string
  createdAt: string
  updatedAt: string
}

export type NewSevedar = Pick<
  SevedarDetails,
  'firstName' | 'lastName' | 'primaryMobile' | 'address'
>
