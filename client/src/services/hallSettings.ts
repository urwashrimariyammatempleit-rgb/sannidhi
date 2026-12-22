import { apiBaseUrl } from '@/services/deities'
import type { Hall, HallCharge, HallFloor } from '@/types/hallSettings'

const endpoint = `${apiBaseUrl}/hall-settings`

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
  })
  const payload = await response.json().catch(() => null) as Record<string, unknown> | null
  if (!response.ok) {
    throw new Error(
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status}).`,
    )
  }
  return payload as T
}

export async function getHallFloors(): Promise<HallFloor[]> {
  return (await request<{ floors: HallFloor[] }>(`${endpoint}/floors`)).floors
}

export async function createHallFloor(name: string): Promise<HallFloor> {
  return (await request<{ floor: HallFloor }>(`${endpoint}/floors`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  })).floor
}

export async function updateHallFloor(id: string, name: string): Promise<HallFloor> {
  return (await request<{ floor: HallFloor }>(`${endpoint}/floors/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  })).floor
}

export async function deleteHallFloor(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${endpoint}/floors/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function getHalls(): Promise<Hall[]> {
  return (await request<{ halls: Hall[] }>(`${endpoint}/halls`)).halls
}

export async function createHall(input: { name: string; floorId: string }): Promise<Hall> {
  return (await request<{ hall: Hall }>(`${endpoint}/halls`, {
    method: 'POST',
    body: JSON.stringify(input),
  })).hall
}

export async function updateHall(id: string, input: { name: string; floorId: string }): Promise<Hall> {
  return (await request<{ hall: Hall }>(`${endpoint}/halls/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })).hall
}

export async function deleteHall(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${endpoint}/halls/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export async function getHallCharges(): Promise<HallCharge[]> {
  return (await request<{ charges: HallCharge[] }>(`${endpoint}/charges`)).charges
}

export async function createHallCharge(input: {
  hallId: string
  chargeName: string
  amountRupees: number
  cgstPercent: number
  sgstPercent: number
}): Promise<HallCharge> {
  return (await request<{ charge: HallCharge }>(`${endpoint}/charges`, {
    method: 'POST',
    body: JSON.stringify(input),
  })).charge
}

export async function updateHallCharge(
  id: string,
  input: {
    hallId: string
    chargeName: string
    amountRupees: number
    cgstPercent: number
    sgstPercent: number
  },
): Promise<HallCharge> {
  return (await request<{ charge: HallCharge }>(`${endpoint}/charges/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })).charge
}

export async function deleteHallCharge(id: string): Promise<void> {
  await request<{ deleted: boolean }>(`${endpoint}/charges/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}
