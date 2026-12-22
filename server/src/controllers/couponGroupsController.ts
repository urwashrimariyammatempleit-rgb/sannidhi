import type { Request, Response } from 'express'
import {
  addCouponGroup,
  editCouponGroup,
  listCouponGroups,
  removeCouponGroup,
} from '../services/couponRepository.js'
import { publishCouponChange } from '../services/couponEvents.js'
import {
  parseCouponGroupUpdate,
  parseNewCouponGroup,
} from '../validators/couponValidator.js'

export async function getCouponGroups(_request: Request, response: Response) {
  response.json({ groups: await listCouponGroups() })
}

export async function createCouponGroup(request: Request, response: Response) {
  const group = await addCouponGroup(parseNewCouponGroup(request.body))
  publishCouponChange()
  response.status(201).json({ group })
}

export async function updateCouponGroup(
  request: Request<{ id: string }>,
  response: Response,
) {
  const group = await editCouponGroup(
    request.params.id,
    parseCouponGroupUpdate(request.body),
  )
  publishCouponChange()
  response.json({ group })
}

export async function deleteCouponGroup(
  request: Request<{ id: string }>,
  response: Response,
) {
  await removeCouponGroup(request.params.id)
  publishCouponChange()
  response.json({ deleted: true })
}
