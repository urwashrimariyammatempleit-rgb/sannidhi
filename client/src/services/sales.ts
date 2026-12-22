import type {
  NewSalesItem,
  NewSalesTransaction,
  SalesItem,
  SalesItemUpdate,
  SalesTransaction,
} from '@/types/sales'

const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api').replace(
  /\/$/,
  '',
)
const salesItemsUrl = `${apiBaseUrl}/sales-items`
const salesTransactionsUrl = `${apiBaseUrl}/sales-transactions`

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
    if (response.ok) throw new Error('The sales service returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(
      typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
        ? payload.error
        : `Sales service request failed (${response.status}).`,
    )
  }
  return payload as T
}

export async function getSalesItems(activeOnly = false): Promise<SalesItem[]> {
  const result = await request<{ items: SalesItem[] }>(
    `${salesItemsUrl}${activeOnly ? '/active' : ''}`,
  )
  return result.items
}

export async function createSalesItem(item: NewSalesItem): Promise<SalesItem> {
  const result = await request<{ item: SalesItem }>(salesItemsUrl, {
    method: 'POST',
    body: JSON.stringify(item),
  })
  return result.item
}

export async function updateSalesItem(id: string, update: SalesItemUpdate): Promise<SalesItem> {
  const result = await request<{ item: SalesItem }>(`${salesItemsUrl}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
  return result.item
}

export async function deleteSalesItem(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${salesItemsUrl}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function getSalesTransactions(): Promise<SalesTransaction[]> {
  const result = await request<{ transactions: SalesTransaction[] }>(salesTransactionsUrl)
  return result.transactions
}

export async function createSalesTransaction(
  transaction: NewSalesTransaction,
): Promise<SalesTransaction> {
  const result = await request<{ transaction: SalesTransaction }>(salesTransactionsUrl, {
    method: 'POST',
    body: JSON.stringify(transaction),
  })
  return result.transaction
}
