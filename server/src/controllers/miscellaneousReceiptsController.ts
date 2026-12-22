import type { Request, Response } from 'express'
import {
  createMiscellaneousReceipt,
  getMiscellaneousReceiptById,
  listMiscellaneousReceipts,
  MiscellaneousReceiptNotFoundError,
} from '../services/miscellaneousReceiptRepository.js'
import { parseMiscellaneousReceipt } from '../validators/miscellaneousReceiptValidator.js'
import { getSessionUser } from '../middleware/auth.js'

export async function getMiscellaneousReceipts(_request: Request, response: Response) {
  response.json({ receipts: await listMiscellaneousReceipts() })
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
