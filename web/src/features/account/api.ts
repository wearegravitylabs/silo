import { api } from '@/lib/api-client'
import type { AppearanceSettings, NotificationChannels, OnboardInput, UpdateProfileInput, User, ViewerInviteAccess } from './types'

// Photos removed before the API took null were saved as "": read back here as none.
const toUser = (u: User): User => ({ ...u, avatar_url: u.avatar_url || null })

export const getMe = async () => toUser(await api<User>('/users/me'))

export const onboard = async (data: OnboardInput) => toUser(await api<User>('/users/me/onboard', { method: 'PATCH', body: data }))

export const updateProfile = async (data: UpdateProfileInput) => toUser(await api<User>('/users/me', { method: 'PATCH', body: data }))

const delay = (ms = 800) => new Promise((r) => setTimeout(r, ms))

// Mocks below return only the fields they change; useUserMutation merges them into the cached user.

// TODO: mocked. Real call: the billing/checkout endpoint once it exists.
/** Upgrade to Premium: ends the free trial (the sidebar's trial card becomes "What's New"). */
export const upgradePlan = async (): Promise<Partial<User>> => {
  await delay(1200)
  return { trial_days_left: null }
}

/** Uploads the photo to public storage, then points the profile at its URL. */
export const uploadAvatar = async (file: File) => {
  const form = new FormData()
  form.append('file', file)
  const { url } = await api<{ url: string }>('/upload', { method: 'POST', body: form })
  return updateProfile({ avatar_url: url })
}

export const removeAvatar = () => updateProfile({ avatar_url: null })

/** Whether another account already uses this email (an email can't move onto an existing account). Yours counts as free. */
export const checkEmail = async (email: string): Promise<{ exists: boolean }> => {
  const { available } = await api<{ available: boolean }>('/users/email-available', { params: { email } })
  return { exists: !available }
}

/** Emails a link to the new address; the change applies once it's opened (see confirmEmailChange). */
export const requestEmailChange = async (email: string): Promise<void> => {
  await api('/users/me/email', { method: 'POST', body: { email } })
}

/** The emailed link's token: switches the account to the new address. Works signed out too. */
export const confirmEmailChange = async (token: string) =>
  toUser(await api<User>('/auth/confirm-email-change', { method: 'POST', body: { token } }))

/** Emails a one-time code that confirms account deletion. */
export const requestDeletionCode = () => api('/users/me/confirmation-code', { method: 'POST', body: { purpose: 'delete_account' } })

/** Deletes the account; `code` is the one emailed by requestDeletionCode. */
export const deleteAccount = (code: string) => api('/users/me', { method: 'DELETE', body: { code } })

/** The user's settings as the API keeps them; a key never saved takes the app's default. */
interface ApiSettings extends AppearanceSettings {
  notifications?: Partial<NotificationChannels>
  security?: { viewers_must_sign_up?: boolean }
  /** Minutes before an unlocked vault locks again; 0 = never */
  vault?: { auto_lock_minutes?: number }
}

const getSettings = async () => (await api<{ settings?: ApiSettings | null }>('/users/me')).settings ?? {}

/** Saves the keys given (the API merges them into the rest) and answers all the settings. */
const saveSettings = async (patch: ApiSettings) =>
  (await api<{ settings?: ApiSettings | null }>('/users/me', { method: 'PATCH', body: { settings: patch } })).settings ?? {}

const channelsOf = (s: ApiSettings): NotificationChannels => ({
  email: s.notifications?.email ?? true,
  in_app: s.notifications?.in_app ?? true,
})
const inviteAccessOf = (s: ApiSettings): ViewerInviteAccess => (s.security?.viewers_must_sign_up === false ? 'no_sign_up' : 'sign_up')

/** Saves Settings → Preferences to the user's settings, so their other devices pick them up. */
export const saveAppearanceSettings = async (settings: AppearanceSettings) => {
  await saveSettings(settings)
}

export const getNotificationChannels = async () => channelsOf(await getSettings())

export const updateNotificationChannels = async (patch: Partial<NotificationChannels>) =>
  channelsOf(await saveSettings({ notifications: patch }))

export const getViewerInviteAccess = async () => inviteAccessOf(await getSettings())

export const updateViewerInviteAccess = async (access: ViewerInviteAccess) =>
  inviteAccessOf(await saveSettings({ security: { viewers_must_sign_up: access === 'sign_up' } }))

export const getVaultAutoLock = async () => (await getSettings()).vault?.auto_lock_minutes ?? 0

/** The vault applies it from its next unlock (it reads the setting from the vault's status then). */
export const updateVaultAutoLock = async (minutes: number) =>
  (await saveSettings({ vault: { auto_lock_minutes: minutes } })).vault?.auto_lock_minutes ?? minutes
