import { Router } from 'express'
import {
  createCouponGroup,
  deleteCouponGroup,
  getCouponGroups,
  updateCouponGroup,
} from '../controllers/couponGroupsController.js'

const couponGroupsRouter = Router()

couponGroupsRouter.get('/', getCouponGroups)
couponGroupsRouter.post('/', createCouponGroup)
couponGroupsRouter.patch('/:id', updateCouponGroup)
couponGroupsRouter.delete('/:id', deleteCouponGroup)

export default couponGroupsRouter
