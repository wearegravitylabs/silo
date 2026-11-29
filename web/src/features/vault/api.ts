import { api, uploadWithProgress } from '@/lib/api-client'
import { isDemoPortfolio } from '@/lib/demo'
import { mockDelay, mockUploadProgress } from '@/lib/mock'
import { queryClient } from '@/lib/query-client'
import { createVault, unwrapKey, verifierFor, type Kdf } from './crypto'
import { MOCK_VAULT_DOCUMENTS } from './mock-data'
import type { VaultDocument, VaultStatus } from './types'

// A real portfolio's vault is the API's: its documents, shared by everyone in the portfolio, and its password, which
// only ever reaches the API as a verifier (see crypto.ts). Unlocking opens the vault key here, in memory only, so the
// vault locks again on reload (or after the user's auto-lock time).
// TODO: files are still uploaded as they are (the API accepts plain files); they're encrypted with the key next.
// Mock: the demo portfolio has a password set (any password unlocks it) and the design's four documents.
const DELAY = 600
const later = mockDelay(DELAY)

const documents = new Map<string, VaultDocument[]>()
const files = new Map<string, Blob>()
/** Portfolio → password; `null` = set, but unknown to the mock (demo). */
const passwords = new Map<string, string | null>([['demo', null]])
const unlocked = new Set<string>()

const docsOf = (portfolioId: string) => {
  if (!documents.has(portfolioId))
    documents.set(portfolioId, portfolioId === 'demo' ? MOCK_VAULT_DOCUMENTS.map((d) => ({ ...d, portfolio_id: portfolioId })) : [])
  return documents.get(portfolioId)!
}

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

/** Each unlocked vault's key, for this page load only. */
const keys = new Map<string, { key: CryptoKey; keyVersion: number; lock?: ReturnType<typeof setTimeout> }>()

/** Holds the vault key until reload, or for the user's auto-lock time when they've set one. */
function keep(portfolioId: string, key: CryptoKey, keyVersion: number, autoLockMinutes: number) {
  clearTimeout(keys.get(portfolioId)?.lock)
  const lock =
    autoLockMinutes > 0
      ? setTimeout(() => {
          keys.delete(portfolioId)
          // vaultKeys.status (queries.ts): the page shows the lock screen again.
          void queryClient.invalidateQueries({ queryKey: ['vault', portfolioId, 'status'] })
        }, autoLockMinutes * 60_000)
      : undefined
  keys.set(portfolioId, { key, keyVersion, lock })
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
export const vaultKey = (portfolioId: string) => keys.get(portfolioId) ?? null

const fetchStatus = (portfolioId: string) => api<ApiVaultStatus>(`${vaultPath(portfolioId)}/status`)
const UNLOCKED: VaultStatus = { has_password: true, unlocked: true }

export const getVaultStatus = async (portfolioId: string): Promise<VaultStatus> => {
  if (!isDemoPortfolio(portfolioId)) {
    const status = await fetchStatus(portfolioId)
    return { has_password: status.password_set, unlocked: status.password_set && keys.has(portfolioId) }
  }
  return later({ has_password: passwords.has(portfolioId), unlocked: unlocked.has(portfolioId) })
}

/** Sets the vault password (an owner only) and unlocks the vault. */
export const createVaultPassword = async (portfolioId: string, password: string): Promise<VaultStatus> => {
  if (!isDemoPortfolio(portfolioId)) {
    const { key, setup } = await createVault(password)
    await api(`${vaultPath(portfolioId)}/password`, { method: 'POST', body: setup })
    const status = await fetchStatus(portfolioId)
    keep(portfolioId, key, status.key_version, status.auto_lock_minutes)
    return UNLOCKED
  }
  passwords.set(portfolioId, password)
  unlocked.add(portfolioId)
  return later(UNLOCKED)
}

/** Rejects with the API's message for a wrong password, or after too many wrong tries. */
export const unlockVault = async (portfolioId: string, password: string): Promise<VaultStatus> => {
  if (!isDemoPortfolio(portfolioId)) {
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
  const stored = passwords.get(portfolioId)
  if (stored != null && stored !== password)
    return new Promise((_, reject) => setTimeout(() => reject(new Error('Incorrect password')), DELAY))
  unlocked.add(portfolioId)
  return later(UNLOCKED)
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

export const listVaultDocuments = async (portfolioId: string): Promise<VaultDocument[]> => {
  if (!isDemoPortfolio(portfolioId)) return ((await api<VaultDocument[] | null>(documentsPath(portfolioId))) ?? []).map(toDocument)
  return later([...docsOf(portfolioId)])
}

/** Uploads with progress 0–1; abort with `signal`. */
export const uploadVaultDocument = async (
  portfolioId: string,
  file: File,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
): Promise<VaultDocument> => {
  if (!isDemoPortfolio(portfolioId))
    return toDocument(await uploadWithProgress<VaultDocument>(documentsPath(portfolioId), file, onProgress, signal))
  await mockUploadProgress(onProgress, signal)
  const doc: VaultDocument = {
    id: crypto.randomUUID(),
    portfolio_id: portfolioId,
    file_name: file.name,
    file_size: file.size,
    uploaded_at: new Date().toISOString(),
  }
  docsOf(portfolioId).push(doc)
  files.set(doc.id, file)
  return doc
}

/** A short-lived URL for the file: a signed link from the API, or a blob URL in the mock (revoke it after use). */
export const getVaultDocumentUrl = async (doc: VaultDocument) => {
  if (!isDemoPortfolio(doc.portfolio_id))
    return (await api<{ url: string }>(`${documentsPath(doc.portfolio_id)}/${doc.id}/download-url`)).url
  return URL.createObjectURL(files.get(doc.id) ?? new Blob([`${doc.file_name} (sample document)`], { type: 'text/plain' }))
}

export const deleteVaultDocument = async (portfolioId: string, docId: string) => {
  if (!isDemoPortfolio(portfolioId)) {
    await api(`${documentsPath(portfolioId)}/${docId}`, { method: 'DELETE' })
    return null
  }
  const docs = docsOf(portfolioId)
  const i = docs.findIndex((d) => d.id === docId)
  if (i !== -1) docs.splice(i, 1)
  files.delete(docId)
  return later(null)
}

// Changing the password proves it's you first: a link + code go to the account email, the code is checked, then
// the new password is set. TODO: no endpoints yet. Mock: any 6-digit code works except "000000".
const MOCK_INVALID_CODE = '000000'
const fail = (message: string) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), DELAY))

export const requestVaultPasswordChange = (_portfolioId: string) => later(null)

export const verifyVaultPasswordCode = (_portfolioId: string, code: string) =>
  code === MOCK_INVALID_CODE ? fail('Invalid code, please try again!') : later(null)

export const changeVaultPassword = (portfolioId: string, code: string, password: string): Promise<VaultStatus> => {
  if (code === MOCK_INVALID_CODE) return fail('Invalid code, please try again!')
  passwords.set(portfolioId, password)
  unlocked.delete(portfolioId) // re-enter the new password next time
  return later({ has_password: true, unlocked: false })
}
