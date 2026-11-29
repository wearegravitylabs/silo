export interface User {
  id: string
  email: string
  first_name: string
  last_name: string
  phone_number: string | null
  phone_country_code: string | null
  avatar_url: string | null
  is_email_verified: boolean
  is_onboarded: boolean
  portfolio_count: number
  /** YYYY-MM-DD; projections use it for income that runs "until age N" */
  date_of_birth?: string | null
  /** Days left on the free trial; null/absent when not on a trial (paid, or trial not started). Not sent by the API yet. */
  trial_days_left?: number | null
  /** The look the user picked on any device (see AppearanceSync); a key never saved is absent */
  settings?: AppearanceSettings | null
  created_at: string
  updated_at: string
}

/** Settings → Preferences as the API keeps them. `accent_color` is a preset accent's name or a custom "#RRGGBB". */
export interface AppearanceSettings {
  theme?: 'system' | 'light' | 'dark'
  accent_color?: string
  /** BCP 47 tag, e.g. "en-US" */
  language?: string
}

export interface OnboardInput {
  first_name: string
  last_name: string
  phone_number: string
  phone_country_code: string
}

/** Only the fields given are changed. */
export type UpdateProfileInput = Partial<OnboardInput> & { avatar_url?: string | null; date_of_birth?: string | null }

export function getUserInitials(user: Pick<User, 'first_name' | 'last_name'> | null | undefined) {
  if (!user) return '?'
  return `${user.first_name?.[0] ?? ''}${user.last_name?.[0] ?? ''}`.toUpperCase() || '?'
}

/** Where the user is notified. */
export interface NotificationChannels {
  email: boolean
  in_app: boolean
}

/** How invited viewers get into a portfolio: make an account first, or open it straight from the invite. */
export type ViewerInviteAccess = 'sign_up' | 'no_sign_up'
