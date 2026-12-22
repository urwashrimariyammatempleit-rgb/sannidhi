import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCouponUpdate, parseNewCoupon, CouponValidationError } from '../src/validators/couponValidator.js'

test('coupon serial prefixes are normalized and validated', () => {
  const coupon = parseNewCoupon({
    serialPrefix: ' c8 ',
    nameKn: 'Archana',
    deityId: 'deity-1',
    functionKey: null,
    bhatSevaPaymentRupees: 0,
    rateRupees: 100,
    isActive: true,
  })
  assert.equal(coupon.serialPrefix, 'C8')
  assert.equal(parseCouponUpdate({ serialPrefix: 'C2' }).serialPrefix, 'C2')
  assert.throws(
    () => parseCouponUpdate({ serialPrefix: 'C0' }),
    CouponValidationError,
  )
})
