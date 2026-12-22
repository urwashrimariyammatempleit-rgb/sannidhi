import { Router } from 'express'
import {
  createMiscellaneousReceiptHandler,
  getMiscellaneousReceipt,
  getMiscellaneousReceipts,
} from '../controllers/miscellaneousReceiptsController.js'

const miscellaneousReceiptsRouter = Router()

miscellaneousReceiptsRouter.get('/', getMiscellaneousReceipts)
miscellaneousReceiptsRouter.get('/:id', getMiscellaneousReceipt)
miscellaneousReceiptsRouter.post('/', createMiscellaneousReceiptHandler)

export default miscellaneousReceiptsRouter
