import { CirclePlusIcon } from 'lucide-react'
import { ChangeText } from '@/components/change-text'
import { ChoiceCard } from '@/components/choice-card'
import { SearchInput } from '@/components/search-input'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebounce } from '@/hooks/use-debounce'
import { formatMoney } from '@/lib/format'
import { cn } from '@/lib/utils'
import { useTickerSearch } from '../../queries'
import type { TickerResult } from '../../types'
import { AssetIconDisc } from '../asset-icon-disc'
import { DataAttribution } from './data-attribution'
import { StepHeading } from './step-heading'
import type { TickerKindConfig } from './ticker-kinds'

/**
 * Step 2: search stocks or coins by name or ticker (popular stocks before you type) and pick one. A stock shows its
 * price and day's change; a coin its code (it's priced on each purchase date when added). "Add Ticker" goes to manual
 * entry instead.
 */
export function TickerSearchStep({
  portfolioId,
  config,
  query,
  onQueryChange,
  selected,
  onSelect,
  onAddManually,
}: {
  portfolioId: string
  config: TickerKindConfig
  query: string
  onQueryChange: (q: string) => void
  selected: TickerResult | null
  onSelect: (ticker: TickerResult) => void
  onAddManually: () => void
}) {
  const debounced = useDebounce(query, 250)
  const { data: results, isPending, isPlaceholderData, isError } = useTickerSearch(portfolioId, config.kind, debounced)
  // Coins are searched only once something is typed.
  const waiting = config.kind === 'crypto' && debounced.trim().length < 2
  // Searching with nothing on screen yet (the first search, or after an empty one): skeletons, not "no match".
  const loading = isPending || (isPlaceholderData && !results?.length)

  return (
    <div className="flex w-full max-w-100 flex-col gap-8">
      <StepHeading title={config.searchTitle}>{config.searchDescription}</StepHeading>

      <div className="flex flex-col gap-8">
        <SearchInput
          value={query}
          onChange={onQueryChange}
          label={config.searchTitle}
          placeholder="Search.."
          autoFocus
          className="w-full bg-accent"
        />

        <div className="flex flex-col gap-4">
          <button
            type="button"
            onClick={onAddManually}
            className="flex min-h-18 w-full items-center gap-3 rounded-xl bg-surface p-3 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-muted-foreground">
              <CirclePlusIcon className="size-4" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-medium text-foreground">Add Ticker</span>
              <span className="text-xs leading-4 text-muted-foreground">Add {config.noun} manually</span>
            </span>
          </button>

          <div
            role="radiogroup"
            aria-label={config.noun}
            aria-busy={isPending || isPlaceholderData}
            className={cn('flex flex-col gap-4 transition-opacity', isPlaceholderData && 'opacity-60')}
          >
            {loading
              ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-18 rounded-xl" />)
              : results?.map((t) => (
                  <ChoiceCard
                    key={t.ticker}
                    label={t.name}
                    description={t.symbol ?? t.ticker}
                    icon={<AssetIconDisc asset={{ asset_type: config.typeId, logo_url: t.logo_url, ticker: t.symbol ?? t.ticker }} />}
                    selected={selected?.ticker === t.ticker}
                    onSelect={() => onSelect(t)}
                    check={false}
                    className="min-h-18"
                    trailing={
                      t.price != null && (
                        <>
                          <span className="text-foreground">{formatMoney(t.price, t.currency)}</span>
                          {t.change != null && t.change_pct != null && (
                            <ChangeText change={{ amount: t.change, pct: t.change_pct }} currency={t.currency} compact={false} />
                          )}
                        </>
                      )
                    }
                  />
                ))}
            {isError ? (
              <p className="py-6 text-center text-muted-foreground">Couldn’t search {config.noun} right now. Try again in a moment.</p>
            ) : waiting ? (
              <p className="py-6 text-center text-muted-foreground">Type a coin’s name or code, like Bitcoin or ETH</p>
            ) : (
              results?.length === 0 &&
              !loading && (
                <p className="py-6 text-center text-muted-foreground">
                  No {config.noun} match “{debounced.trim()}”
                </p>
              )
            )}
          </div>
        </div>
      </div>

      <DataAttribution source={config.source} />
    </div>
  )
}
