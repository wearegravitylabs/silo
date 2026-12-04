import { FieldError } from '@/components/field-error'
import { FormHeading } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { AvatarFace, avatarIdFromImageUrl, useInvite, useRequestToJoin } from '@/features/portfolios'
import { getErrorMessage } from '@/lib/api-client'

/** Invited user's first step: see the portfolio behind the link and ask to join it. */
export function JoinPortfolioStep({ token, onRequested }: { token: string; onRequested: () => void }) {
  const invite = useInvite(token)
  const { mutate, isPending, error } = useRequestToJoin()

  return (
    <div className="flex flex-col gap-6">
      <FormHeading
        title="Join this Portfolio"
        subtitle="You've been invited to join this portfolio, click continue to join the portfolio"
      />

      <section className="flex items-center gap-3 rounded-xl border border-border p-3">
        <AvatarFace id={avatarIdFromImageUrl(invite.portfolio.image_url)} className="size-10" />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="truncate font-medium text-foreground">{invite.portfolio.name}</p>
          <p className="flex items-center gap-1.5 text-xs leading-5">
            <MemberAvatar name={invite.invitedBy} />
            {invite.invitedBy.split(' ')[0] || 'The owner'} invited you
          </p>
        </div>
      </section>

      {error && <FieldError message={getErrorMessage(error, 'Something went wrong')} />}

      <Button
        size="lg"
        loading={isPending}
        loadingText="Sending request…"
        onClick={() => mutate(token, { onSuccess: onRequested })}
        className="w-full"
      >
        Continue
      </Button>
    </div>
  )
}

/** Tiny face for whoever sent the link: their initials (the link gives a name only). */
function MemberAvatar({ name }: { name: string }) {
  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
  return (
    <span
      aria-hidden
      className="flex size-4 shrink-0 items-center justify-center rounded-full bg-primary-dark text-[0.4375rem] font-semibold text-white"
    >
      {initials.toUpperCase()}
    </span>
  )
}
