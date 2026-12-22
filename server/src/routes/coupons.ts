import { Router } from 'express'
import {
  createCoupon,
  deleteCoupon,
  getActiveCoupons,
  getCoupons,
  streamCouponEvents,
  updateCoupon,
} from '../controllers/couponsController.js'

const couponsRouter = Router()

couponsRouter.get('/events', streamCouponEvents)
couponsRouter.get('/active', getActiveCoupons)
couponsRouter.get('/', getCoupons)
couponsRouter.post('/', createCoupon)
couponsRouter.patch('/:id', updateCoupon)
couponsRouter.delete('/:id', deleteCoupon)

export default couponsRouter
