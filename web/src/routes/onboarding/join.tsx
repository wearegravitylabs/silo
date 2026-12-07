import { createFileRoute, redirect } from '@tanstack/react-router'
import { useMe } from '@/features/account'
import { JoinPortfolioStep, nextStep } from '@/features/onboarding'
import { inviteQuery } from '@/features/portfolios'
import { STEP_PATH } from './-steps'

export const Route = createFileRoute('/onboarding/join')({
  // Only the invited flow has this step.
  beforeLoad: ({ search }) => {
    if (!search.invite) throw redirect({ to: '/onboarding' })
  },
  loaderDeps: ({ search }) => ({ invite: search.invite! }),
  loader: ({ context: { queryClient }, deps }) => queryClient.query({ ...inviteQuery(deps.invite), staleTime: 'static' }),
  component: JoinPage,
})

function JoinPage() {
  const { invite } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: me } = useMe()
  const next = nextStep('invited', 'join')!
  // Someone already set up skips the profile step: their request now waits on the owner.
  return (
    <JoinPortfolioStep
      token={invite!}
      onRequested={() =>
        me?.is_onboarded
          ? navigate({ to: '/onboarding/request-sent', search: (prev) => prev })
          : navigate({ to: STEP_PATH[next], search: (prev) => prev })
      }
    />
  )
}
