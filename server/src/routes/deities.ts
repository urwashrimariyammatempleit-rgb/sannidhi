import { Router } from 'express'
import {
  createDeity,
  deleteDeity,
  getDeities,
  updateDeity,
} from '../controllers/deitiesController.js'

const deitiesRouter = Router()

deitiesRouter.get('/', getDeities)
deitiesRouter.post('/', createDeity)
deitiesRouter.patch('/:id', updateDeity)
deitiesRouter.delete('/:id', deleteDeity)

export default deitiesRouter
