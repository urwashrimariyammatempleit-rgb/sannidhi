import type { Request, Response } from 'express'
import {
  createMiscellaneousReceipt,
  getMiscellaneousReceiptById,
  listMiscellaneousReceipts,
  MiscellaneousReceiptNotFoundError,
} from '../services/miscellaneousReceiptRepository.js'
import { parseMiscellaneousReceipt } from '../validators/miscellaneousReceiptValidator.js'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'

export async function getMiscellaneousReceipts(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  respondWithPagination(response, 'receipts', await listMiscellaneousReceipts(), pagination)
}

export async function getMiscellaneousReceipt(
  request: Request<{ id: string }>,
  response: Response,
) {
  const receipt = await getMiscellaneousReceiptById(request.params.id)
  if (!receipt) throw new MiscellaneousReceiptNotFoundError()
  response.json({ receipt })
}

export async function createMiscellaneousReceiptHandler(request: Request, response: Response) {
  const result = await createMiscellaneousReceipt(
    parseMiscellaneousReceipt(request.body),
    getSessionUser(response).id,
  )
  response.status(result.created ? 201 : 200).json({
    receipt: result.receipt,
    created: result.created,
  })
}
