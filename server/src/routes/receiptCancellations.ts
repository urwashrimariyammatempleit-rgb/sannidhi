import { Router } from 'express'
import type { Request, Response } from 'express'
import { getSessionUser } from '../middleware/auth.js'
import { cancelReceipt } from '../services/receiptCancellationRepository.js'

const receiptCancellationsRouter = Router()

receiptCancellationsRouter.post('/:module/:receiptId', async (
  request: Request<{ module: string; receiptId: string }>,
  response: Response,
) => {
  const reason = typeof request.body?.reason === 'string' ? request.body.reason : ''
  const receipt = await cancelReceipt(
    request.params.module,
    request.params.receiptId,
    getSessionUser(response).id,
    reason,
  )
  response.json({ receipt })
})

export default receiptCancellationsRouter
