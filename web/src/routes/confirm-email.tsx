import { useEffect, useRef } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { CircleCheckIcon, LinkIcon, Loader2Icon, MailWarningIcon } from 'lucide-react'
import { Logo } from '@/components/logo'
import { StateMessage } from '@/components/route-error'
import { Button } from '@/components/ui/button'
import { useConfirmEmailChange } from '@/features/account'
import { ApiError, getErrorMessage } from '@/lib/api-client'
import { hasSession } from '@/lib/session'

/**
 * The change-email link (the API emails APP_BASE_URL/confirm-email?token=… to the new address): confirms it once and
 * says how it went. Public, since the link may be opened signed out or on another device.
 */
export const Route = createFileRoute('/confirm-email')({
  validateSearch: (search: Record<string, unknown>): { token?: string } =>
    typeof search.token === 'string' && search.token ? { token: search.token } : {},
  component: ConfirmEmailPage,
})

function ConfirmEmailPage() {
  const { token } = Route.useSearch()
  const confirm = useConfirmEmailChange()
  // Once only: the link is single-use, so a second call (StrictMode runs effects twice) would report it as used.
  const sent = useRef(false)
  useEffect(() => {
    if (!token || sent.current) return
    sent.current = true
    confirm.mutate(token)
  }, [token, confirm])

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-18 shrink-0 items-center px-4 md:px-10">
        <Logo />
      </header>
      <main className="flex flex-1 flex-col px-4 pb-16 md:px-10">
        <Result token={token} confirm={confirm} />
      </main>
    </div>
  )
}

function Result({ token, confirm }: { token?: string; confirm: ReturnType<typeof useConfirmEmailChange> }) {
  const signedIn = hasSession()
  const code = confirm.error instanceof ApiError ? confirm.error.code : undefined

  if (!token || code === 'INVALID_LINK')
    return (
      <StateMessage
        icon={<LinkIcon className="size-5 text-muted-foreground" />}
        title="This link no longer works"
        body="It may have expired or already been used. Ask for a new one from Settings → Profile → Change Email."
        action={<HomeButton signedIn={signedIn} />}
      />
    )

  if (code === 'USER_EMAIL_EXISTS')
    return (
      <StateMessage
        icon={<MailWarningIcon className="size-5 text-muted-foreground" />}
        title="That email is already in use"
        body="Another account started using this address after the link was sent, so your email hasn’t changed."
        action={<HomeButton signedIn={signedIn} />}
      />
    )

  if (confirm.isError)
    return (
      <StateMessage
        icon={<MailWarningIcon className="size-5 text-muted-foreground" />}
        title="Couldn’t confirm your new email"
        body={getErrorMessage(confirm.error, 'Something went wrong. Try again in a moment.')}
        action={
          <Button size="sm" loading={confirm.isPending} onClick={() => confirm.mutate(token)}>
            Try again
          </Button>
        }
      />
    )

  if (confirm.isSuccess)
    return (
      <StateMessage
        icon={<CircleCheckIcon className="size-5 text-success" />}
        title="Your email has been changed"
        body={`You’ll sign in with ${confirm.data.email} from now on.`}
        action={<HomeButton signedIn={signedIn} />}
      />
    )

  return (
    <StateMessage
      icon={<Loader2Icon className="size-5 animate-spin text-muted-foreground" />}
      title="Confirming your new email…"
      body="This only takes a moment."
    />
  )
}

/** Into the app when signed in; otherwise to sign in (with the new address). */
function HomeButton({ signedIn }: { signedIn: boolean }) {
  return (
    <Button size="sm" asChild>
      <Link to={signedIn ? '/' : '/login'}>{signedIn ? 'Go to Silo' : 'Sign in'}</Link>
    </Button>
  )
}
