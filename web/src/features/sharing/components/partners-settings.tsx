import { useState } from 'react'
import { toast } from 'sonner'
import { getErrorMessage } from '@/lib/api-client'
import { useAccessRequestMutations, useAccessRequests, useMemberMutations, useMembers } from '../queries'
import type { Member, ShareOwner } from '../types'
import { InvitePartnerDialog } from './invite-partner-dialog'
import { MyInvitesList } from './my-invites'
import { ManageAccessDialog } from './manage-access-dialog'
import { PartnersTable } from './partners-table'
import { RequestRow } from './request-row'
import { RevokeMemberDialog } from './revoke-member-dialog'

type Action = { kind: 'invite' } | { kind: 'edit' | 'revoke'; member: Member } | null

/**
 * Body of Settings → Partners (inside a wide <SettingsPage>): invites waiting for you, requests to join through the
 * invite link (Approve / Decline), then the people table and its dialogs — invite, edit/resend an invite, manage
 * someone's access, revoke access or an invite. `onOpen` opens a portfolio whose invite you just accepted.
 */
export function PartnersSettings({
  portfolioId,
  owner,
  onOpen,
}: {
  portfolioId: string
  owner: ShareOwner & { joinedAt?: string }
  onOpen: (portfolioId: string) => void
}) {
  const { data: members = [], isPending } = useMembers(portfolioId)
  const { invite, resend, update, revoke } = useMemberMutations(portfolioId)
  // Only owners can see requests; anyone else gets an error and no list.
  const { data: requests = [] } = useAccessRequests(portfolioId)
  const { approve, decline } = useAccessRequestMutations(portfolioId)
  const [action, setAction] = useState<Action>(null)
  // The member stays on screen while its dialog animates closed.
  const [shown, setShown] = useState<Member | null>(null)
  const close = () => setAction(null)
  const act = (kind: 'edit' | 'revoke') => (member: Member) => {
    setShown(member)
    setAction({ kind, member })
  }

  const ownerRow: Member = {
    id: 'owner',
    name: owner.name,
    email: owner.email,
    avatarUrl: owner.avatarUrl,
    role: 'owner',
    status: 'active',
    sections: [],
    joined_at: owner.joinedAt,
  }
  const editing = action?.kind === 'edit'
  const revoking = action?.kind === 'revoke'
  const invited = shown?.status === 'invited'

  return (
    <>
      <MyInvitesList onOpen={onOpen} />
      {requests.length > 0 && (
        <section className="mb-8 flex flex-col gap-2">
          <h2 className="font-sans text-sm leading-5.5 font-medium tracking-normal text-foreground">Requests to join</h2>
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border px-4">
            {requests.map((r) => (
              <RequestRow
                key={r.id}
                request={r}
                pending={approve.isPending || decline.isPending}
                onApprove={() =>
                  approve.mutate(r.id, {
                    onSuccess: () => toast.success(`${r.name ?? r.email} can now see this portfolio`),
                    onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t approve this request. Try again.')),
                  })
                }
                onDecline={() =>
                  decline.mutate(r.id, {
                    onSuccess: () => toast.success('Request declined'),
                    onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t decline. Try again.')),
                  })
                }
              />
            ))}
          </ul>
        </section>
      )}
      <PartnersTable
        owner={ownerRow}
        members={members}
        loading={isPending}
        onInvite={() => {
          invite.reset()
          setAction({ kind: 'invite' })
        }}
        onEdit={(m) => {
          resend.reset()
          act('edit')(m)
        }}
        onRevoke={act('revoke')}
      />

      <InvitePartnerDialog
        open={action?.kind === 'invite'}
        onOpenChange={(open) => !open && close()}
        pending={invite.isPending}
        error={invite.error?.message}
        onSubmit={(input) => invite.mutate(input, { onSuccess: close })}
      />

      {/* Open invites are edited and resent; people who joined get Manage Access */}
      <InvitePartnerDialog
        mode="edit"
        open={editing && invited}
        onOpenChange={(open) => !open && close()}
        initial={shown ?? undefined}
        pending={resend.isPending}
        error={resend.error?.message}
        onSubmit={(input) => shown && resend.mutate({ id: shown.id, ...input }, { onSuccess: close })}
      />
      <ManageAccessDialog
        member={shown}
        open={editing && !invited}
        onOpenChange={(open) => !open && close()}
        pending={update.isPending}
        onSave={(patch) =>
          shown &&
          update.mutate(
            { id: shown.id, ...patch },
            { onSuccess: close, onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t update their access. Try again.')) },
          )
        }
      />

      <RevokeMemberDialog
        member={shown}
        open={revoking}
        onOpenChange={(open) => !open && close()}
        pending={revoke.isPending}
        onConfirm={() =>
          shown &&
          revoke.mutate(shown.id, {
            onSuccess: close,
            onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t remove their access. Try again.')),
          })
        }
      />
    </>
  )
}
