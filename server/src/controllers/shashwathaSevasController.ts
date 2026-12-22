import type { Request, Response } from 'express'
import type {
  ShashwathaSevaDetails,
  ShashwathaSevaWithDeity,
} from '../models/shashwathaSeva.js'
import { getDeityById, listDeities } from '../services/deityRepository.js'
import {
  addShashwathaSeva,
  editShashwathaSeva,
  listShashwathaSevas,
  removeShashwathaSeva,
  ShashwathaSevaIntegrityError,
} from '../services/shashwathaSevaRepository.js'
import { parseShashwathaSeva } from '../validators/shashwathaSevaValidator.js'

function withDeityNames(
  records: Awaited<ReturnType<typeof listShashwathaSevas>>,
  deities: Awaited<ReturnType<typeof listDeities>>,
): ShashwathaSevaWithDeity[] {
  const deityNames = new Map(deities.map((deity) => [deity.id, deity.name]))

  return records.map((record) => {
    const deityName = deityNames.get(record.deityId)
    if (!deityName) throw new ShashwathaSevaIntegrityError()
    return { ...record, deityName }
  })
}

async function deityExists(deityId: string): Promise<boolean> {
  return Boolean(await getDeityById(deityId))
}

export async function getShashwathaSevas(_request: Request, response: Response) {
  const [records, deities] = await Promise.all([listShashwathaSevas(), listDeities()])
  response.json({ shashwathaSevas: withDeityNames(records, deities) })
}

export async function createShashwathaSeva(request: Request, response: Response) {
  const input: ShashwathaSevaDetails = parseShashwathaSeva(request.body)
  const record = await addShashwathaSeva(input, deityExists)
  const deity = await getDeityById(record.deityId)
  if (!deity) throw new ShashwathaSevaIntegrityError()

  response.status(201).json({ shashwathaSeva: { ...record, deityName: deity.name } })
}

export async function updateShashwathaSeva(
  request: Request<{ id: string }>,
  response: Response,
) {
  const update: ShashwathaSevaDetails = parseShashwathaSeva(request.body)
  const record = await editShashwathaSeva(request.params.id, update, deityExists)
  const deity = await getDeityById(record.deityId)
  if (!deity) throw new ShashwathaSevaIntegrityError()

  response.json({ shashwathaSeva: { ...record, deityName: deity.name } })
}

export async function deleteShashwathaSeva(
  request: Request<{ id: string }>,
  response: Response,
) {
  await removeShashwathaSeva(request.params.id)
  response.json({ deleted: true })
}
