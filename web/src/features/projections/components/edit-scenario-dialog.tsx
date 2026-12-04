import { useId } from 'react'
import { ColorSwatches } from '@/components/color-swatches'
import { HexInput } from '@/components/hex-input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useFormDraft } from '@/hooks/use-form-draft'
import { HEX_RE, resolveColor } from '@/lib/colors'
import { SCENARIO_SWATCHES } from '../constants'
import type { Scenario } from '../types'

type ScenarioValues = { name: string; color: string }

/**
 * Name a scenario and pick its colour (a swatch, or any hex). With `scenario` it edits that one (Save Changes waits for
 * a change); without, it creates one, starting from `initial` (Create Scenario). `saving` spins the button.
 */
export function EditScenarioDialog({
  scenario,
  initial,
  open,
  onOpenChange,
  onSave,
  saving,
}: {
  scenario?: Scenario | null
  /** A new scenario's starting name and colour */
  initial?: ScenarioValues
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (values: ScenarioValues) => void
  saving?: boolean
}) {
  const creating = !scenario
  const start = scenario ? { name: scenario.name, color: scenario.color } : (initial ?? { name: '', color: SCENARIO_SWATCHES[0] })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="font-sans">{creating ? 'New Scenario' : 'Edit Scenario'}</DialogTitle>
        </DialogHeader>
        {/* Keyed so each opening starts from the scenario's current name and colour */}
        {open && <EditForm key={scenario?.id ?? 'new'} start={start} creating={creating} onSave={onSave} saving={saving} />}
      </DialogContent>
    </Dialog>
  )
}

function EditForm({
  start,
  creating,
  onSave,
  saving,
}: {
  start: ScenarioValues
  creating: boolean
  onSave: (values: ScenarioValues) => void
  saving?: boolean
}) {
  const { values, change, dirty } = useFormDraft(start, { normalize: (v) => ({ ...v, name: v.name.trim() }) })
  const { name, color } = values
  const setName = (value: string) => change('name', value)
  const setColor = (value: string) => change('color', value)
  const nameId = useId()

  const valid = name.trim() !== '' && HEX_RE.test(resolveColor(color))
  const ready = valid && (creating || dirty)

  // A typed hex matching a swatch selects that swatch; any other complete hex becomes a custom colour.
  const typeHex = (hex: string) => setColor(SCENARIO_SWATCHES.find((s) => resolveColor(s).toUpperCase() === hex) ?? hex)

  return (
    <form
      className="contents"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onSave({ name: name.trim(), color })
      }}
    >
      <DialogBody className="flex flex-col gap-6 pt-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-medium text-foreground">Colour</legend>
          <div className="flex flex-wrap items-center gap-2.5">
            <ColorSwatches colors={SCENARIO_SWATCHES} value={color} onChange={setColor} label="Colour" />
            <HexInput value={resolveColor(color).toUpperCase()} onChange={typeHex} className="w-33.5 max-[25rem]:w-full" />
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <label htmlFor={nameId} className="font-medium">
            Name
          </label>
          <Input id={nameId} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus={creating} />
        </div>
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary" size="xs">
            Close
          </Button>
        </DialogClose>
        <Button type="submit" size="xs" disabled={!ready} loading={saving} loadingText={creating ? 'Creating…' : 'Saving…'}>
          {creating ? 'Create Scenario' : 'Save Changes'}
        </Button>
      </DialogFooter>
    </form>
  )
}
