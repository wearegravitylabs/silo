import { useMemo, useState } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { toast } from 'sonner'
import { Callout } from '@/components/callout'
import { ExportDialog } from '@/components/export-dialog'
import { useReadOnly } from '@/components/read-only'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ASSET_TYPE_LABELS, ASSET_TYPES, AssetIconDisc, useAssets } from '@/features/assets'
import { DEBT_TYPE_LABELS, DebtIconDisc, useDebts } from '@/features/debts'
import { portfoliosQuery, usePortfolio } from '@/features/portfolios'
import {
  AddRuleSheet,
  DEFAULT_HORIZON,
  EditScenarioDialog,
  newRule,
  ProjectionChart,
  projectionMoney,
  ProjectionsHeader,
  ProjectionsIntro,
  projectionsQuery,
  ruleOptions,
  RulesTable,
  SCENARIO_SWATCHES,
  ScenarioTabs,
  TimestampGrid,
  useCreateScenario,
  useProjectionCharts,
  useProjectionMilestones,
  useProjectionMutations,
  useProjections,
  type ProjectionMetric,
  type Scenario,
} from '@/features/projections'
import { cn } from '@/lib/utils'
import { getErrorMessage } from '@/lib/api-client'

interface ProjectionsSearch {
  /** Time Stamp cards instead of the chart */
  view?: 'timestamp'
  /** Selected scenario tab; defaults to the first */
  scenario?: string
  /** Horizon year ("To Oct 2036") */
  to?: number
}

const THIS_YEAR = new Date().getFullYear()
const EXPORT_FORMATS = [
  { value: 'pdf', label: 'PDF' },
  { value: 'jpeg', label: 'JPEG' },
]

export const Route = createFileRoute('/portfolio/$portfolioId/projections')({
  validateSearch: (search: Record<string, unknown>): ProjectionsSearch => ({
    ...(search.view === 'timestamp' && { view: 'timestamp' }),
    ...(typeof search.scenario === 'string' && { scenario: search.scenario }),
    ...(Number(search.to) > THIS_YEAR && { to: Number(search.to) }),
  }),
  loader: async ({ context: { queryClient }, params: { portfolioId } }) => {
    // Portfolios are already cached by the parent route; the mock needs the base currency.
    const portfolios = await queryClient.query({ ...portfoliosQuery, staleTime: 'static' })
    const currency = portfolios.find((p) => p.id === portfolioId)?.base_currency ?? 'USD'
    await queryClient.query({ ...projectionsQuery(portfolioId, currency), staleTime: 'static' })
  },
  pendingComponent: ProjectionsSkeleton,
  component: ProjectionsPage,
})

/**
 * Projections: the selected scenario's value at the horizon, every scenario as a curve (or six Time Stamp cards),
 * the scenario tabs, and the selected scenario's rules. The intro opens on the first visit (not for a viewer, who
 * can't change anything).
 */
function ProjectionsPage() {
  const { portfolioId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const { base_currency: currency } = usePortfolio(portfolioId)
  const state = useProjections(portfolioId, currency)
  const { toggle, addRule, updateRule, removeRule, updateScenario, removeScenario, seenIntro } = useProjectionMutations(portfolioId)
  const createScenario = useCreateScenario(portfolioId)
  const [creating, setCreating] = useState(false)
  const readOnly = useReadOnly()
  // Blanks that name an asset or a debt pick from the portfolio's own.
  const { data: assets = [] } = useAssets(portfolioId, null)
  const { data: debts = [] } = useDebts(portfolioId, null)
  const options = useMemo(
    () =>
      ruleOptions({
        assetTypeIcons: Object.fromEntries(ASSET_TYPES.map((t) => [t.id, t.icon])),
        assets: assets.map((a) => ({
          value: a.id,
          label: a.name,
          description: ASSET_TYPE_LABELS[a.asset_type] ?? a.asset_type,
          icon: <AssetIconDisc asset={a} />,
        })),
        debts: debts.map((d) => ({
          value: d.id,
          label: d.name,
          description: DEBT_TYPE_LABELS[d.debt_type],
          icon: <DebtIconDisc debt={d} />,
        })),
        allDebtsIcon: <DebtIconDisc debt={{ debt_type: 'manual', icon: null }} />,
      }),
    [assets, debts],
  )
  const [metric, setMetric] = useState<ProjectionMetric>('net_worth')
  const [shown, setShown] = useState<string[] | null>(null) // null: every scenario
  const [exporting, setExporting] = useState(false)
  const [adding, setAdding] = useState(false)

  const setSearch = (patch: Partial<ProjectionsSearch>) => navigate({ search: (s) => ({ ...s, ...patch }), replace: true })
  // Says what went wrong, then rethrows so the dialog that asked stays open.
  const failed = (fallback: string) => (error: unknown) => {
    toast.error(getErrorMessage(error, fallback))
    throw error
  }
  const horizon = search.to ?? THIS_YEAR + DEFAULT_HORIZON
  const active = state.scenarios.find((s) => s.id === search.scenario) ?? state.scenarios[0]

  // The API's projection of each scenario to the horizon, valued as the metric asks, shown as it comes.
  const charts = useProjectionCharts(
    portfolioId,
    state.scenarios.map((s) => s.id),
    horizon - THIS_YEAR,
    metric,
  )
  const chartOf = Object.fromEntries(state.scenarios.map((s, k) => [s.id, charts[k]?.data]))
  const activeChart = charts[state.scenarios.indexOf(active)]
  const activePoints = chartOf[active.id]?.points
  const milestones = useProjectionMilestones(portfolioId, active.id, metric, search.view === 'timestamp')
  // After a change the API works the projection out again: what's on screen is out of date until it's back.
  const updating = search.view === 'timestamp' ? milestones.isFetching && !!milestones.data : charts.some((c) => c.isFetching && !!c.data)
  const visible = state.scenarios.filter((s) => (shown ?? state.scenarios.map((x) => x.id)).includes(s.id))

  return (
    // The page scrolls as a whole; the inner column grows with its content so the rules table never squeezes.
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="flex min-h-full flex-col">
        <ProjectionsHeader
          value={activePoints?.at(-1)?.value ?? null}
          change={chartOf[active.id]?.change ?? null}
          currency={currency}
          horizon={horizon}
          onHorizonChange={(to) => setSearch({ to })}
          view={search.view ?? 'chart'}
          onViewChange={(view) => setSearch({ view: view === 'timestamp' ? 'timestamp' : undefined })}
          updating={updating}
        />

        {chartOf[active.id]?.warnings.includes('date_of_birth_missing') && (
          <div className="px-4 pt-4 md:px-10">
            <Callout
              variant="notice"
              title="Add your date of birth"
              action={
                <Button size="xs" variant="secondary" asChild>
                  <Link to="/settings/profile">Add it</Link>
                </Button>
              }
            >
              A rule here stops at an age, but without your date of birth it runs to the end of the projection.
            </Callout>
          </div>
        )}

        <div aria-busy={updating || undefined} className={cn('px-4 pt-4.5 transition-opacity md:px-10', updating && 'opacity-60')}>
          {search.view === 'timestamp' ? (
            milestones.data || milestones.isError ? (
              // A failed load leaves the cards with dashes.
              <TimestampGrid at={milestones.data?.at} currency={currency} />
            ) : (
              <Skeleton className="h-77.5 rounded-2xl" />
            )
          ) : activePoints || activeChart?.isError ? (
            // A scenario whose projection didn't load has no line, just its outline and a dash.
            <ProjectionChart
              series={(visible.length ? visible : [active]).map((s) => ({ scenario: s, points: chartOf[s.id]?.points ?? [] }))}
              scenarios={state.scenarios}
              visible={visible.map((s) => s.id)}
              onVisibleChange={setShown}
              metric={metric}
              onMetricChange={setMetric}
              currency={currency}
            />
          ) : (
            <Skeleton className="h-77.5 rounded-2xl" />
          )}
        </div>

        <ScenarioTabs
          scenarios={state.scenarios}
          values={Object.fromEntries(
            state.scenarios.map((s) => {
              const last = chartOf[s.id]?.points.at(-1)
              return [s.id, last ? projectionMoney(last.value, currency, 0) : '—']
            }),
          )}
          activeId={active.id}
          onSelect={(scenario) => setSearch({ scenario })}
          onEdit={(id, patch) => updateScenario.mutateAsync({ id, ...patch }).catch(failed('Couldn’t save the scenario. Try again.'))}
          saving={updateScenario.isPending}
          onDelete={(id, done) => {
            // Select the scenario beside it (before, or after for the first) rather than jumping back to the first.
            const i = state.scenarios.findIndex((s) => s.id === id)
            const next = (state.scenarios[i - 1] ?? state.scenarios[i + 1])?.id
            removeScenario.mutate(id, {
              onSuccess: () => {
                if (id === active.id && next) setSearch({ scenario: next })
                done()
              },
            })
          }}
          deleting={removeScenario.isPending}
          onAdd={() => setCreating(true)}
        />

        <RulesTable
          key={active.id}
          rules={state.rules.filter((r) => r.scenario_id === active.id)}
          currency={currency}
          options={options}
          onToggle={(ids, enabled) =>
            toggle.mutate(
              { ids, enabled },
              { onError: (error) => toast.error(getErrorMessage(error, 'Couldn’t switch the rule. Try again.')) },
            )
          }
          togglingIds={toggle.isPending ? (toggle.variables?.ids ?? []) : []}
          onChange={(id, values) => updateRule.mutateAsync({ id, values }).catch(failed('Couldn’t save the rule. Try again.'))}
          onDelete={(id) => removeRule.mutateAsync(id).catch(failed('Couldn’t delete the rule. Try again.'))}
          onAdd={() => setAdding(true)}
          onExport={() => setExporting(true)}
        />
        <AddRuleSheet
          scenarioName={active.name}
          open={adding}
          onOpenChange={setAdding}
          onAdd={(template, values) =>
            addRule
              .mutateAsync(newRule(active.id, template, values))
              .then(() => toast.success('Rule has been added successfully!'), failed('Couldn’t add the rule. Try again.'))
          }
          currency={currency}
          options={options}
        />

        <ProjectionsIntro
          open={!state.intro_seen && !readOnly}
          onOpenChange={(open) => !open && seenIntro.mutate()}
          onCreateScenario={() => setCreating(true)}
        />
        <EditScenarioDialog
          initial={nextScenario(state.scenarios)}
          open={creating}
          onOpenChange={setCreating}
          saving={createScenario.isPending}
          onSave={(values) =>
            createScenario.mutate(values, {
              onSuccess: (scenario) => {
                setCreating(false)
                setSearch({ scenario: scenario.id })
                toast.success('Scenario has been created successfully!')
              },
              onError: (error) => toast.error(getErrorMessage(error, 'Couldn’t create the scenario. Try again.')),
            })
          }
        />
        {/* TODO: generate the file once there's an export endpoint; UI only for now. */}
        <ExportDialog title="Export Projection" formats={EXPORT_FORMATS} open={exporting} onOpenChange={setExporting} />
      </div>
    </div>
  )
}

/** Header, chart card, tabs and toolbar outline while the projections load. */
function ProjectionsSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" role="status" aria-label="Loading projections">
      <div className="flex items-center justify-between gap-3 px-4 pt-5 md:px-10">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-6 w-56" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-7 w-28 rounded-md" />
          <Skeleton className="h-8 w-60 rounded-lg" />
        </div>
      </div>
      <div className="px-4 pt-4.5 md:px-10">
        <Skeleton className="h-77.5 rounded-2xl" />
      </div>
      <div className="flex gap-6 border-b border-border px-4 pt-3 pb-3 md:px-10">
        <Skeleton className="h-10 w-24" />
        <Skeleton className="h-10 w-24" />
      </div>
      <div className="mx-4 flex flex-1 flex-col gap-6 py-6 md:mx-10">
        <Skeleton className="h-8 w-full rounded-lg md:w-100" />
        <Skeleton className="flex-1 rounded-2xl" />
      </div>
    </div>
  )
}

/** A new scenario's suggested name ("Scenario C" after A and B) and the first colour not yet used. */
function nextScenario(scenarios: Scenario[]) {
  const names = new Set(scenarios.map((s) => s.name.toLowerCase()))
  const label = (n: number) => `Scenario ${n < 26 ? String.fromCharCode(65 + n) : n + 1}`
  let n = scenarios.length
  while (names.has(label(n).toLowerCase())) n++
  // The API's Scenario A is primary-dark, which reads as the primary swatch.
  const used = new Set(scenarios.map((s) => s.color.replace('--color-primary-dark', '--color-primary')))
  return { name: label(n), color: SCENARIO_SWATCHES.find((c) => !used.has(c)) ?? SCENARIO_SWATCHES[0] }
}
