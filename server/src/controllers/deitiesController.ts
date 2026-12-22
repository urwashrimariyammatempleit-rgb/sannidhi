import type { Request, Response } from 'express'
import {
  addDeity,
  editDeity,
  listDeities,
  removeDeity,
} from '../services/deityRepository.js'
import { parseDeityUpdate, parseNewDeity } from '../validators/deityValidator.js'

export async function getDeities(_request: Request, response: Response) {
  response.json({ deities: await listDeities() })
}

export async function createDeity(request: Request, response: Response) {
  const deity = await addDeity(parseNewDeity(request.body))
  response.status(201).json({ deity })
}

export async function updateDeity(
  request: Request<{ id: string }>,
  response: Response,
) {
  const deity = await editDeity(request.params.id, parseDeityUpdate(request.body))
  response.json({ deity })
}

export async function deleteDeity(
  request: Request<{ id: string }>,
  response: Response,
) {
  await removeDeity(request.params.id)
  response.json({ deleted: true })
}
