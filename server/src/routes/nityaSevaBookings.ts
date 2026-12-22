import { Router } from 'express'
import {
  createNityaSevaBookingHandler,
  getNityaSevaBooking,
  getNityaSevaBookingsReport,
  getNityaSevaBookingsReportSummary,
  getNityaSevaBookingHistory,
} from '../controllers/nityaSevaBookingsController.js'

const nityaSevaBookingsRouter = Router()

nityaSevaBookingsRouter.get('/report', getNityaSevaBookingsReport)
nityaSevaBookingsRouter.get('/report/summary', getNityaSevaBookingsReportSummary)
nityaSevaBookingsRouter.get('/', getNityaSevaBookingHistory)
nityaSevaBookingsRouter.get('/:id', getNityaSevaBooking)
nityaSevaBookingsRouter.post('/', createNityaSevaBookingHandler)

export default nityaSevaBookingsRouter
