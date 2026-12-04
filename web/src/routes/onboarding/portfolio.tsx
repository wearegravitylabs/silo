import { useQuery } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { CreatePortfolioStep, flowFor, nextStep } from '@/features/onboarding'
import { inviteLinkQuery, portfoliosQuery } from '@/features/portfolios'
import { STEP_PATH } from './-steps'

export const Route = createFileRoute('/onboarding/portfolio')({
  // `portfolio`: made earlier in this flow (you came Back), so the step edits it
  loaderDeps: ({ search }) => ({ portfolio: search.portfolio }),
  loader: ({ context: { queryClient }, deps }) => (deps.portfolio ? queryClient.query(portfoliosQuery) : undefined),
  component: PortfolioPage,
})

function PortfolioPage() {
  const { invite, portfolio: portfolioId } = Route.useSearch()
  const { queryClient } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  const { data: portfolios } = useQuery({ ...portfoliosQuery, enabled: !!portfolioId })
  const portfolio = portfolioId ? portfolios?.find((p) => p.id === portfolioId) : undefined
  const next = nextStep(flowFor(invite), 'portfolio')

  return (
    <CreatePortfolioStep
      key={portfolio?.id}
      portfolio={portfolio}
      onSaved={async (saved) => {
        if (!next) {
          await navigate({ to: '/portfolio/$portfolioId/dashboard', params: { portfolioId: saved.id }, search: { welcome: true } })
          return
        }
        // Fetch the invite link before going there, so the invite step opens straight away instead of blanking the page
        // while its loader waits. If it fails, the invite step's loader tries again and shows the error.
        if (next === 'invite') await queryClient.query({ ...inviteLinkQuery(saved.id), staleTime: 'static' }).catch(() => undefined)
        await navigate({ to: STEP_PATH[next], search: (prev) => ({ ...prev, portfolio: saved.id }) })
      }}
    />
  )
}
