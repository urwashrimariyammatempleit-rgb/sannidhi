import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export type EncryptedField = {
  ciphertext: Buffer
  nonce: Buffer
  authTag: Buffer
  keyVersion: string
}

function encryptionKey(): Buffer {
  const configured = process.env.FIELD_ENCRYPTION_KEY?.trim()
  if (!configured) {
    throw new Error('FIELD_ENCRYPTION_KEY must be configured to read or write sensitive data.')
  }

  const key = Buffer.from(configured, 'base64')
  if (key.length !== 32 || key.toString('base64') !== configured) {
    throw new Error('FIELD_ENCRYPTION_KEY must be a base64-encoded 32-byte key.')
  }
  return key
}

function keyVersion(): string {
  const version = process.env.FIELD_ENCRYPTION_KEY_VERSION?.trim()
  if (!version || version.length > 32) {
    throw new Error('FIELD_ENCRYPTION_KEY_VERSION must be configured (maximum 32 characters).')
  }
  return version
}

export function encryptSensitiveField(value: string): EncryptedField {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce)
  const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return {
    ciphertext,
    nonce,
    authTag: cipher.getAuthTag(),
    keyVersion: keyVersion(),
  }
}

export function decryptSensitiveField(value: EncryptedField): string {
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), value.nonce)
  decipher.setAuthTag(value.authTag)
  return Buffer.concat([decipher.update(value.ciphertext), decipher.final()]).toString('utf8')
}
