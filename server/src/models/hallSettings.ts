export type HallFloor = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export type NewHallFloor = {
  name: string
}

export type Hall = {
  id: string
  name: string
  floorId: string
  floorName: string
  createdAt: string
  updatedAt: string
}

export type NewHall = {
  name: string
  floorId: string
}

export type HallCharge = {
  id: string
  hallId: string
  hallName: string
  chargeName: string
  amountRupees: number
  cgstPercent: number
  sgstPercent: number
  createdAt: string
  updatedAt: string
}

export type NewHallCharge = {
  hallId: string
  chargeName: string
  amountRupees: number
  cgstPercent: number
  sgstPercent: number
}
