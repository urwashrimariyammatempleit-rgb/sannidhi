import { Router } from 'express'
import {
  getActiveSalesItems,
  getSalesItems,
  patchSalesItem,
  postSalesItem,
  removeSalesItem,
} from '../controllers/salesController.js'

const salesItemsRouter = Router()

salesItemsRouter.get('/', getSalesItems)
salesItemsRouter.get('/active', getActiveSalesItems)
salesItemsRouter.post('/', postSalesItem)
salesItemsRouter.patch('/:id', patchSalesItem)
salesItemsRouter.delete('/:id', removeSalesItem)

export default salesItemsRouter
