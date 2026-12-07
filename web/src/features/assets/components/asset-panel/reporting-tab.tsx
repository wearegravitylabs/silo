import { useState } from 'react'
import { toast } from 'sonner'
import { parseNumber } from '@/components/number-input'
import { TabBody } from '@/components/panel-layout'
import { PercentInput } from '@/components/percent-input'
import { useReadOnly } from '@/components/read-only'
import { Button } from '@/components/ui/button'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { getErrorMessage } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import { ASSET_TYPE_LABELS } from '../../constants'
import { useUpdateAsset } from '../../panel-queries'
import type { AssetItem, Investability } from '../../types'

const CLASSES: Array<{ value: Investability; label: string; description: string }> = [
  { value: 'investable', label: 'Investable', description: 'Can be easily converted to cash (stocks, bonds, crypto, mutual funds)' },
  { value: 'non_investable', label: 'Non-Investable', description: 'Real estate, Physical valuables, Illiquid private investments' },
]

/**
 * Reporting tab: whether the asset counts as investable (saved on pick; fixed by the API for most asset types) and
 * the share of it you own (Save, enabled once it changes, or Enter; the value scales with it). A viewer sees both,
 * unchangeable, with no Save.
 */
export function ReportingTab({ asset, portfolioId }: { asset: AssetItem; portfolioId: string }) {
  const update = useUpdateAsset(portfolioId, asset.id)
  const readOnly = useReadOnly()
  const [share, setShare] = useState(asset.ownership_pct.toFixed(2))
  const pct = parseNumber(share)
  const invalid = pct === null || pct <= 0 || pct > 100
  const changed = !readOnly && !invalid && pct !== asset.ownership_pct
  const fixedByType = !asset.investability_editable
  const locked = readOnly || fixedByType
  // Which save is running: the classification waits on its own, so ownership's Save isn't affected (and vice versa).
  const classifying = update.isPending && update.variables?.investability !== undefined
  const savingShare = update.isPending && update.variables?.ownership_pct !== undefined
  const typeLabel = ASSET_TYPE_LABELS[asset.asset_type] ?? 'asset'

  const pickClass = (investability: Investability) =>
    update.mutate(
      { investability },
      {
        onSuccess: () => toast.success('Asset classification updated'),
        onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t save this change. Try again.')),
      },
    )

  const saveShare = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!changed || pct === null) return
    update.mutate(
      { ownership_pct: pct },
      {
        onSuccess: () => toast.success('Ownership updated'),
        onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t save this change. Try again.')),
      },
    )
  }

  return (
    <TabBody className="gap-8 overflow-y-visible">
      <section className="flex flex-col gap-4">
        <Heading title="Asset Classification" body="This determines whether an asset can be easily accessible as cash or not" />
        <RadioGroup
          value={asset.investability}
          onValueChange={(v) => pickClass(v as Investability)}
          disabled={locked || classifying}
          aria-busy={classifying || undefined}
          aria-label="Asset classification"
          className="gap-4"
        >
          {CLASSES.map((c) => {
            const checked = asset.investability === c.value
            return (
              <label
                key={c.value}
                className={cn(
                  'flex items-start gap-2 transition-opacity',
                  locked ? 'cursor-not-allowed opacity-60' : classifying ? 'cursor-wait opacity-60' : 'cursor-pointer',
                )}
              >
                <RadioGroupItem value={c.value} className="mt-0.75" />
                <span className="flex flex-col gap-1">
                  <span className={cn('leading-5.5 transition-colors', checked ? 'text-foreground' : 'text-muted-foreground')}>
                    {c.label}
                  </span>
                  <span className={cn('text-xs leading-4 transition-colors', checked ? 'text-muted-foreground' : 'text-subtle')}>
                    {c.description}
                  </span>
                </span>
              </label>
            )
          })}
        </RadioGroup>
        {fixedByType && <p className="text-xs leading-4 text-muted-foreground">Set by the asset type ({typeLabel})</p>}
      </section>

      <section className="flex flex-col gap-4">
        <Heading title="Ownership Percentage" body="This is how much of the asset you own" />
        <form onSubmit={saveShare} className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2">
            <PercentInput
              id="ownership-pct"
              value={share}
              onChange={setShare}
              invalid={invalid}
              placeholder="100.00"
              disabled={readOnly}
              className="flex-1"
            />
            {/* Same height and corners as the field; greyed out until the share changes. Viewers get no button. */}
            {!readOnly && (
              <Button type="submit" size="lg" disabled={!changed} loading={savingShare} loadingText="Saving…">
                Save
              </Button>
            )}
          </div>
          {invalid && <span className="text-xs leading-5 text-destructive">Enter a share between 0 and 100%</span>}
        </form>
      </section>
    </TabBody>
  )
}

function Heading({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="font-sans text-sm leading-5.5 font-medium tracking-normal text-foreground">{title}</h3>
      <p className="text-xs leading-4 text-muted-foreground">{body}</p>
    </div>
  )
}
