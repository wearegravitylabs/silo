import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useMe } from '@/features/account'
import { DashboardOverview, WelcomeModal, type DashboardPeriod } from '@/features/dashboard'
import { usePortfolio } from '@/features/portfolios'
import { useSiloAiPanel } from '@/stores/silo-ai-store'
import { useQuickActions } from './-components/use-quick-actions'

type DashboardSearch = {
  /** Set by onboarding: open the welcome intro once on arrival. */
  welcome?: true
}

export const Route = createFileRoute('/portfolio/$portfolioId/dashboard')({
  validateSearch: (search: Record<string, unknown>): DashboardSearch => ({
    welcome: search.welcome === true || search.welcome === 'true' ? true : undefined,
  }),
  component: DashboardPage,
})

function DashboardPage() {
  const { portfolioId } = Route.useParams()
  const { welcome } = Route.useSearch()
  const navigate = Route.useNavigate()
  const portfolio = usePortfolio(portfolioId)
  const { data: me } = useMe()
  const openAi = useSiloAiPanel((s) => s.setOpen)
  const quick = useQuickActions(portfolioId)
  const [period, setPeriod] = useState<DashboardPeriod>('1M')

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <DashboardOverview
        portfolioId={portfolioId}
        portfolioName={portfolio.name}
        firstName={me?.first_name}
        period={period}
        onPeriodChange={setPeriod}
        onAddAsset={quick.addAsset}
        onAddDebt={quick.addDebt}
        onUploadDocument={quick.uploadDocument}
        onTalkToAi={() => openAi(true)}
      />
      <WelcomeModal
        open={!!welcome}
        onOpenChange={(open) => {
          if (!open) navigate({ search: (prev) => ({ ...prev, welcome: undefined }), replace: true })
        }}
      />
    </div>
  )
}
