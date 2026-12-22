import { Router } from 'express'
import {
  createNityaSeva,
  deleteNityaSeva,
  getNityaSevas,
  resetNityaSevaToken,
  updateNityaSeva,
} from '../controllers/nityaSevasController.js'
import { requireAdminFor } from '../middleware/auth.js'

const nityaSevasRouter = Router()

nityaSevasRouter.get('/', getNityaSevas)
nityaSevasRouter.post('/', createNityaSeva)
nityaSevasRouter.patch('/:id', updateNityaSeva)
nityaSevasRouter.post(
  '/:id/reset-token',
  requireAdminFor('reset Nitya Seva tokens'),
  resetNityaSevaToken,
)
nityaSevasRouter.delete('/:id', deleteNityaSeva)

export default nityaSevasRouter
