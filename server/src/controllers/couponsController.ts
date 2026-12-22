import type { Request, Response } from 'express'
import {
  addCoupon,
  editCoupon,
  listCoupons,
  removeCoupon,
} from '../services/couponRepository.js'
import { publishCouponChange, subscribeToCouponChanges } from '../services/couponEvents.js'
import { parseCouponUpdate, parseNewCoupon } from '../validators/couponValidator.js'

export async function getCoupons(_request: Request, response: Response) {
  response.json({ coupons: await listCoupons() })
}

export async function getActiveCoupons(_request: Request, response: Response) {
  const coupons = await listCoupons()
  response.json({ coupons: coupons.filter((coupon) => coupon.isActive) })
}

export async function createCoupon(request: Request, response: Response) {
  const coupon = await addCoupon(parseNewCoupon(request.body))
  publishCouponChange()
  response.status(201).json({ coupon })
}

export async function updateCoupon(
  request: Request<{ id: string }>,
  response: Response,
) {
  const coupon = await editCoupon(request.params.id, parseCouponUpdate(request.body))
  publishCouponChange()
  response.json({ coupon })
}

export async function deleteCoupon(
  request: Request<{ id: string }>,
  response: Response,
) {
  await removeCoupon(request.params.id)
  publishCouponChange()
  response.json({ deleted: true })
}

export function streamCouponEvents(request: Request, response: Response) {
  response.status(200).set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  })
  response.flushHeaders()

  const unsubscribe = subscribeToCouponChanges(response)
  const heartbeat = setInterval(() => response.write(': keep-alive\n\n'), 25_000)
  response.on('close', () => {
    clearInterval(heartbeat)
    unsubscribe()
  })

  request.on('aborted', () => {
    clearInterval(heartbeat)
    unsubscribe()
  })
}
