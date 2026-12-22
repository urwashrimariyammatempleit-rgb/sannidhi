import { Router } from 'express'
import { createNamedMasterHandlers } from '../controllers/namedMastersController.js'
import { miscellaneousReceiptItemsRepository } from '../services/namedMasterRepository.js'

const handlers = createNamedMasterHandlers(
  miscellaneousReceiptItemsRepository,
  'miscellaneous receipt item',
  'items',
)
const miscellaneousReceiptItemsRouter = Router()

miscellaneousReceiptItemsRouter.get('/', handlers.list)
miscellaneousReceiptItemsRouter.post('/', handlers.create)
miscellaneousReceiptItemsRouter.patch('/:id', handlers.update)
miscellaneousReceiptItemsRouter.delete('/:id', handlers.remove)

export default miscellaneousReceiptItemsRouter
