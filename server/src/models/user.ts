export const userRoles = ['COUNTER_USER', 'ADMIN', 'REPORT_USER'] as const
export type UserRole = (typeof userRoles)[number]

export const userRoleLabels: Record<UserRole, string> = {
  COUNTER_USER: 'Counter User',
  ADMIN: 'Admin',
  REPORT_USER: 'Report User',
}

// Keys match the client module paths (without the leading slash).
export const erpModules = [
  { key: 'nitya-seva', name: 'Nitya Seva', path: '/nitya-seva' },
  { key: 'shashwat-seva', name: 'Shashwatha Seva', path: '/shashwat-seva' },
  { key: 'donation', name: 'Donation', path: '/donation' },
  { key: 'miscellaneous-receipts', name: 'Miscellaneous Receipts', path: '/miscellaneous-receipts' },
  { key: 'coupons', name: 'Coupons', path: '/coupons' },
  { key: 'reports', name: 'Reports', path: '/reports' },
  { key: 'settings', name: 'Settings', path: '/settings' },
  { key: 'hall-booking', name: 'Hall Booking', path: '/hall-booking' },
] as const
export type ErpModule = (typeof erpModules)[number]
export type ErpModuleKey = ErpModule['key']

export type StoredUser = {
  id: string
  name: string
  mobile: string
  username: string
  passwordHash: string
  createdAt: string
  updatedAt: string
}

export type UserPermission = {
  userId: string
  roles: UserRole[]
  moduleKeys: ErpModuleKey[]
  createdAt: string
  updatedAt: string
}

export type PublicUser = {
  id: string
  name: string
  mobile: string
  username: string
  roles: UserRole[]
  createdAt: string
  updatedAt: string
}

export type SessionUser = {
  id: string
  name: string
  username: string
  roles: UserRole[]
  moduleKeys: ErpModuleKey[]
}

export type NewUser = {
  name: string
  mobile: string
  username: string
  password: string
}

export type UserUpdate = {
  name: string
  mobile: string
  username: string
  password?: string
}

export type PermissionInput = {
  userId: string
  roles: UserRole[]
  moduleKeys: ErpModuleKey[]
}
