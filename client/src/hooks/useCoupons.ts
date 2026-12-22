'use client'

import { useCallback, useEffect, useState } from 'react'
import { getCouponEventsUrl, getCoupons } from '@/services/coupons'
import type { Coupon } from '@/types/coupon'

export function useCoupons(activeOnly: boolean) {
  const [coupons, setCoupons] = useState<Coupon[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [liveUpdatesConnected, setLiveUpdatesConnected] = useState(false)

  const refresh = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      const nextCoupons = await getCoupons(activeOnly)
      setCoupons(nextCoupons)
      setError('')
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to load coupons. Please try again.',
      )
    } finally {
      setLoading(false)
    }
  }, [activeOnly])

  useEffect(() => {
    let isCurrent = true
    const eventSource = new EventSource(getCouponEventsUrl())
    const onCouponsUpdated = () => {
      void refresh()
    }

    eventSource.addEventListener('coupons-updated', onCouponsUpdated)
    eventSource.onopen = () => setLiveUpdatesConnected(true)
    eventSource.onerror = () => setLiveUpdatesConnected(false)

    getCoupons(activeOnly)
      .then((nextCoupons) => {
        if (!isCurrent) return
        setCoupons(nextCoupons)
        setError('')
      })
      .catch((requestError: unknown) => {
        if (!isCurrent) return
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Unable to load coupons. Please try again.',
        )
      })
      .finally(() => {
        if (isCurrent) setLoading(false)
      })

    return () => {
      isCurrent = false
      eventSource.removeEventListener('coupons-updated', onCouponsUpdated)
      eventSource.close()
    }
  }, [activeOnly, refresh])

  return { coupons, loading, error, liveUpdatesConnected, refresh }
}
