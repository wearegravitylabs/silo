import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import type { AccessRequest } from '../api'
import { ROLE_LABEL } from '../mock-data'

/**
 * Someone who asked to join through the invite link: avatar, name or email, "Asked to join as <role>", and Decline /
 * Approve. `pending` greys both buttons while one of them is saving.
 */
export function RequestRow({
  request,
  pending,
  onApprove,
  onDecline,
}: {
  request: AccessRequest
  pending?: boolean
  onApprove: () => void
  onDecline: () => void
}) {
  return (
    <li className="flex animate-rise items-center gap-3 py-2">
      <Avatar name={request.name ?? request.email} src={request.avatarUrl} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium text-foreground">{request.name ?? request.email}</span>
        <span className="truncate text-xs leading-5 text-muted-foreground">Asked to join as {ROLE_LABEL[request.role]}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button variant="secondary" size="xs" disabled={pending} onClick={onDecline} className="shadow-small">
          Decline
        </Button>
        <Button size="xs" disabled={pending} onClick={onApprove}>
          Approve
        </Button>
      </div>
    </li>
  )
}
