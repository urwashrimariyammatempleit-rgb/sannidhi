import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { realpath, readFile, stat } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export type EncryptedField = {
  ciphertext: Buffer
  nonce: Buffer
  authTag: Buffer
  keyVersion: string
}

let configuredKey: Buffer | undefined

function parseEncryptionKey(value: string): Buffer {
  const key = Buffer.from(value.trim(), 'base64')
  if (key.length !== 32 || key.toString('base64') !== value.trim()) {
    throw new Error('The field encryption key must be base64-encoded 32-byte data.')
  }
  return key
}

function configuredKeyVersion(): string {
  const version = process.env.FIELD_ENCRYPTION_KEY_VERSION?.trim()
  if (!version || version.length > 32) {
    throw new Error('FIELD_ENCRYPTION_KEY_VERSION must be configured (maximum 32 characters).')
  }
  return version
}

export async function loadSensitiveDataKey(): Promise<void> {
  if (process.platform === 'linux') {
    const configuredPath = process.env.FIELD_ENCRYPTION_KEY_FILE?.trim()
    if (!configuredPath || !isAbsolute(configuredPath)) {
      throw new Error('FIELD_ENCRYPTION_KEY_FILE must point to an absolute, protected key file on Linux.')
    }

    const keyPath = await realpath(configuredPath).catch(() => {
      throw new Error('The configured field encryption key file is missing or unreadable.')
    })
    const repositoryRoot = await realpath(
      resolve(dirname(fileURLToPath(import.meta.url)), '../../../'),
    )
    const relativeToRepository = relative(repositoryRoot, keyPath)
    if (
      relativeToRepository === '' ||
      (!isAbsolute(relativeToRepository) &&
        relativeToRepository !== '..' &&
        !relativeToRepository.startsWith(`..${sep}`))
    ) {
      throw new Error('The field encryption key file must be outside the repository.')
    }

    const metadata = await stat(keyPath)
    if (!metadata.isFile() || (metadata.mode & 0o077) !== 0) {
      throw new Error('The field encryption key file must be a regular file accessible only to its owner.')
    }
    configuredKey = parseEncryptionKey(await readFile(keyPath, 'utf8'))
  } else {
    const value = process.env.FIELD_ENCRYPTION_KEY?.trim()
    if (!value) {
      throw new Error('FIELD_ENCRYPTION_KEY must be configured before the server starts.')
    }
    configuredKey = parseEncryptionKey(value)
  }
  configuredKeyVersion()
}

function encryptionKey(): Buffer {
  if (configuredKey) return configuredKey
  if (process.platform === 'linux') {
    throw new Error('The protected field encryption key must be loaded before accessing sensitive data.')
  }
  const configured = process.env.FIELD_ENCRYPTION_KEY?.trim()
  if (!configured) {
    throw new Error('FIELD_ENCRYPTION_KEY must be configured to read or write sensitive data.')
  }
  configuredKey = parseEncryptionKey(configured)
  return configuredKey
}

function keyVersion(): string {
  return configuredKeyVersion()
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
