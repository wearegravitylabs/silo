import { useMemo, useState, type ReactNode } from 'react'
import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, type ErrorComponentProps } from '@tanstack/react-router'
import { LinkIcon } from 'lucide-react'
import { ChangeText } from '@/components/change-text'
import { Logo } from '@/components/logo'
import { ReadOnly } from '@/components/read-only'
import { RouteError, StateMessage } from '@/components/route-error'
import { Skeleton } from '@/components/ui/skeleton'
import { AssetTable, toAssetItem } from '@/features/assets'
import { DebtTable, toDebt } from '@/features/debts'
import { ProjectionChart, toProjectionChart, toScenario, type ProjectionMetric } from '@/features/projections'
import { publicViewQuery, type PublicView } from '@/features/sharing'
import { ApiError } from '@/lib/api-client'
import { formatMoney } from '@/lib/format'

/**
 * A portfolio's public read-only link (APP_BASE_URL/share/<token>): anyone, signed in or not, sees the sections the
 * owner picked: net worth, assets, debts, projections. No editing anywhere; the numbers are the API's.
 */
export const Route = createFileRoute('/share/$token')({
  loader: ({ context: { queryClient }, params }) => queryClient.query({ ...publicViewQuery(params.token), staleTime: 'static' }),
  pendingComponent: () => (
    <Shell>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-28 rounded-2xl" />
      <Skeleton className="h-80 rounded-2xl" />
    </Shell>
  ),
  errorComponent: ShareError,
  component: SharePage,
})

function Shell({ title, children }: { title?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-18 shrink-0 items-center justify-between px-4 md:px-10">
        <Logo />
        {title}
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 px-4 pb-16 md:px-10">{children}</main>
    </div>
  )
}

/** A link that's off or replaced, or public links turned off, says so; anything else is the usual route error. */
function ShareError(props: ErrorComponentProps) {
  const code = props.error instanceof ApiError ? props.error.code : undefined
  if (code !== 'INVALID_LINK' && code !== 'PUBLIC_LINKS_DISABLED') return <RouteError {...props} />
  return (
    <Shell>
      <StateMessage
        icon={<LinkIcon className="size-5 text-muted-foreground" />}
        title={code === 'INVALID_LINK' ? 'This link no longer works' : 'This link is turned off'}
        body={
          code === 'INVALID_LINK'
            ? 'The owner turned it off or made a new one. Ask them for the current link.'
            : 'The owner only shares this portfolio with people who have a Silo account.'
        }
      />
    </Shell>
  )
}

function SharePage() {
  const { token } = Route.useParams()
  const { data: view } = useSuspenseQuery(publicViewQuery(token))
  const shows = (section: PublicView['sections'][number]) => view.sections.includes(section)

  return (
    <ReadOnly value>
      <Shell title={<span className="text-xs leading-5 text-muted-foreground">Read-only view</span>}>
        <h1 className="font-heading text-2xl leading-8 font-bold">{view.portfolio_name}</h1>

        {shows('dashboard') && view.dashboard && <NetWorth view={view} />}
        {shows('assets') && (
          <Section title="Assets">
            <AssetTable assets={(view.assets ?? []).map((a) => toAssetItem(a as Parameters<typeof toAssetItem>[0]))} />
          </Section>
        )}
        {shows('debts') && (
          <Section title="Debts">
            <DebtTable debts={(view.debts ?? []).map((d) => toDebt(d as Parameters<typeof toDebt>[0]))} />
          </Section>
        )}
        {shows('projections') && <Projections view={view} />}
      </Shell>
    </ReadOnly>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h2 className="font-sans text-sm leading-5.5 font-medium tracking-normal text-foreground">{title}</h2>
      {/* The tables bring their own side margins for the app's pages. */}
      <div className="-mx-4 flex flex-col md:-mx-10">{children}</div>
    </section>
  )
}

/** Net worth today, its change, and what it's made of. */
function NetWorth({ view }: { view: PublicView }) {
  const nw = view.dashboard!.net_worth
  const currency = nw.currency || view.currency
  return (
    <section className="grid gap-4 rounded-2xl border border-border p-5 md:grid-cols-3">
      <Figure label="Net Worth">
        <span className="font-heading text-2xl leading-8 font-bold text-foreground">{formatMoney(nw.total, currency)}</span>
        {nw.change_amount != null && nw.change_pct != null && (
          <ChangeText change={{ amount: nw.change_amount, pct: nw.change_pct }} currency={currency} />
        )}
      </Figure>
      <Figure label="Assets">
        <span className="text-lg leading-7 text-foreground">{formatMoney(nw.assets, currency)}</span>
      </Figure>
      <Figure label="Debts">
        <span className="text-lg leading-7 text-foreground">{formatMoney(nw.debts, currency)}</span>
      </Figure>
    </section>
  )
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-xs leading-5 text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-baseline gap-2">{children}</div>
    </div>
  )
}

/** Every scenario's 10-year projection (the API's), as on the Projections page. */
function Projections({ view }: { view: PublicView }) {
  const [metric, setMetric] = useState<ProjectionMetric>('net_worth')
  const scenarios = useMemo(
    () => (view.projections ?? []).map((s, i) => toScenario(s as Parameters<typeof toScenario>[0], i)),
    [view.projections],
  )
  const [shown, setShown] = useState<string[] | null>(null) // null: every scenario
  const visible = shown ?? scenarios.map((s) => s.id)
  const series = scenarios
    .map((scenario, i) => ({
      scenario,
      points: view.projection_charts?.[i]
        ? toProjectionChart(view.projection_charts[i] as Parameters<typeof toProjectionChart>[0], metric).points
        : [],
    }))
    .filter((s) => visible.includes(s.scenario.id))
  if (!scenarios.length) return null

  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-sans text-sm leading-5.5 font-medium tracking-normal text-foreground">Projections</h2>
      <ProjectionChart
        series={series.length ? series : [{ scenario: scenarios[0], points: [] }]}
        scenarios={scenarios}
        visible={visible}
        onVisibleChange={setShown}
        metric={metric}
        onMetricChange={setMetric}
        currency={view.currency}
      />
    </section>
  )
}
