import { Router } from 'express'
import { getDashboardIncome } from '../controllers/dashboardController.js'

const dashboardRouter = Router()
dashboardRouter.get('/income', getDashboardIncome)

export default dashboardRouter
