import type { Request, Response } from 'express'
import {
  createSalesItem,
  deleteSalesItem,
  listSalesItems,
  updateSalesItem,
} from '../services/salesItemRepository.js'
import {
  createSalesTransaction,
  listSalesTransactions,
} from '../services/salesTransactionRepository.js'
import {
  parseNewSalesItem,
  parseNewSalesTransaction,
  parseSalesItemUpdate,
  SalesValidationError,
} from '../validators/salesValidator.js'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'

function readId(request: Request): string {
  const id = request.params.id
  if (typeof id !== 'string' || id.length === 0) {
    throw new SalesValidationError('A valid sales item ID is required.')
  }
  return id
}

export async function getSalesItems(_request: Request, response: Response) {
  response.json({ items: await listSalesItems() })
}

export async function getActiveSalesItems(_request: Request, response: Response) {
  response.json({ items: await listSalesItems(true) })
}

export async function postSalesItem(request: Request, response: Response) {
  response.status(201).json({ item: await createSalesItem(parseNewSalesItem(request.body)) })
}

export async function patchSalesItem(request: Request, response: Response) {
  response.json({ item: await updateSalesItem(readId(request), parseSalesItemUpdate(request.body)) })
}

export async function removeSalesItem(request: Request, response: Response) {
  await deleteSalesItem(readId(request))
  response.json({ deleted: true })
}

export async function getSalesTransactions(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  respondWithPagination(response, 'transactions', await listSalesTransactions(), pagination)
}

export async function postSalesTransaction(request: Request, response: Response) {
  const result = await createSalesTransaction(
    parseNewSalesTransaction(request.body),
    getSessionUser(response).id,
  )
  response.status(result.created ? 201 : 200).json({ transaction: result.transaction })
}
