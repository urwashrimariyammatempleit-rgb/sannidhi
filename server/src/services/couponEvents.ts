import type { Response } from 'express'

const subscribers = new Set<Response>()

export function subscribeToCouponChanges(response: Response): () => void {
  subscribers.add(response)
  return () => subscribers.delete(response)
}

export function publishCouponChange(): void {
  for (const response of subscribers) {
    if (response.destroyed || response.writableEnded) {
      subscribers.delete(response)
      continue
    }

    response.write('event: coupons-updated\ndata: {}\n\n')
  }
}
