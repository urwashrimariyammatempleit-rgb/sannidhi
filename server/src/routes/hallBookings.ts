import { Router } from 'express'
import {
  getBookedDates,
  getHallBookings,
  postHallBooking,
} from '../controllers/hallBookingsController.js'

const hallBookingsRouter = Router()

hallBookingsRouter.get('/', getHallBookings)
hallBookingsRouter.get('/booked-dates', getBookedDates)
hallBookingsRouter.post('/', postHallBooking)

export default hallBookingsRouter
