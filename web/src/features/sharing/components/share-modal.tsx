import { useState, type ReactNode } from 'react'
import { GlobeIcon, LinkIcon, UploadIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { SegmentedTabs, SegmentedTabsContent, SegmentedTabsList, SegmentedTabsTrigger } from '@/components/ui/segmented-tabs'
import { getErrorMessage } from '@/lib/api-client'
import type { AccessRequest } from '../api'
import { useAccessRequestMutations, useAccessRequests, useMemberMutations, useMembers } from '../queries'
import type { AccessRole, Member, SectionKey, ShareOwner, SharePreview } from '../types'
import { ExportTab } from './export-tab'
import { InviteForm } from './invite-form'
import { ManageAccess } from './manage-access'
import { MemberRow } from './member-row'
import { PublicLinkTab } from './public-link-tab'
import { RequestRow } from './request-row'
import { RevokeAccess } from './revoke-access'
import { ShareLinkFooter } from './share-link-footer'

export type ShareTab = 'invite' | 'public' | 'export'

/** What the modal shows: the tabs, or a sub-view for one person (reached from their role). */
export type ShareView = { kind: 'share' } | { kind: 'manage'; memberId: string } | { kind: 'revoke'; memberId: string }

/**
 * The portfolio's Share modal (owners): its people and requests to join from the API, invites by email, the invite
 * link in the footer (anyone with it can ask to join), and the public read-only link.
 */
export function PortfolioShareModal({
  portfolioId,
  inviteLink,
  ...props
}: {
  portfolioId: string
  /** The portfolio's invite link; loading while unset */
  inviteLink?: string
  open: boolean
  onOpenChange: (open: boolean) => void
  owner: ShareOwner
}) {
  const { data: members = [] } = useMembers(portfolioId)
  const { data: requests = [] } = useAccessRequests(portfolioId, props.open)
  const { invite, update, revoke } = useMemberMutations(portfolioId)
  const { approve, decline } = useAccessRequestMutations(portfolioId)
  const fail = (fallback: string) => (err: Error) => toast.error(getErrorMessage(err, fallback))

  return (
    <ShareModal
      {...props}
      shareLink={inviteLink ?? 'Getting the invite link…'}
      members={members}
      requests={requests}
      requestPending={approve.isPending || decline.isPending}
      onInvite={async (emails, role, sections) => {
        // One invite per email; each that fails says why.
        for (const email of emails) {
          await invite
            .mutateAsync({ email, role, sections })
            .then(() => toast.success(`Invite sent to ${email}`))
            .catch(fail(`Couldn’t invite ${email}. Try again.`))
        }
      }}
      onSaveAccess={(id, patch, done) =>
        update.mutate({ id, ...patch }, { onSuccess: done, onError: fail('Couldn’t update their access. Try again.') })
      }
      onRevoke={(id, done) => revoke.mutate(id, { onSuccess: done, onError: fail('Couldn’t remove their access. Try again.') })}
      onApprove={(r) =>
        approve.mutate(r.id, {
          onSuccess: () => toast.success(`${r.name ?? r.email} can now see this portfolio`),
          onError: fail('Couldn’t approve this request. Try again.'),
        })
      }
      onDecline={(r) =>
        decline.mutate(r.id, { onSuccess: () => toast.success('Request declined'), onError: fail('Couldn’t decline. Try again.') })
      }
      publicLink={<PublicLinkTab portfolioId={portfolioId} />}
    />
  )
}

/**
 * Share the portfolio: invite people (role + sections), see who has access and who asked to join, share a public
 * link, or export a copy. Without `members` (the dev gallery) it keeps people in its own state.
 */
export function ShareModal({
  open,
  onOpenChange,
  owner,
  shareLink = 'https://app.silo.com/join/…',
  defaultTab = 'invite',
  defaultView = { kind: 'share' },
  defaultMembers = [],
  members: controlled,
  requests = [],
  requestPending,
  onInvite,
  onSaveAccess,
  onRevoke,
  onApprove,
  onDecline,
  publicLink,
  preview,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owner: ShareOwner
  shareLink?: string
  defaultTab?: ShareTab
  /** Open straight on a sub-view (dev previews). */
  defaultView?: ShareView
  /** People besides the owner, kept by the modal (dev previews) */
  defaultMembers?: Member[]
  /** People besides the owner, from the API; with it, changes go through the handlers */
  members?: Member[]
  requests?: AccessRequest[]
  requestPending?: boolean
  onInvite?: (emails: string[], role: AccessRole, sections: SectionKey[]) => void
  onSaveAccess?: (id: string, patch: { role: AccessRole; sections: SectionKey[] }, done: () => void) => void
  onRevoke?: (id: string, done: () => void) => void
  onApprove?: (request: AccessRequest) => void
  onDecline?: (request: AccessRequest) => void
  /** The Public link tab's content; no tab without it */
  publicLink?: ReactNode
  /** Dev gallery: start with text typed, a menu open, or the link copied. */
  preview?: SharePreview
}) {
  // Kept outside the dialog content so invites survive closing and reopening the modal.
  const [local, setLocal] = useState<Member[]>(defaultMembers)
  const members = controlled ?? local
  const [tab, setTab] = useState<ShareTab>(defaultTab)
  const [view, setView] = useState<ShareView>(defaultView)
  const ownerMember: Member = { id: 'owner', ...owner, role: 'owner', status: 'active', sections: [] }
  const selected = view.kind === 'share' ? undefined : members.find((m) => m.id === view.memberId)
  const toShare = () => setView({ kind: 'share' })

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) toShare() // reopen on the tabs, not a sub-view
        onOpenChange(next)
      }}
    >
      <DialogContent size="sm" position="high" aria-describedby={undefined}>
        {view.kind === 'manage' && selected ? (
          <ManageAccess
            key={selected.id}
            member={selected}
            onBack={toShare}
            onSave={(patch) =>
              controlled
                ? onSaveAccess?.(selected.id, patch, toShare)
                : (setLocal((list) => list.map((m) => (m.id === selected.id ? { ...m, ...patch } : m))), toShare())
            }
            onRevoke={() => setView({ kind: 'revoke', memberId: selected.id })}
          />
        ) : view.kind === 'revoke' && selected ? (
          <RevokeAccess
            member={selected}
            onBack={() => setView({ kind: 'manage', memberId: selected.id })}
            onConfirm={() =>
              controlled ? onRevoke?.(selected.id, toShare) : (setLocal((list) => list.filter((m) => m.id !== selected.id)), toShare())
            }
          />
        ) : (
          <SegmentedTabs value={tab} onValueChange={(t) => setTab(t as ShareTab)} className="flex min-h-0 flex-col">
            <div className="flex shrink-0 flex-col gap-3 border-b border-border p-4">
              <DialogTitle>Share</DialogTitle>
              <SegmentedTabsList>
                <SegmentedTabsTrigger value="invite">
                  <LinkIcon aria-hidden />
                  Invite others
                </SegmentedTabsTrigger>
                {publicLink && (
                  <SegmentedTabsTrigger value="public">
                    <GlobeIcon aria-hidden />
                    Public link
                  </SegmentedTabsTrigger>
                )}
                <SegmentedTabsTrigger value="export">
                  <UploadIcon aria-hidden />
                  Export
                </SegmentedTabsTrigger>
              </SegmentedTabsList>
            </div>

            <SegmentedTabsContent value="invite" className="flex min-h-0 flex-col outline-none">
              <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pt-4 pb-2">
                <InviteForm
                  preview={preview}
                  onInvite={(emails, role, sections) => {
                    const fresh = emails.filter((email) => email !== owner.email && !members.some((m) => m.email === email))
                    if (controlled) return onInvite?.(fresh, role, sections)
                    setLocal((list) => [
                      ...list,
                      ...fresh.map((email): Member => ({ id: crypto.randomUUID(), email, role, status: 'invited', sections })),
                    ])
                  }}
                />
                {requests.length > 0 && (
                  <div className="flex flex-col">
                    <span className="text-xs leading-5 text-muted-foreground">Asked to join</span>
                    <ul className="flex flex-col">
                      {requests.map((r) => (
                        <RequestRow
                          key={r.id}
                          request={r}
                          pending={requestPending}
                          onApprove={() => onApprove?.(r)}
                          onDecline={() => onDecline?.(r)}
                        />
                      ))}
                    </ul>
                  </div>
                )}
                <div className="flex flex-col">
                  <span className="text-xs leading-5 text-muted-foreground">People</span>
                  <ul className="flex flex-col">
                    <MemberRow member={ownerMember} isYou />
                    {members.map((m) => (
                      <MemberRow key={m.id} member={m} onManage={() => setView({ kind: 'manage', memberId: m.id })} />
                    ))}
                  </ul>
                </div>
              </div>
              <ShareLinkFooter link={shareLink} defaultCopied={preview?.copied} />
            </SegmentedTabsContent>

            {publicLink && (
              <SegmentedTabsContent value="public" className="flex min-h-0 flex-col outline-none">
                {publicLink}
              </SegmentedTabsContent>
            )}

            <SegmentedTabsContent value="export" className="flex min-h-0 flex-col outline-none">
              <ExportTab />
            </SegmentedTabsContent>
          </SegmentedTabs>
        )}
      </DialogContent>
    </Dialog>
  )
}
