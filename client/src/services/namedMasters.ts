import { apiBaseUrl } from '@/services/deities'
import type {
  NamedMasterApi,
  NamedMasterEntry,
  NamedMasterInput,
} from '@/types/namedMaster'

export class NamedMasterApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NamedMasterApiError'
  }
}

function isNamedMasterEntry(value: unknown): value is NamedMasterEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.id === 'string' &&
    typeof entry.name === 'string' &&
    typeof entry.createdAt === 'string' &&
    typeof entry.updatedAt === 'string'
  )
}

function createNamedMasterApi(
  endpoint: string,
  resourceLabel: string,
  collectionKey: string,
): NamedMasterApi {
  async function request<T>(url: string, init?: RequestInit): Promise<T> {
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...init?.headers,
      },
    })

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      if (response.ok) {
        throw new NamedMasterApiError(`${resourceLabel} service returned an invalid response.`)
      }
    }

    if (!response.ok) {
      const message =
        typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
          ? payload.error
          : `${resourceLabel} request failed (${response.status}).`
      throw new NamedMasterApiError(message)
    }

    return payload as T
  }

  return {
    async list() {
      const result = await request<Record<string, unknown>>(endpoint)
      const entries = result[collectionKey]
      if (!Array.isArray(entries) || !entries.every(isNamedMasterEntry)) {
        throw new NamedMasterApiError(`${resourceLabel} service returned invalid records.`)
      }
      return entries
    },
    async create(input: NamedMasterInput) {
      const result = await request<{ entry: NamedMasterEntry }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(input),
      })
      return result.entry
    },
    async update(id: string, input: NamedMasterInput) {
      const result = await request<{ entry: NamedMasterEntry }>(
        `${endpoint}/${encodeURIComponent(id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(input),
        },
      )
      return result.entry
    },
    async remove(id: string) {
      await request<{ deleted: boolean }>(`${endpoint}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
    },
  }
}

export const miscellaneousReceiptItemsApi = createNamedMasterApi(
  `${apiBaseUrl}/miscellaneous-receipt-items`,
  'Miscellaneous receipt item',
  'items',
)
