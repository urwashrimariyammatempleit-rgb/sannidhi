'use client'

import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
} from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import { useAuth } from '@/components/AuthProvider'
import { userRoleLabels } from '@/types/user'

export default function AppHeader() {
  const [profileOpen, setProfileOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [currentTime, setCurrentTime] = useState<Date | null>(null)
  const profileWrapRef = useRef<HTMLDivElement>(null)
  const { user, signOut } = useAuth()
  const pathname = usePathname()
  const isLoginPage = pathname === '/login'
  const isDashboard = pathname === '/dashboard'
  const initials = user
    ? user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
    : '--'
  const roleText = user && user.roles.length > 0
    ? user.roles.map((role) => userRoleLabels[role]).join(', ')
    : 'Staff account'
  const currentDate = new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date())
  const currentDateTime = currentTime
    ? new Intl.DateTimeFormat('en-IN', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata',
      }).format(currentTime)
    : 'Loading local time…'

  useEffect(() => {
    const updateTime = () => setCurrentTime(new Date())
    updateTime()
    const interval = window.setInterval(updateTime, 60_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (!profileOpen) return
    function closeOnOutside(event: MouseEvent) {
      if (!profileWrapRef.current?.contains(event.target as Node)) setProfileOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setProfileOpen(false)
    }
    document.addEventListener('mousedown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('mousedown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [profileOpen])

  return (
    <header className={`app-header${isLoginPage && !user ? ' app-header-login' : ''}`}>
      <div className="header-inner">
        <Link
          className="brand"
          href={user ? '/dashboard' : '/login'}
          aria-label="Urwa Shri Mariyamma Temple staff portal"
        >
          <span className="brand-mark" aria-hidden="true">
            <Image src="/mariyamma-header.png" alt="" width={54} height={54} />
          </span>
          <span className="brand-copy">
            <span className="brand-name">Urwa Shri Mariyamma Temple</span>
            <span className="brand-kannada">ಶ್ರೀ ಮಾರಿಯಮ್ಮ ದೇವಸ್ಥಾನ</span>
          </span>
        </Link>

        <div className="header-tools">
          {user && !isDashboard && (
            <Link
              className="header-home-link"
              href="/dashboard"
              aria-label="Return to dashboard"
              title="Return to dashboard"
            >
              <LayoutDashboard size={16} />
              <span>Home</span>
            </Link>
          )}
          {isLoginPage && !user && (
            <span className="login-portal-badge">STAFF PORTAL</span>
          )}
          <div
            className={`header-date${isLoginPage && !user ? ' header-date-portal' : ''}`}
            aria-label={isLoginPage && !user ? 'Current date and time in India' : 'Current date'}
          >
            <CalendarDays size={15} />
            {isLoginPage && !user ? (
              <time dateTime={currentTime?.toISOString()}>{currentDateTime}</time>
            ) : (
              <span>{currentDate}</span>
            )}
          </div>
          <div className="profile-wrap" ref={profileWrapRef}>
            <button
              className="profile-button"
              type="button"
              aria-expanded={profileOpen}
              onClick={() => setProfileOpen((open) => !open)}
            >
              <span className="avatar">{initials}</span>
              <span className="profile-text">
                <strong>{user?.name ?? 'Not signed in'}</strong>
                <small>{roleText}</small>
              </span>
              <ChevronDown size={15} className={profileOpen ? 'chevron rotated' : 'chevron'} />
            </button>
            {profileOpen && (
              <div className="profile-popover">
                <div className="popover-heading">
                  <span className="avatar">{initials}</span>
                  <span className="popover-user">
                    <strong>{user?.name ?? 'Not signed in'}</strong>
                    <small>{user ? `@${user.username}` : 'Please sign in'}</small>
                    {user && <b>{roleText}</b>}
                  </span>
                </div>
                {user && (
                  <button
                    className="profile-sign-out"
                    type="button"
                    onClick={() => {
                      setProfileOpen(false)
                      signOut()
                    }}
                  >
                    <LogOut size={15} /> Sign out
                  </button>
                )}
              </div>
            )}
          </div>
          <button
            className="icon-button mobile-menu-button"
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation' : 'Open navigation'}
            onClick={() => setMobileMenuOpen((open) => !open)}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      <div className={`mobile-nav ${mobileMenuOpen ? 'mobile-nav-open' : ''}`}>
        <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)}>
          <LayoutDashboard size={16} /> Dashboard
        </Link>
        {!isDashboard && (
          <Link href="/dashboard" onClick={() => setMobileMenuOpen(false)}>
            <ArrowLeft size={16} /> Back to dashboard
          </Link>
        )}
      </div>
    </header>
  )
}
