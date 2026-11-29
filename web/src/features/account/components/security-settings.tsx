import { toast } from 'sonner'
import { SettingHeading } from '@/components/setting-row'
import { Button } from '@/components/ui/button'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { useUpdateVaultAutoLock, useUpdateViewerInviteAccess, useVaultAutoLock, useViewerInviteAccess } from '../queries'
import type { ViewerInviteAccess } from '../types'

const INVITE_ACCESS: { value: ViewerInviteAccess; label: string }[] = [
  { value: 'sign_up', label: 'Sign up before granting portfolio access' },
  { value: 'no_sign_up', label: 'No sign-up required' },
]

/** Settings → Security: two-factor sign-in, not available yet. */
export function TwoFactorSetting() {
  return (
    <section className="flex flex-col items-start gap-3">
      <SettingHeading
        title="Two-Factor Authentication"
        badge="Soon"
        description="Increase your account's security by using multiple authentication methods to verify your identity."
      />
      <Button size="xs" disabled>
        Enable 2FA
      </Button>
    </section>
  )
}

/** Settings → Security: whether invited viewers must make an account. Saved as it's picked. */
export function ViewerInviteAccessSetting() {
  const { data: access } = useViewerInviteAccess()
  const update = useUpdateViewerInviteAccess()

  return (
    <section className="flex flex-col gap-3">
      <SettingHeading title="Viewers Invite Access" description="Choose how you would like viewers to gain access to your portfolio" />
      {access ? (
        <RadioGroup
          value={access}
          onValueChange={(next) =>
            update.mutate(next as ViewerInviteAccess, { onError: () => toast.error('Couldn’t update viewer access. Try again.') })
          }
          aria-label="Viewers invite access"
          className="gap-3"
        >
          {INVITE_ACCESS.map(({ value, label }) => (
            <label key={value} className="flex w-fit cursor-pointer items-center gap-2.5 leading-5.5">
              <RadioGroupItem value={value} className="size-4.5" />
              {label}
            </label>
          ))}
        </RadioGroup>
      ) : (
        <Skeleton className="h-14 w-72 rounded-lg" />
      )}
    </section>
  )
}

const AUTO_LOCK: { minutes: number; label: string }[] = [
  { minutes: 0, label: 'Never' },
  { minutes: 5, label: 'After 5 minutes' },
  { minutes: 15, label: 'After 15 minutes' },
  { minutes: 30, label: 'After 30 minutes' },
  { minutes: 60, label: 'After 1 hour' },
]

/** Settings → Security: how long an unlocked vault stays open. Saved as it's picked; applies from the next unlock. */
export function VaultAutoLockSetting() {
  const { data: minutes } = useVaultAutoLock()
  const update = useUpdateVaultAutoLock()
  // A time saved elsewhere that isn't offered here still shows.
  const options =
    minutes == null || AUTO_LOCK.some((o) => o.minutes === minutes)
      ? AUTO_LOCK
      : [...AUTO_LOCK, { minutes, label: `After ${minutes} minutes` }]

  return (
    <section className="flex flex-col gap-3">
      <SettingHeading
        title="Vault Auto-Lock"
        description="Lock the vault again after this long. You’ll need the vault password to open it."
      />
      {minutes != null ? (
        <Select
          value={String(minutes)}
          onValueChange={(next) =>
            update.mutate(Number(next), {
              onSuccess: () => toast.success('Vault auto-lock updated'),
              onError: () => toast.error('Couldn’t update the vault auto-lock. Try again.'),
            })
          }
        >
          <SelectTrigger aria-label="Vault auto-lock" className="max-w-72">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((o) => (
              <SelectItem key={o.minutes} value={String(o.minutes)}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <Skeleton className="h-10 w-72 rounded-xl" />
      )}
    </section>
  )
}
