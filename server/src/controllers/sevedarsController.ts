import type { Request, Response } from 'express'
import { addSevedar, deleteSevedar, listSevedars, updateSevedar } from '../services/sevedarRepository.js'
import { parseNewSevedar, SevedarValidationError } from '../validators/sevedarValidator.js'

function readId(request: Request): string {
  const id = request.params.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new SevedarValidationError('A valid member ID is required.')
  }
  return id
}

export async function patchSevedar(request: Request, response: Response) {
  const sevedar = await updateSevedar(readId(request), parseNewSevedar(request.body))
  response.json({ sevedar })
}

export async function removeSevedar(request: Request, response: Response) {
  await deleteSevedar(readId(request))
  response.json({ deleted: true })
}

export async function getSevedars(request: Request, response: Response) {
  const search = typeof request.query.search === 'string' ? request.query.search : ''
  response.json({ sevedars: await listSevedars(search) })
}

export async function createSevedar(request: Request, response: Response) {
  const sevedar = await addSevedar(parseNewSevedar(request.body))
  response.status(201).json({ sevedar })
}
