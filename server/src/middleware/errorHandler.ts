import type { ErrorRequestHandler } from 'express'
import {
  CouponDeityNotFoundError,
  CouponDuplicateNameError,
  CouponFunctionKeyConflictError,
  CouponGroupDuplicateNameError,
  CouponGroupInUseError,
  CouponGroupNotFoundError,
  CouponInUseError,
  CouponNotFoundError,
  CouponSerialPrefixConflictError,
} from '../services/couponRepository.js'
import {
  DeityInUseError,
  DeityDuplicateNameError,
  DeityNotFoundError,
} from '../services/deityRepository.js'
import {
  NityaSevaDeityNotFoundError,
  NityaSevaInUseError,
  NityaSevaDuplicateNumberError,
  NityaSevaIntegrityError,
  NityaSevaNotFoundError,
} from '../services/nityaSevaRepository.js'
import {
  ShashwathaSevaDeityNotFoundError,
  ShashwathaSevaIntegrityError,
  ShashwathaSevaInUseError,
  ShashwathaSevaNotFoundError,
} from '../services/shashwathaSevaRepository.js'
import {
  CouponTransactionConflictError,
  CouponTransactionNotFoundError,
} from '../services/couponTransactionRepository.js'
import { CouponValidationError } from '../validators/couponValidator.js'
import { CouponTransactionValidationError } from '../validators/couponTransactionValidator.js'
import { DeityValidationError } from '../validators/deityValidator.js'
import { NityaSevaValidationError } from '../validators/nityaSevaValidator.js'
import { ShashwathaSevaValidationError } from '../validators/shashwathaSevaValidator.js'
import {
  NamedMasterDuplicateNameError,
  NamedMasterInUseError,
  NamedMasterNotFoundError,
} from '../services/namedMasterRepository.js'
import { NamedMasterValidationError } from '../validators/namedMasterValidator.js'
import {
  NityaSevaBookingConflictError,
  NityaSevaBookingNotFoundError,
} from '../services/nityaSevaBookingRepository.js'
import {
  SevedarInUseError,
  SevedarNotFoundError,
} from '../services/sevedarRepository.js'
import { NityaSevaBookingValidationError } from '../validators/nityaSevaBookingValidator.js'
import { SevedarValidationError } from '../validators/sevedarValidator.js'
import {
  ShashwathaSevaBookingConflictError,
  ShashwathaSevaBookingNotFoundError,
} from '../services/shashwathaSevaBookingRepository.js'
import { ShashwathaSevaBookingValidationError } from '../validators/shashwathaSevaBookingValidator.js'
import {
  DonationTypeDuplicateNameError,
  DonationTypeInUseError,
  DonationTypeNotFoundError,
} from '../services/donationTypeRepository.js'
import { DonationTypeValidationError } from '../validators/donationTypeValidator.js'
import {
  DonationBookingConflictError,
  DonationBookingNotFoundError,
} from '../services/donationBookingRepository.js'
import { DonationBookingValidationError } from '../validators/donationBookingValidator.js'
import {
  MiscellaneousReceiptConflictError,
  MiscellaneousReceiptNotFoundError,
} from '../services/miscellaneousReceiptRepository.js'
import { MiscellaneousReceiptValidationError } from '../validators/miscellaneousReceiptValidator.js'
import {
  SalesItemDuplicateNameError,
  SalesItemInUseError,
  SalesItemNotFoundError,
} from '../services/salesItemRepository.js'
import {
  SalesTransactionConflictError,
  SalesTransactionNotFoundError,
} from '../services/salesTransactionRepository.js'
import { SalesValidationError } from '../validators/salesValidator.js'
import {
  BankDefaultInactiveError,
  BankDuplicateError,
  BankInUseError,
  BankNotFoundError,
} from '../services/bankRepository.js'
import { BankValidationError } from '../validators/bankValidator.js'
import {
  AuthSetupClosedError,
  InvalidCredentialsError,
  UserDuplicateUsernameError,
  UserNotFoundError,
  UserProtectedError,
} from '../services/userRepository.js'
import { UserValidationError } from '../validators/userValidator.js'
import {
  HallChargeNotFoundError,
  HallFloorNotFoundError,
  HallNotFoundError,
  HallSettingsDuplicateError,
  HallSettingsInUseError,
  HallSettingsValidationError,
} from '../services/hallSettingsRepository.js'
import {
  HallBookingConflictError,
  HallBookingValidationError,
} from '../services/hallBookingRepository.js'
import { ReceiptCancellationError } from '../services/receiptCancellationRepository.js'

export const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error)
    return
  }

  if (error instanceof ReceiptCancellationError) {
    response.status(error.message === 'Receipt not found.' ? 404 : 400).json({ error: error.message })
    return
  }

  if (error instanceof HallBookingValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof HallBookingConflictError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof HallSettingsValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (
    error instanceof HallFloorNotFoundError ||
    error instanceof HallNotFoundError ||
    error instanceof HallChargeNotFoundError
  ) {
    response.status(404).json({ error: error.message })
    return
  }

  if (
    error instanceof HallSettingsDuplicateError ||
    error instanceof HallSettingsInUseError
  ) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof UserValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof InvalidCredentialsError) {
    response.status(401).json({ error: error.message })
    return
  }

  if (error instanceof UserNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (
    error instanceof UserDuplicateUsernameError ||
    error instanceof UserProtectedError ||
    error instanceof AuthSetupClosedError
  ) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof BankValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof BankNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof BankDuplicateError || error instanceof BankInUseError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof BankDefaultInactiveError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof SalesValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof SalesItemNotFoundError || error instanceof SalesTransactionNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (
    error instanceof SalesItemDuplicateNameError ||
    error instanceof SalesItemInUseError ||
    error instanceof SalesTransactionConflictError
  ) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof CouponValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof CouponNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof CouponGroupNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof CouponDeityNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (
    error instanceof CouponFunctionKeyConflictError ||
    error instanceof CouponDuplicateNameError ||
    error instanceof CouponGroupDuplicateNameError ||
    error instanceof CouponSerialPrefixConflictError ||
    error instanceof CouponInUseError
  ) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof CouponGroupInUseError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof CouponTransactionValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof CouponTransactionConflictError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof CouponTransactionNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof DeityValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof DeityNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof DeityDuplicateNameError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof DeityInUseError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof NityaSevaValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof NityaSevaNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof NityaSevaInUseError || error instanceof NityaSevaDuplicateNumberError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof NityaSevaDeityNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof NityaSevaIntegrityError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof ShashwathaSevaValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof ShashwathaSevaNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof ShashwathaSevaDeityNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof ShashwathaSevaIntegrityError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof ShashwathaSevaInUseError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof NamedMasterValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof NamedMasterNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof NamedMasterDuplicateNameError || error instanceof NamedMasterInUseError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof DonationTypeValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof DonationTypeNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (
    error instanceof DonationTypeDuplicateNameError ||
    error instanceof DonationTypeInUseError
  ) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof MiscellaneousReceiptValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof MiscellaneousReceiptNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof MiscellaneousReceiptConflictError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (error instanceof DonationBookingValidationError) {
    response.status(400).json({ error: error.message })
    return
  }

  if (error instanceof DonationBookingNotFoundError) {
    response.status(404).json({ error: error.message })
    return
  }

  if (error instanceof DonationBookingConflictError) {
    response.status(409).json({ error: error.message })
    return
  }

  if (
    error instanceof SevedarValidationError ||
    error instanceof NityaSevaBookingValidationError ||
    error instanceof ShashwathaSevaBookingValidationError
  ) {
    response.status(400).json({ error: error.message })
    return
  }

  if (
    error instanceof SevedarNotFoundError ||
    error instanceof NityaSevaBookingNotFoundError ||
    error instanceof ShashwathaSevaBookingNotFoundError
  ) {
    response.status(404).json({ error: error.message })
    return
  }

  if (
    error instanceof SevedarInUseError ||
    error instanceof NityaSevaBookingConflictError ||
    error instanceof ShashwathaSevaBookingConflictError
  ) {
    response.status(409).json({ error: error.message })
    return
  }

  console.error('Unhandled API error:', error)
  response.status(500).json({ error: 'Internal server error.' })
}
