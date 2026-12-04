import { Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { getErrorMessage } from '@/lib/api-client'
import type { MyInvite } from '../api'
import { ROLE_LABEL } from '../mock-data'
import { useMyInviteMutations, useMyInvites } from '../queries'

/** "Ada Obi invited you to Family as a Viewer" */
const sentence = (invite: MyInvite) => (
  <>
    <span className="font-medium text-foreground">{invite.invitedBy || 'Someone'}</span> invited you to{' '}
    <span className="font-medium text-foreground">{invite.portfolioName}</span> as a {ROLE_LABEL[invite.role]}
  </>
)

/** Accept and Decline for one invite, with toasts; accepting offers to open the portfolio (`onOpen`). */
function useInviteActions(onOpen: (portfolioId: string) => void) {
  const { accept, decline } = useMyInviteMutations()
  return {
    pending: accept.isPending || decline.isPending,
    accept: (invite: MyInvite) =>
      accept.mutate(invite.portfolioId, {
        onSuccess: () =>
          toast.success(`You joined ${invite.portfolioName}`, {
            action: { label: 'Open', onClick: () => onOpen(invite.portfolioId) },
          }),
        onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t accept this invite. Try again.')),
      }),
    decline: (invite: MyInvite) =>
      decline.mutate(invite.portfolioId, {
        onSuccess: () => toast.success('Invite declined'),
        onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t decline this invite. Try again.')),
      }),
  }
}

/**
 * A slim bar above the page while invites to other portfolios wait for you: the first one with Decline / Accept, and
 * "N more" to Settings → Partners. Nothing while there are none.
 */
export function InvitesBanner({ onOpen }: { onOpen: (portfolioId: string) => void }) {
  const { data: invites = [] } = useMyInvites()
  const actions = useInviteActions(onOpen)
  const [first] = invites
  if (!first) return null

  return (
    <div
      role="status"
      className="mx-4 mb-3 flex animate-rise flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-info-subtle px-4 py-2.5 md:mx-10"
    >
      <p className="min-w-0 flex-1 text-muted-foreground">
        {sentence(first)}
        {invites.length > 1 && (
          <>
            {' · '}
            <Link to="/settings/partners" className="font-medium text-info underline-offset-3 hover:underline">
              {invites.length - 1} more
            </Link>
          </>
        )}
      </p>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="secondary" size="xs" disabled={actions.pending} onClick={() => actions.decline(first)} className="shadow-small">
          Decline
        </Button>
        <Button size="xs" disabled={actions.pending} onClick={() => actions.accept(first)}>
          Accept
        </Button>
      </div>
    </div>
  )
}

/** Settings → Partners: every invite waiting for you, each with Decline / Accept. Nothing while there are none. */
export function MyInvitesList({ onOpen }: { onOpen: (portfolioId: string) => void }) {
  const { data: invites = [] } = useMyInvites()
  const actions = useInviteActions(onOpen)
  if (!invites.length) return null

  return (
    <section className="mb-8 flex flex-col gap-2">
      <h2 className="font-sans text-sm leading-5.5 font-medium tracking-normal text-foreground">Invites for you</h2>
      <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
        {invites.map((invite) => (
          <li key={invite.portfolioId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <p className="min-w-0 flex-1 text-muted-foreground">{sentence(invite)}</p>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="secondary"
                size="xs"
                disabled={actions.pending}
                onClick={() => actions.decline(invite)}
                className="shadow-small"
              >
                Decline
              </Button>
              <Button size="xs" disabled={actions.pending} onClick={() => actions.accept(invite)}>
                Accept
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
