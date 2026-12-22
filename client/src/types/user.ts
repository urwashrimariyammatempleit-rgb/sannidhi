export type UserRole = 'COUNTER_USER' | 'ADMIN' | 'REPORT_USER'

export const userRoleLabels: Record<UserRole, string> = {
  COUNTER_USER: 'Counter User',
  ADMIN: 'Admin',
  REPORT_USER: 'Report User',
}

export type SessionUser = {
  id: string
  name: string
  username: string
  roles: UserRole[]
  moduleKeys: string[]
}

export type StaffUser = {
  id: string
  name: string
  mobile: string
  username: string
  roles: UserRole[]
  createdAt: string
  updatedAt: string
}

export type NewStaffUser = {
  name: string
  mobile: string
  username: string
  password: string
}

export type ErpModuleOption = { key: string; name: string; path: string }

export type UserPermissionRecord = {
  userId: string
  userName: string
  username: string
  roles: UserRole[]
  moduleKeys: string[]
}
