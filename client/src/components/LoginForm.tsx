'use client'

import { useEffect, useState, type FormEvent } from 'react'
import Image from 'next/image'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import { useAuth } from '@/components/AuthProvider'
import { getAuthStatus, loginRequest, setupAdministrator } from '@/services/auth'

export default function LoginForm() {
  const { signIn } = useAuth()
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null)
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    getAuthStatus()
      .then((status) => {
        if (active) setNeedsSetup(status.needsSetup)
      })
      .catch(() => {
        if (active) setError('Unable to reach the server. Please try again.')
      })
    return () => {
      active = false
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const loginUsername = username.trim()
      const result = needsSetup
        ? await setupAdministrator({ name: name.trim(), mobile: '', username: loginUsername, password })
        : await loginRequest(loginUsername, password)
      signIn(result.token, result.user)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page login-page">
      <form className="coupon-form login-card" onSubmit={handleSubmit}>
        <Image
          className="login-brand-logo"
          src="/sannidhi_logo.png"
          alt="Sannidhi — Temple ERP Management System for Urwa Shri Mariyamma Temple"
          width={1536}
          height={1024}
          sizes="(max-width: 480px) 190px, 220px"
          loading="eager"
          unoptimized
        />
        <div className="coupon-form-title">
          <span className="coupon-form-icon">
            <LogIn size={18} />
          </span>
          <div>
            <span className="login-card-kicker">
              {needsSetup ? 'FIRST-TIME SETUP' : 'TEMPLE STAFF PORTAL'}
            </span>
            <h1 className="login-title">{needsSetup ? 'Create administrator' : 'Staff sign in'}</h1>
            <p>
              {needsSetup
                ? 'No staff accounts exist yet. Create the first Admin account.'
                : 'Sign in with your temple staff username and password.'}
            </p>
          </div>
        </div>
        {needsSetup && (
          <label className="coupon-field" htmlFor="login-name">
            <span>Name</span>
            <input
              id="login-name"
              type="text"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
        )}
        <label className="coupon-field" htmlFor="login-username">
          <span>Username</span>
          <input
            id="login-username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Enter your username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
        </label>
        <label className="coupon-field" htmlFor="login-password">
          <span>Password</span>
          <span className="password-input">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button
              className="password-toggle"
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
          {needsSetup && <small>At least 6 characters with a number and a special character.</small>}
        </label>
        <div className="coupon-feedback" aria-live="polite">
          {error ? (
            <p className="form-error" role="alert">{error}</p>
          ) : needsSetup === null ? (
            <p className="login-status" role="status">Checking sign-in service…</p>
          ) : null}
        </div>
        <button
          className="settings-primary-button"
          type="submit"
          disabled={busy || needsSetup === null}
        >
          {busy
            ? needsSetup ? 'Creating account…' : 'Signing in…'
            : needsSetup === null ? 'Checking…' : needsSetup ? 'Create account' : 'Sign in'}
        </button>
      </form>
    </main>
  )
}
