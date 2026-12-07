import { useQuery } from '@tanstack/react-query'
import { createFileRoute, notFound, Outlet, redirect } from '@tanstack/react-router'
import { ConnectionBanner } from '@/components/connection-banner'
import { ReadOnly } from '@/components/read-only'
import { meQuery, useMe } from '@/features/account'
import { portfoliosQuery } from '@/features/portfolios'
import { InvitesBanner, myAccessQuery, type SectionKey } from '@/features/sharing'
import { SiloAiPanel } from '@/features/silo-ai'
import { MainPanel } from '@/routes/-components/main-panel'
import { requireUser } from '@/routes/-guards'
import { AppShellError, AppShellSkeleton } from './-components/app-shell-skeleton'
import { Sidebar } from './-components/sidebar'
import { Topbar } from './-components/topbar'

/** The sections that are pages of their own, in the sidebar's order. */
const PAGES = ['dashboard', 'assets', 'debts', 'vault', 'projections'] as const satisfies readonly SectionKey[]
type Page = (typeof PAGES)[number]
/** The pages `sections` allows; all of them while they're unknown (the API still refuses what you can't see). */
const pagesFor = (sections?: readonly SectionKey[]) => (sections ? PAGES.filter((p) => sections.includes(p)) : [...PAGES])

/**
 * Signed-in app shell for one portfolio — the place features are combined:
 * sidebar | [topbar / (page + Silo AI panel)]. Pages render only their own content and scroll inside it.
 */
export const Route = createFileRoute('/portfolio/$portfolioId')({
  beforeLoad: async ({ context: { queryClient }, params, location }) => {
    const me = await requireUser(queryClient, { onboarded: true })
    // Before any page's loader runs: a page you can't open in this portfolio (a partner's or viewer's sections, an
    // old link) goes to the first one you can, instead of failing on the API's refusal.
    const access = await queryClient.query({ ...myAccessQuery(params.portfolioId, me.id), staleTime: 'static' }).catch(() => null)
    const page = location.pathname.split('/')[3] as Page | undefined
    const open = pagesFor(access?.sections)
    if (page && PAGES.includes(page) && !open.includes(page) && open[0])
      throw redirect({ to: `/portfolio/$portfolioId/${open[0]}`, params: { portfolioId: params.portfolioId }, replace: true })
  },
  loader: async ({ context: { queryClient }, params }) => {
    const [portfolios] = await Promise.all([
      queryClient.query({ ...portfoliosQuery, staleTime: 'static' }),
      queryClient.query({ ...meQuery, staleTime: 'static' }),
    ])
    if (!portfolios.some((p) => p.id === params.portfolioId)) throw notFound()
  },
  pendingComponent: AppShellSkeleton,
  errorComponent: AppShellError,
  component: PortfolioLayout,
})

function PortfolioLayout() {
  const { portfolioId } = Route.useParams()
  const navigate = Route.useNavigate()
  const { data: me } = useMe()
  const { data: access } = useQuery({ ...myAccessQuery(portfolioId, me?.id ?? ''), enabled: !!me })
  const pages = pagesFor(access?.sections)
  // Viewers can look but not change anything; pages leave out their editing controls.
  const readOnly = access?.role === 'viewer'

  return (
    <ReadOnly value={readOnly}>
      <div className="flex min-h-dvh bg-surface">
        <Sidebar portfolioId={portfolioId} pages={pages} />
        <MainPanel>
          <Topbar portfolioId={portfolioId} canShare={access?.role === 'owner'} />
          <InvitesBanner onOpen={(id) => navigate({ to: '/portfolio/$portfolioId/dashboard', params: { portfolioId: id } })} />
          <ConnectionBanner className="pb-3" />
          <div className="flex min-h-0 flex-1">
            <div className="relative flex min-w-0 flex-1 flex-col">
              <Outlet />
            </div>
            <SiloAiPanel firstName={me?.first_name} />
          </div>
        </MainPanel>
      </div>
    </ReadOnly>
  )
}
