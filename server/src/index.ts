import cors from 'cors'
import express from 'express'
import { authenticate, authorizeModules } from './middleware/auth.js'
import { errorHandler } from './middleware/errorHandler.js'
import { authRouter, userPermissionsRouter, usersRouter } from './routes/auth.js'
import couponGroupsRouter from './routes/couponGroups.js'
import couponTransactionsRouter from './routes/couponTransactions.js'
import couponsRouter from './routes/coupons.js'
import donationBookingsRouter from './routes/donationBookings.js'
import donationTypesRouter from './routes/donationTypes.js'
import deitiesRouter from './routes/deities.js'
import healthRouter from './routes/health.js'
import nityaSevasRouter from './routes/nityaSevas.js'
import nityaSevaBookingsRouter from './routes/nityaSevaBookings.js'
import sevedarsRouter from './routes/sevedars.js'
import shashwathaSevasRouter from './routes/shashwathaSevas.js'
import shashwathaSevaBookingsRouter from './routes/shashwathaSevaBookings.js'
import miscellaneousReceiptItemsRouter from './routes/miscellaneousReceiptItems.js'
import miscellaneousReceiptsRouter from './routes/miscellaneousReceipts.js'
import salesItemsRouter from './routes/salesItems.js'
import banksRouter from './routes/banks.js'
import salesTransactionsRouter from './routes/salesTransactions.js'
import dashboardRouter from './routes/dashboard.js'
import hallSettingsRouter from './routes/hallSettings.js'
import hallBookingsRouter from './routes/hallBookings.js'
import receiptCancellationsRouter from './routes/receiptCancellations.js'

const app = express()
const port = Number(process.env.PORT ?? 4000)
const configuredOrigins = (process.env.CLIENT_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)
// Next.js falls back to another port (e.g. 3001) when 3000 is busy, so local
// dev origins on any port are allowed unless CLIENT_ORIGINS is set explicitly.
const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/

app.use(
  cors({
    origin: (origin, callback) => {
      callback(
        null,
        !origin ||
          (configuredOrigins.length > 0
            ? configuredOrigins.includes(origin)
            : localOrigin.test(origin)),
      )
    },
  }),
)
app.use(express.json())
app.use('/health', healthRouter)
app.use('/api', authenticate, authorizeModules)
app.use('/api/auth', authRouter)
app.use('/api/users', usersRouter)
app.use('/api/user-permissions', userPermissionsRouter)
app.use('/api/coupon-groups', couponGroupsRouter)
app.use('/api/coupons', couponsRouter)
app.use('/api/coupon-transactions', couponTransactionsRouter)
app.use('/api/banks', banksRouter)
app.use('/api/sales-items', salesItemsRouter)
app.use('/api/sales-transactions', salesTransactionsRouter)
app.use('/api/donation-bookings', donationBookingsRouter)
app.use('/api/miscellaneous-receipt-items', miscellaneousReceiptItemsRouter)
app.use('/api/miscellaneous-receipts', miscellaneousReceiptsRouter)
app.use('/api/donation-types', donationTypesRouter)
app.use('/api/deities', deitiesRouter)
app.use('/api/nitya-sevas', nityaSevasRouter)
app.use('/api/shashwatha-sevas', shashwathaSevasRouter)
app.use('/api/shashwatha-seva-bookings', shashwathaSevaBookingsRouter)
app.use('/api/sevedars', sevedarsRouter)
app.use('/api/nitya-seva-bookings', nityaSevaBookingsRouter)
app.use('/api/dashboard', dashboardRouter)
app.use('/api/hall-settings', hallSettingsRouter)
app.use('/api/hall-bookings', hallBookingsRouter)
app.use('/api/receipt-cancellations', receiptCancellationsRouter)
app.use(errorHandler)

app.listen(port, () => {
  console.info(`Temple ERP API listening on port ${port}`)
})
