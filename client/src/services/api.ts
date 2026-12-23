const configuredApiUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim()

if (
  process.env.NODE_ENV === 'production' &&
  configuredApiUrl &&
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(configuredApiUrl)
) {
  throw new Error('Production API configuration must not point to localhost.')
}

export const apiBaseUrl = (
  configuredApiUrl ??
  (process.env.NODE_ENV === 'production' ? '/api' : 'http://127.0.0.1:4000/api')
).replace(/\/$/, '')

export const serverUnavailableMessage =
  'The server is not reachable. Check your connection and try again.'
