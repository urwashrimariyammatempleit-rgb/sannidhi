import type { Request, Response } from 'express'
import {
  cancelCouponTransaction,
  createCouponTransaction,
  listCouponTransactions,
} from '../services/couponTransactionRepository.js'
import {
  CouponTransactionValidationError,
  parseNewCouponTransaction,
} from '../validators/couponTransactionValidator.js'
import { getSessionUser } from '../middleware/auth.js'
import {
  invalidPaginationMessage,
  parsePagination,
  respondWithPagination,
} from '../utils/pagination.js'

export async function getCouponTransactions(request: Request, response: Response) {
  const pagination = parsePagination(request.query)
  if (pagination === null) {
    response.status(400).json({ error: invalidPaginationMessage })
    return
  }
  respondWithPagination(response, 'transactions', await listCouponTransactions(), pagination)
}

export async function createTransaction(request: Request, response: Response) {
  const result = await createCouponTransaction(
    parseNewCouponTransaction(request.body),
    getSessionUser(response).id,
  )
  response.status(result.created ? 201 : 200).json({ transaction: result.transaction })
}

export async function cancelTransaction(request: Request, response: Response) {
  const transactionId = request.params.transactionId
  if (typeof transactionId !== 'string') {
    throw new CouponTransactionValidationError('A valid coupon transaction ID is required.')
  }

  const reason = typeof request.body?.reason === 'string' ? request.body.reason : ''
  const transaction = await cancelCouponTransaction(
    transactionId,
    getSessionUser(response).id,
    reason,
  )
  response.json({ transaction })
}
