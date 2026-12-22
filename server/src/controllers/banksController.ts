import type { Request, Response } from 'express'
import {
  createBank,
  deleteBank,
  listBanks,
  updateBank,
} from '../services/bankRepository.js'
import { BankValidationError, parseBankUpdate, parseNewBank } from '../validators/bankValidator.js'

function readId(request: Request): string {
  const id = request.params.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new BankValidationError('A valid bank ID is required.')
  }
  return id
}

export async function getBanks(_request: Request, response: Response) {
  response.json({ banks: await listBanks() })
}

export async function getActiveBanks(_request: Request, response: Response) {
  response.json({ banks: await listBanks(true) })
}

export async function postBank(request: Request, response: Response) {
  response.status(201).json({ bank: await createBank(parseNewBank(request.body)) })
}

export async function patchBank(request: Request, response: Response) {
  response.json({ bank: await updateBank(readId(request), parseBankUpdate(request.body)) })
}

export async function removeBank(request: Request, response: Response) {
  await deleteBank(readId(request))
  response.json({ deleted: true })
}
