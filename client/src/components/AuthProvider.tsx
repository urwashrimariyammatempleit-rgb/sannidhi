'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  clearToken,
  getCurrentUser,
  getStoredToken,
  setUnauthorizedHandler,
  storeToken,
} from '@/services/auth'
import type { SessionUser } from '@/types/user'

type AuthContextValue = {
  user: SessionUser | null
  checking: boolean
  signIn: (token: string, user: SessionUser) => void
  signOut: () => void
  canAccess: (moduleKey: string) => boolean
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside AuthProvider.')
  return value
}

// Paths without a restricted module (dashboard, login, unknown pages) return no key.
function moduleKeyForPath(pathname: string): string | null {
  const segment = pathname.split('/')[1] ?? ''
  const restricted = [
    'nitya-seva',
    'shashwat-seva',
    'donation',
    'miscellaneous-receipts',
    'coupons',
    'reports',
    'settings',
    'hall-booking',
  ]
  return restricted.includes(segment) ? segment : null
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [checking, setChecking] = useState(true)
  const pathname = usePathname()
  const router = useRouter()
  const isLoginPage = pathname === '/login'

  const signOut = useCallback(() => {
    clearToken()
    setUser(null)
  }, [])

  const signIn = useCallback((token: string, nextUser: SessionUser) => {
    storeToken(token)
    setUser(nextUser)
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(signOut)
    return () => setUnauthorizedHandler(undefined)
  }, [signOut])

  useEffect(() => {
    let active = true
    if (!getStoredToken()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setChecking(false)
      return
    }
    getCurrentUser()
      .then((current) => {
        if (active) setUser(current)
      })
      .catch(() => clearToken())
      .finally(() => {
        if (active) setChecking(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (checking) return
    if (!user && !isLoginPage) router.replace('/login')
    if (user && isLoginPage) router.replace('/dashboard')
  }, [checking, user, isLoginPage, router])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      checking,
      signIn,
      signOut,
      canAccess: (moduleKey) => user?.moduleKeys.includes(moduleKey) ?? false,
    }),
    [user, checking, signIn, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Renders the page only for a signed-in user who may open the current module.
export function AuthGate({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth()
  const pathname = usePathname()
  const isLoginPage = pathname === '/login'
  const requiredModule = moduleKeyForPath(pathname)
  let content: ReactNode = children
  if (checking || (!user && !isLoginPage) || (user && isLoginPage)) {
    content = (
      <main className="page">
        <p className="coupon-empty-state" role="status">Loading...</p>
      </main>
    )
  } else if (user && requiredModule && !user.moduleKeys.includes(requiredModule)) {
    content = (
      <main className="page">
        <div className="coupon-empty-state" role="alert">
          <strong>Access denied</strong>
          <span>Your account does not have permission to open this module.</span>
          <Link className="secondary-button" href="/dashboard">
            Back to dashboard
          </Link>
        </div>
      </main>
    )
  }

  return <>{content}</>
}
