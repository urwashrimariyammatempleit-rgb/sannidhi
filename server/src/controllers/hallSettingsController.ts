import type { Request, Response } from 'express'
import {
  createHall,
  createHallCharge,
  createHallFloor,
  deleteHall,
  deleteHallCharge,
  deleteHallFloor,
  listHalls,
  listHallCharges,
  listHallFloors,
  updateHall,
  updateHallCharge,
  updateHallFloor,
  HallSettingsValidationError,
} from '../services/hallSettingsRepository.js'

function textInput(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new HallSettingsValidationError(`${field} is required.`)
  return value
}

export async function listFloors(_request: Request, response: Response) {
  response.json({ floors: await listHallFloors() })
}

export async function createFloor(request: Request, response: Response) {
  response.status(201).json({
    floor: await createHallFloor({ name: textInput(request.body?.name, 'Floor name') }),
  })
}

export async function updateFloor(request: Request<{ id: string }>, response: Response) {
  response.json({
    floor: await updateHallFloor(
      request.params.id,
      { name: textInput(request.body?.name, 'Floor name') },
    ),
  })
}

export async function removeFloor(request: Request<{ id: string }>, response: Response) {
  await deleteHallFloor(request.params.id)
  response.json({ deleted: true })
}

export async function listHallRecords(_request: Request, response: Response) {
  response.json({ halls: await listHalls() })
}

export async function createHallRecord(request: Request, response: Response) {
  response.status(201).json({
    hall: await createHall({
      name: textInput(request.body?.name, 'Hall name'),
      floorId: textInput(request.body?.floorId, 'Floor'),
    }),
  })
}

export async function updateHallRecord(request: Request<{ id: string }>, response: Response) {
  response.json({
    hall: await updateHall(request.params.id, {
      name: textInput(request.body?.name, 'Hall name'),
      floorId: textInput(request.body?.floorId, 'Floor'),
    }),
  })
}

export async function removeHallRecord(request: Request<{ id: string }>, response: Response) {
  await deleteHall(request.params.id)
  response.json({ deleted: true })
}

export async function listChargeRecords(_request: Request, response: Response) {
  response.json({ charges: await listHallCharges() })
}

export async function createChargeRecord(request: Request, response: Response) {
  response.status(201).json({
    charge: await createHallCharge({
      hallId: textInput(request.body?.hallId, 'Hall'),
      chargeName: textInput(request.body?.chargeName, 'Charge name'),
      amountRupees: request.body?.amountRupees,
      cgstPercent: request.body?.cgstPercent,
      sgstPercent: request.body?.sgstPercent,
    }),
  })
}

export async function updateChargeRecord(request: Request<{ id: string }>, response: Response) {
  response.json({
    charge: await updateHallCharge(request.params.id, {
      hallId: textInput(request.body?.hallId, 'Hall'),
      chargeName: textInput(request.body?.chargeName, 'Charge name'),
      amountRupees: request.body?.amountRupees,
      cgstPercent: request.body?.cgstPercent,
      sgstPercent: request.body?.sgstPercent,
    }),
  })
}

export async function removeChargeRecord(request: Request<{ id: string }>, response: Response) {
  await deleteHallCharge(request.params.id)
  response.json({ deleted: true })
}
