import { FormField } from '@/components/form-field'
import { InfoDotIcon } from '@/components/icons'
import { MoneyInput } from '@/components/money-input'
import { parseNumber } from '@/components/number-input'
import { TwoPane } from '@/components/two-pane'
import { currencySymbol } from '@/lib/format'
import { priceOn } from '../../api'
import type { TickerResult } from '../../types'
import { AssetIconDisc } from '../asset-icon-disc'
import { AssetSummary } from './asset-summary'
import { LotFields } from './lot-fields'
import { StepHeading } from './step-heading'
import type { TickerKindConfig } from './ticker-kinds'
import type { Lots } from './use-lots'

/**
 * Step 3 for a listed stock or coin: how many and when (one block per purchase), beside the live Asset Summary — each
 * purchase priced on its date, averaged when there are several. Stacked on phones. A coin has no price until the API
 * prices it on each purchase date, so it also takes what you paid per coin (`paid`): optional, unless `needsPaid` (the
 * API couldn't find a price).
 */
export function TickerDetailsStep({
  config,
  ticker,
  lots,
  paid = '',
  onPaidChange,
  needsPaid,
  creating,
  error,
  onCreate,
}: {
  config: TickerKindConfig
  ticker: TickerResult
  lots: Lots
  /** What you paid per coin, as typed */
  paid?: string
  onPaidChange?: (text: string) => void
  needsPaid?: boolean
  creating?: boolean
  error?: string
  onCreate: () => void
}) {
  const symbol = `${currencySymbol(ticker.currency)}${ticker.symbol ?? ticker.ticker}`
  const paidPrice = parseNumber(paid)
  const askPaid = ticker.price == null && !!onPaidChange
  const paidInvalid = (paid.trim() !== '' && !(paidPrice && paidPrice > 0)) || (needsPaid && !paidPrice)
  return (
    <TwoPane
      form={
        <>
          <div className="flex flex-col items-center gap-4">
            <AssetIconDisc
              asset={{ asset_type: config.typeId, logo_url: ticker.logo_url, ticker: ticker.symbol ?? ticker.ticker }}
              className="size-16 [&>span]:text-base"
            />
            <StepHeading title={`Add ${symbol}${config.headingSuffix}`}>
              Add {ticker.name}
              {config.nameSuffix}
            </StepHeading>
          </div>
          <LotFields lots={lots} noun={config.noun} decimals={config.quantity.decimals} />
          {askPaid && (
            <FormField
              label="Price paid per coin"
              htmlFor="paid-price"
              required={needsPaid}
              error={needsPaid && !paidPrice ? 'Enter the price you paid per coin' : undefined}
              hint={
                <p className="flex items-center gap-1 text-xs leading-5 text-muted-foreground">
                  <InfoDotIcon />
                  {needsPaid ? 'The market price on that date couldn’t be found' : 'Leave empty to use the market price on each date'}
                </p>
              }
            >
              <MoneyInput
                id="paid-price"
                value={paid}
                onChange={onPaidChange}
                currency={ticker.currency}
                invalid={paidInvalid}
                placeholder="0.00"
              />
            </FormField>
          )}
        </>
      }
      summary={
        <AssetSummary
          name={ticker.name}
          symbol={symbol}
          currency={ticker.currency}
          lots={lots}
          priceAt={(at) => priceOn(ticker, at) ?? (paidPrice && paidPrice > 0 ? paidPrice : null)}
          canSubmit={lots.canSubmit && !paidInvalid}
          creating={creating}
          error={error}
          noun={config.noun}
          attribution={config.source}
          onCreate={onCreate}
        />
      }
    />
  )
}
