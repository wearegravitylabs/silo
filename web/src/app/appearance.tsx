import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { meQuery, saveAppearanceSettings, type AppearanceSettings } from '@/features/account'
import { ACCENT_IDS, useAppearanceStore, type AccentId } from '@/stores/appearance-store'

const DARK_QUERY = '(prefers-color-scheme: dark)'

const subscribeToScheme = (onChange: () => void) => {
  const query = window.matchMedia(DARK_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}
const systemIsDark = () => window.matchMedia(DARK_QUERY).matches

/**
 * Applies the appearance preferences to <html> — data-theme (System follows the OS live), data-accent, a custom
 * accent's --brand, and lang. Everything else is CSS (styles/colors.css). Renders nothing.
 */
export function AppearanceSync() {
  const { theme, accent, customAccent, language } = useAppearanceStore()
  const osDark = useSyncExternalStore(subscribeToScheme, systemIsDark)
  const resolved = theme === 'system' ? (osDark ? 'dark' : 'light') : theme
  useAccountAppearance()

  useEffect(() => {
    const html = document.documentElement
    html.dataset.theme = resolved
    if (accent === 'blue') delete html.dataset.accent
    else html.dataset.accent = accent
    if (accent === 'custom') html.style.setProperty('--brand', customAccent)
    else html.style.removeProperty('--brand')
    html.lang = language
  }, [resolved, accent, customAccent, language])

  return null
}

type Appearance = Pick<ReturnType<typeof useAppearanceStore.getState>, 'theme' | 'accent' | 'customAccent' | 'language'>

/** The accent as the API keeps it: a preset's name, or a custom "#RRGGBB". */
const toAccentColor = ({ accent, customAccent }: Appearance) => (accent === 'custom' ? customAccent : accent)
const isPreset = (value: string): value is Exclude<AccentId, 'custom'> => (ACCENT_IDS as readonly string[]).includes(value)

/**
 * Keeps the preferences in the signed-in user's settings too, so they follow them to other devices. This device's
 * copy (localStorage) still paints first; once the user loads, what they saved elsewhere is applied, and keys they've
 * never saved take this device's. From then on each change is saved.
 */
function useAccountAppearance() {
  // Read only: the signed-in pages load the user (see routes/-guards).
  const { data: me } = useQuery({ ...meQuery, enabled: false })
  const userId = me?.id
  const saved = me?.settings
  const synced = useRef<string | null>(null)

  useEffect(() => {
    if (!userId || synced.current === userId) return
    synced.current = userId
    const store = useAppearanceStore.getState()
    const fromAccount: Partial<Appearance> = {}
    if (saved?.theme) fromAccount.theme = saved.theme
    if (saved?.language) fromAccount.language = saved.language
    if (saved?.accent_color)
      Object.assign(
        fromAccount,
        isPreset(saved.accent_color) ? { accent: saved.accent_color } : { accent: 'custom', customAccent: saved.accent_color },
      )
    useAppearanceStore.setState(fromAccount)

    const missing: AppearanceSettings = {}
    if (!saved?.theme) missing.theme = store.theme
    if (!saved?.language) missing.language = store.language
    if (!saved?.accent_color) missing.accent_color = toAccentColor(store)
    if (Object.keys(missing).length) saveAppearanceSettings(missing).catch(() => {})
  }, [userId, saved])

  useEffect(() => {
    if (!userId) return
    return useAppearanceStore.subscribe((now, before) => {
      if (synced.current !== userId) return
      const changed: AppearanceSettings = {}
      if (now.theme !== before.theme) changed.theme = now.theme
      if (now.language !== before.language) changed.language = now.language
      if (toAccentColor(now) !== toAccentColor(before)) changed.accent_color = toAccentColor(now)
      // This device already has the change; saving it to the account can fail quietly and catch up next time.
      if (Object.keys(changed).length) saveAppearanceSettings(changed).catch(() => {})
    })
  }, [userId])
}
