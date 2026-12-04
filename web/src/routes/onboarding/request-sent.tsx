import { createFileRoute, redirect } from '@tanstack/react-router'
import { useMe } from '@/features/account'
import { RequestSentStep } from '@/features/onboarding'

/** Terminal screen of the invited flow. Not a counted step, so the layout shows no progress dots. */
export const Route = createFileRoute('/onboarding/request-sent')({
  // Only the invited flow ends here.
  beforeLoad: ({ search }) => {
    if (!search.invite) throw redirect({ to: '/onboarding' })
  },
  component: RequestSentPage,
})

function RequestSentPage() {
  const navigate = Route.useNavigate()
  const { data: me } = useMe()
  // Someone with portfolios of their own can go back to them while they wait.
  return <RequestSentStep onHome={me?.is_onboarded && me.portfolio_count > 0 ? () => navigate({ to: '/' }) : undefined} />
}
