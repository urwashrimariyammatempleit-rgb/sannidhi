import { Router } from 'express'
import {
  createShashwathaSevaBookingHandler,
  getShashwathaSevaBooking,
  getShashwathaSevaBookingHistory,
} from '../controllers/shashwathaSevaBookingsController.js'

const shashwathaSevaBookingsRouter = Router()

shashwathaSevaBookingsRouter.get('/', getShashwathaSevaBookingHistory)
shashwathaSevaBookingsRouter.get('/:id', getShashwathaSevaBooking)
shashwathaSevaBookingsRouter.post('/', createShashwathaSevaBookingHandler)

export default shashwathaSevaBookingsRouter
