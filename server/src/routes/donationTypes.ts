import { Router } from 'express'
import {
  createDonationType,
  deleteDonationType,
  getDonationTypes,
  updateDonationType,
} from '../controllers/donationTypesController.js'

const donationTypesRouter = Router()

donationTypesRouter.get('/', getDonationTypes)
donationTypesRouter.post('/', createDonationType)
donationTypesRouter.patch('/:id', updateDonationType)
donationTypesRouter.delete('/:id', deleteDonationType)

export default donationTypesRouter
