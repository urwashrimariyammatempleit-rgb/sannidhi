import { Router } from 'express'
import {
  cancelTransaction,
  createTransaction,
  getCouponTransactions,
} from '../controllers/couponTransactionsController.js'

const couponTransactionsRouter = Router()

couponTransactionsRouter.get('/', getCouponTransactions)
couponTransactionsRouter.post('/', createTransaction)
couponTransactionsRouter.post('/:transactionId/cancel', cancelTransaction)

export default couponTransactionsRouter
