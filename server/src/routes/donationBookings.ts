import { Router } from 'express'
import {
  createDonationBookingHandler,
  getDonationBooking,
  getDonationBookings,
} from '../controllers/donationBookingsController.js'

const donationBookingsRouter = Router()

donationBookingsRouter.get('/', getDonationBookings)
donationBookingsRouter.get('/:id', getDonationBooking)
donationBookingsRouter.post('/', createDonationBookingHandler)

export default donationBookingsRouter
