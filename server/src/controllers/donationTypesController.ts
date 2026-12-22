import type { Request, Response } from 'express'
import {
  addDonationType,
  editDonationType,
  listDonationTypes,
  removeDonationType,
} from '../services/donationTypeRepository.js'
import { parseDonationType } from '../validators/donationTypeValidator.js'

export async function getDonationTypes(_request: Request, response: Response) {
  response.json({ donationTypes: await listDonationTypes() })
}

export async function createDonationType(request: Request, response: Response) {
  const input = parseDonationType(request.body)
  const donationType = await addDonationType(input)
  response.status(201).json({ donationType })
}

export async function updateDonationType(
  request: Request<{ id: string }>,
  response: Response,
) {
  const update = parseDonationType(request.body)
  const donationType = await editDonationType(request.params.id, update)
  response.json({ donationType })
}

export async function deleteDonationType(
  request: Request<{ id: string }>,
  response: Response,
) {
  await removeDonationType(request.params.id)
  response.json({ deleted: true })
}
