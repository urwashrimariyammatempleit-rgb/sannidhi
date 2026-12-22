import { Router } from 'express'
import { getSalesTransactions, postSalesTransaction } from '../controllers/salesController.js'

const salesTransactionsRouter = Router()

salesTransactionsRouter.get('/', getSalesTransactions)
salesTransactionsRouter.post('/', postSalesTransaction)

export default salesTransactionsRouter
