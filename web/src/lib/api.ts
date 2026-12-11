// Where API calls go. Unset VITE_API_URL keeps them same-origin (/api/v1, proxied by Vite in dev and by the host's
// rewrite in production); set at build time, it points at the API's own host (cross-origin, so the API needs CORS).

/**
 * The API's origin from VITE_API_URL: trimmed, without trailing slashes, and https when no scheme is given (a bare
 * hostname, e.g. from Render's `fromService`). Empty when unset, keeping the base URL relative.
 */
export function resolveApiOrigin(value: string | undefined) {
  const url = value?.trim() ?? ''
  if (!url) return ''
  return (/^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`).replace(/\/+$/, '')
}

export const API_BASE_URL = `${resolveApiOrigin(import.meta.env.VITE_API_URL)}/api/v1`

/**
 * A link to a page of this app, on the address the app is open at (e.g. `/join/<token>` → https://app.example/join/…).
 * Share links are built here rather than taken from the API's `url`, which depends on the server's APP_BASE_URL being
 * set right; the app always knows its own address.
 */
export function appLink(path: string, origin: string = window.location.origin) {
  return `${origin.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`
}
