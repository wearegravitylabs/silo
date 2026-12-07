import { api, uploadWithProgress } from '@/lib/api-client'
import { queryClient } from '@/lib/query-client'
import { createVault, rewrapKey, unwrapKey, verifierFor, type Kdf } from './crypto'
import type { VaultDocument, VaultStatus } from './types'

// A real portfolio's vault is the API's: its documents, shared by everyone in the portfolio, and its password, which
// only ever reaches the API as a verifier (see crypto.ts). Unlocking opens the vault key here, in memory only, so the
// vault locks again on reload (or after the user's auto-lock time).
// TODO: files are still uploaded as they are (the API accepts plain files); they're encrypted with the key next.

// ─── Password and unlocking ───────────────────────────────────────────────────

/** GET /vault/status: whether there's a password, and what the browser needs to unlock with it. */
interface ApiVaultStatus {
  password_set: boolean
  salt: string | null
  kdf: Kdf | null
  key_version: number
  /** The user's vault.auto_lock_minutes setting; 0 = never */
  auto_lock_minutes: number
  /** Set while unlocking is blocked after too many wrong tries */
  locked_until: string | null
}

const vaultPath = (portfolioId: string) => `/portfolios/${portfolioId}/vault`

/** Each unlocked vault's key, for this page load only; `until` is when auto-lock closes it (by the wall clock). */
const keys = new Map<string, { key: CryptoKey; keyVersion: number; until?: number; lock?: ReturnType<typeof setTimeout> }>()

/** Forgets the key and its documents; the page shows the lock screen again. */
function lockNow(portfolioId: string) {
  clearTimeout(keys.get(portfolioId)?.lock)
  keys.delete(portfolioId)
  // vaultKeys (queries.ts): documents are fetched again only after unlocking.
  queryClient.removeQueries({ queryKey: ['vault', portfolioId, 'documents'] })
  void queryClient.invalidateQueries({ queryKey: ['vault', portfolioId, 'status'] })
}

/** True while the vault's key is held and its auto-lock time hasn't passed (it's locked on the spot if it has). */
function isOpen(portfolioId: string) {
  const held = keys.get(portfolioId)
  if (held?.until && Date.now() >= held.until) lockNow(portfolioId)
  return keys.has(portfolioId)
}

/** Holds the vault key until reload, or for the user's auto-lock time when they've set one. */
function keep(portfolioId: string, key: CryptoKey, keyVersion: number, autoLockMinutes: number) {
  clearTimeout(keys.get(portfolioId)?.lock)
  const ms = autoLockMinutes * 60_000
  const until = autoLockMinutes > 0 ? Date.now() + ms : undefined
  const lock = until ? setTimeout(() => lockNow(portfolioId), ms) : undefined
  keys.set(portfolioId, { key, keyVersion, until, lock })
}

// Timers can stall while the computer sleeps (or the tab is frozen), so coming back checks the real time too.
if (typeof document !== 'undefined') {
  const recheck = () => [...keys.keys()].forEach(isOpen)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && recheck())
  window.addEventListener('focus', recheck)
  window.addEventListener('pageshow', recheck)
}

// Signing out clears the cache (lib/session): the vault's status goes with it, and so must its key, so a vault never
// stays open for whoever signs in next in this tab.
queryClient.getQueryCache().subscribe((event) => {
  const [scope, portfolioId, part] = event.query.queryKey
  if (event.type === 'removed' && scope === 'vault' && part === 'status' && typeof portfolioId === 'string') {
    clearTimeout(keys.get(portfolioId)?.lock)
    keys.delete(portfolioId)
  }
})

/** The unlocked vault's key, or null while it's locked. */
export const vaultKey = (portfolioId: string) => (isOpen(portfolioId) ? keys.get(portfolioId)! : null)

const fetchStatus = (portfolioId: string) => api<ApiVaultStatus>(`${vaultPath(portfolioId)}/status`)
const UNLOCKED: VaultStatus = { has_password: true, unlocked: true }

export const getVaultStatus = async (portfolioId: string): Promise<VaultStatus> => {
  const status = await fetchStatus(portfolioId)
  return { has_password: status.password_set, unlocked: status.password_set && isOpen(portfolioId) }
}

/** Sets the vault password (an owner only) and unlocks the vault. */
export const createVaultPassword = async (portfolioId: string, password: string): Promise<VaultStatus> => {
  const { key, setup } = await createVault(password)
  await api(`${vaultPath(portfolioId)}/password`, { method: 'POST', body: setup })
  const status = await fetchStatus(portfolioId)
  keep(portfolioId, key, status.key_version, status.auto_lock_minutes)
  return UNLOCKED
}

/** Rejects with the API's message for a wrong password, or after too many wrong tries. */
export const unlockVault = async (portfolioId: string, password: string): Promise<VaultStatus> => {
  const status = await fetchStatus(portfolioId)
  if (!status.salt || !status.kdf) throw new Error('This vault has no password yet')
  if (status.locked_until && new Date(status.locked_until) > new Date()) {
    const at = new Date(status.locked_until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    throw new Error(`Too many wrong tries. Try again at ${at}.`)
  }
  const vault = { salt: status.salt, kdf: status.kdf }
  const { wrapped_key, key_version } = await api<{ wrapped_key: string; key_version: number }>(`${vaultPath(portfolioId)}/unlock`, {
    method: 'POST',
    body: { verifier: await verifierFor(password, vault) },
  })
  keep(portfolioId, await unwrapKey(wrapped_key, password, vault), key_version, status.auto_lock_minutes)
  return UNLOCKED
}

const documentsPath = (portfolioId: string) => `/portfolios/${portfolioId}/vault/documents`

/** The document fields the UI uses, from the API's. */
const toDocument = ({ id, portfolio_id, file_name, file_size, uploaded_at }: VaultDocument): VaultDocument => ({
  id,
  portfolio_id,
  file_name,
  file_size,
  uploaded_at,
})

export const listVaultDocuments = async (portfolioId: string): Promise<VaultDocument[]> =>
  ((await api<VaultDocument[] | null>(documentsPath(portfolioId))) ?? []).map(toDocument)

/** Uploads with progress 0–1; abort with `signal`. */
export const uploadVaultDocument = async (
  portfolioId: string,
  file: File,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<VaultDocument> => toDocument(await uploadWithProgress<VaultDocument>(documentsPath(portfolioId), file, onProgress, signal))

/** A short-lived signed link to the file. */
export const getVaultDocumentUrl = async (doc: VaultDocument) =>
  (await api<{ url: string }>(`${documentsPath(doc.portfolio_id)}/${doc.id}/download-url`)).url

export const deleteVaultDocument = async (portfolioId: string, docId: string) => {
  await api(`${documentsPath(portfolioId)}/${docId}`, { method: 'DELETE' })
  return null
}

// ─── Changing the password ────────────────────────────────────────────────────
// It proves it's you twice: a code emailed to the account (checked by the API when the change is sent) and the current
// password, which also opens the vault key so the browser can lock the same key with the new password. Existing files
// stay readable.

/** Emails the owner a code for changing this vault's password. */
export const requestVaultPasswordChange = async (portfolioId: string) => {
  await api('/users/me/confirmation-code', { method: 'POST', body: { purpose: 'change_vault_password', portfolio_id: portfolioId } })
  return null
}

/**
 * Rejects with an ApiError: INVALID_VAULT_PASSWORD (current password wrong), INVALID_CODE (code wrong or expired) or
 * VAULT_LOCKED (too many wrong passwords).
 */
export const changeVaultPassword = async (
  portfolioId: string,
  { code, currentPassword, password }: { code: string; currentPassword: string; password: string },
): Promise<VaultStatus> => {
  const status = await fetchStatus(portfolioId)
  if (!status.salt || !status.kdf) throw new Error('This vault has no password yet')
  const vault = { salt: status.salt, kdf: status.kdf }
  const oldVerifier = await verifierFor(currentPassword, vault)
  // The lockbox the current password opens; checking the password here counts toward the wrong-tries limit, as unlocking does.
  const { wrapped_key } = await api<{ wrapped_key: string }>(`${vaultPath(portfolioId)}/unlock`, {
    method: 'POST',
    body: { verifier: oldVerifier },
  })
  const key = await unwrapKey(wrapped_key, currentPassword, vault)
  await api(`${vaultPath(portfolioId)}/password/change`, {
    method: 'POST',
    body: { code, old_verifier: oldVerifier, ...(await rewrapKey(key, password)) },
  })
  return getVaultStatus(portfolioId) // same key, so an open vault stays open
}
