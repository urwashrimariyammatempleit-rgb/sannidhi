import { apiBaseUrl, serverUnavailableMessage } from '@/services/api'
import type {
  ErpModuleOption,
  NewStaffUser,
  SessionUser,
  StaffUser,
  UserPermissionRecord,
  UserRole,
} from '@/types/user'

const tokenKey = 'temple-erp-session'

export function getStoredToken(): string {
  if (typeof window === 'undefined') return ''
  window.localStorage.removeItem(tokenKey)
  return window.sessionStorage.getItem(tokenKey) ?? ''
}

export function storeToken(token: string) {
  window.sessionStorage.setItem(tokenKey, token)
}

export function clearToken() {
  window.sessionStorage.removeItem(tokenKey)
  window.localStorage.removeItem(tokenKey)
}

let unauthorizedHandler: (() => void) | undefined

export function setUnauthorizedHandler(handler: (() => void) | undefined) {
  unauthorizedHandler = handler
}

// Every service module calls fetch directly, so the session token is attached here
// for requests to the ERP API instead of changing each service.
if (typeof window !== 'undefined' && !('__templeAuthFetch' in window)) {
  const originalFetch = window.fetch.bind(window)
  Object.defineProperty(window, '__templeAuthFetch', { value: true })
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    if (!url.startsWith(apiBaseUrl)) return originalFetch(input, init)

    const token = getStoredToken()
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    if (token && !headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`)
    let response: Response
    try {
      response = await originalFetch(input, { ...init, headers })
    } catch (error) {
      if (error instanceof TypeError) throw new Error(serverUnavailableMessage)
      throw error
    }
    const isAuthEndpoint = url.startsWith(`${apiBaseUrl}/auth/`) && !url.endsWith('/auth/me')
    if (response.status === 401 && !isAuthEndpoint) {
      clearToken()
      unauthorizedHandler?.()
    }
    return response
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`, {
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
    if (response.ok) throw new Error('The service returned an invalid response.')
  }

  if (!response.ok) {
    throw new Error(
      typeof payload === 'object' &&
        payload !== null &&
        'error' in payload &&
        typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status}).`,
    )
  }
  return payload as T
}

type SessionResult = { token: string; user: SessionUser }

export async function getAuthStatus(): Promise<{ needsSetup: boolean }> {
  return request('/auth/status')
}

export function loginRequest(username: string, password: string): Promise<SessionResult> {
  return request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
}

export function setupAdministrator(input: NewStaffUser): Promise<SessionResult> {
  return request('/auth/setup', { method: 'POST', body: JSON.stringify(input) })
}

export async function getCurrentUser(): Promise<SessionUser> {
  return (await request<{ user: SessionUser }>('/auth/me')).user
}

export function getModuleOptions(): Promise<{
  modules: ErpModuleOption[]
  roles: Array<{ key: UserRole; label: string }>
}> {
  return request('/auth/modules')
}

export async function getUsers(): Promise<StaffUser[]> {
  return (await request<{ users: StaffUser[] }>('/users')).users
}

export async function createUser(input: NewStaffUser): Promise<StaffUser> {
  return (await request<{ user: StaffUser }>('/users', { method: 'POST', body: JSON.stringify(input) })).user
}

export async function updateUser(id: string, input: Partial<NewStaffUser>): Promise<StaffUser> {
  return (
    await request<{ user: StaffUser }>(`/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    })
  ).user
}

export async function deleteUser(id: string): Promise<void> {
  await request(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function getPermissions(): Promise<UserPermissionRecord[]> {
  return (await request<{ permissions: UserPermissionRecord[] }>('/user-permissions')).permissions
}

export async function savePermission(input: {
  userId: string
  roles: UserRole[]
  moduleKeys: string[]
}): Promise<void> {
  await request('/user-permissions', { method: 'POST', body: JSON.stringify(input) })
}

export async function deletePermission(userId: string): Promise<void> {
  await request(`/user-permissions/${encodeURIComponent(userId)}`, { method: 'DELETE' })
}
