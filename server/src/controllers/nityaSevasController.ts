import type { Request, Response } from 'express'
import type { NityaSevaDetails, NityaSevaWithDeity } from '../models/nityaSeva.js'
import { getDeityById, listDeities } from '../services/deityRepository.js'
import {
  addNityaSeva,
  editNityaSeva,
  listNityaSevas,
  removeNityaSeva,
  NityaSevaIntegrityError,
  resetNityaSevaTokenCounter,
} from '../services/nityaSevaRepository.js'
import { parseNityaSeva } from '../validators/nityaSevaValidator.js'

function withDeityNames(
  records: Awaited<ReturnType<typeof listNityaSevas>>,
  deities: Awaited<ReturnType<typeof listDeities>>,
): NityaSevaWithDeity[] {
  const deityNames = new Map(deities.map((deity) => [deity.id, deity.name]))

  return records.map((record) => {
    const deityName = deityNames.get(record.deityId)
    if (!deityName) throw new NityaSevaIntegrityError()
    return { ...record, deityName }
  })
}

async function deityExists(deityId: string): Promise<boolean> {
  return Boolean(await getDeityById(deityId))
}

export async function getNityaSevas(_request: Request, response: Response) {
  const [records, deities] = await Promise.all([listNityaSevas(), listDeities()])
  response.json({ nityaSevas: withDeityNames(records, deities) })
}

export async function createNityaSeva(request: Request, response: Response) {
  const input: NityaSevaDetails = parseNityaSeva(request.body)
  const record = await addNityaSeva(input, deityExists)
  const deity = await getDeityById(record.deityId)
  if (!deity) throw new NityaSevaIntegrityError()

  response.status(201).json({ nityaSeva: { ...record, deityName: deity.name } })
}

export async function updateNityaSeva(
  request: Request<{ id: string }>,
  response: Response,
) {
  const update: NityaSevaDetails = parseNityaSeva(request.body)
  const record = await editNityaSeva(request.params.id, update, deityExists)
  const deity = await getDeityById(record.deityId)
  if (!deity) throw new NityaSevaIntegrityError()

  response.json({ nityaSeva: { ...record, deityName: deity.name } })
}

export async function deleteNityaSeva(
  request: Request<{ id: string }>,
  response: Response,
) {
  await removeNityaSeva(request.params.id)
  response.json({ deleted: true })
}

export async function resetNityaSevaToken(
  request: Request<{ id: string }>,
  response: Response,
) {
  const id = request.params.id
  if (typeof id !== 'string' || id.length === 0) throw new Error('A valid Nitya Seva ID is required.')
  await resetNityaSevaTokenCounter(id)
  response.json({ reset: true })
}
