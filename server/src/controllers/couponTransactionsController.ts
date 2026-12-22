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

export async function getCouponTransactions(_request: Request, response: Response) {
  response.json({ transactions: await listCouponTransactions() })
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
