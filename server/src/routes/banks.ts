import { Router } from 'express'
import {
  getActiveBanks,
  getBanks,
  patchBank,
  postBank,
  removeBank,
} from '../controllers/banksController.js'

const banksRouter = Router()

banksRouter.get('/', getBanks)
banksRouter.get('/active', getActiveBanks)
banksRouter.post('/', postBank)
banksRouter.patch('/:id', patchBank)
banksRouter.delete('/:id', removeBank)

export default banksRouter
