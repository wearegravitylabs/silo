import { useState } from 'react'
import { CirclePlusIcon, Trash2Icon, UploadIcon } from 'lucide-react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTable, TableSearch, useTableView, type DataColumn } from '@/components/data-table'
import { DotsIcon } from '@/components/icons'
import { useReadOnly } from '@/components/read-only'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { ruleText, type RuleOptions } from '../constants'
import type { ProjectionRule } from '../types'
import { RuleSentence } from './rule-sentence'

type SortKey = 'rule'
const COLUMNS: DataColumn<SortKey>[] = [{ key: 'rule', label: 'Rule' }]

/**
 * The selected scenario's rules: search, sort, a switch per rule (the header one turns them all on or off), blanks
 * editable in place, ⋯ to delete (after confirming). Export and Add Rule sit at the right of the toolbar. A viewer
 * sees the rules as they are: no switches to flip, blanks to fill, Delete or Add Rule.
 */
export function RulesTable({
  rules,
  currency,
  options,
  onToggle,
  togglingIds = [],
  onChange,
  onDelete,
  onAdd,
  onExport,
}: {
  rules: ProjectionRule[]
  currency: string
  options: RuleOptions
  onToggle: (ids: string[], enabled: boolean) => void
  /** Rules whose on/off is saving: their switches wait (and the all-rules switch while any do) */
  togglingIds?: string[]
  /** Saves a blank; its dialog waits for the promise */
  onChange: (id: string, values: Record<string, string>) => Promise<unknown>
  /** Deletes a rule; the confirm dialog waits for the promise */
  onDelete: (id: string) => Promise<unknown>
  onAdd: () => void
  onExport: () => void
}) {
  const [search, setSearch] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  const [removing, setRemoving] = useState(false)
  const readOnly = useReadOnly()
  const text = (r: ProjectionRule) => ruleText(r, currency, options).toLowerCase()
  const q = search.trim().toLowerCase()
  const view = useTableView(
    rules.filter((r) => !q || text(r).includes(q)),
    { rule: text },
  )
  const allOn = rules.length > 0 && rules.every((r) => r.enabled)

  return (
    <>
      <DataTable
        label="Rules"
        columns={COLUMNS}
        view={view}
        toolbarClassName="py-6"
        toolbarStart={<TableSearch value={search} onChange={view.firstPage(setSearch)} label="Search rules" />}
        toolbarEnd={
          <div className="flex items-center gap-2 max-md:ml-auto">
            <Button variant="secondary" size="xs" onClick={onExport}>
              <UploadIcon className="size-3.5 text-muted-foreground" aria-hidden />
              Export
            </Button>
            {!readOnly && (
              <Button size="xs" onClick={onAdd}>
                <CirclePlusIcon className="size-3.5" aria-hidden />
                Add Rule
              </Button>
            )}
          </div>
        }
        selectHeader={
          <Switch
            checked={allOn}
            onCheckedChange={(on) =>
              onToggle(
                rules.map((r) => r.id),
                on,
              )
            }
            disabled={readOnly || rules.length === 0 || togglingIds.length > 0}
            aria-label="Turn all rules on or off"
          />
        }
        skeleton={null}
        empty={
          view.rows.length > 0
            ? null
            : rules.length === 0
              ? {
                  title: 'No Rule Yet',
                  body: readOnly ? 'Once a rule is added, it will appear here' : 'Once you create a rule, it will appear here',
                }
              : { title: 'No result found', body: 'We couldn’t find any result based on the search' }
        }
        footer={rules.length > 10}
      >
        {view.rows.map((rule) => (
          <RuleRow
            key={rule.id}
            rule={rule}
            label={ruleText(rule, currency, options)}
            currency={currency}
            options={options}
            readOnly={readOnly}
            toggling={togglingIds.includes(rule.id)}
            onToggle={(on) => onToggle([rule.id], on)}
            onChange={(values) => onChange(rule.id, values)}
            onDelete={() => setDeleting(rule.id)}
          />
        ))}
      </DataTable>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(open) => !open && !removing && setDeleting(null)}
        title="Delete Rule"
        cancelLabel="Close"
        confirmLabel="Delete Rule"
        pending={removing}
        onConfirm={async () => {
          if (!deleting || removing) return
          setRemoving(true)
          try {
            await onDelete(deleting)
            setDeleting(null)
          } catch {
            // stays open; the caller has said what went wrong
          } finally {
            setRemoving(false)
          }
        }}
      >
        You’re about to delete this rule from your projection. This action cannot be undone
      </ConfirmDialog>
    </>
  )
}

/** 56px row: switch, the rule as a sentence (its blanks edit in place), ⋯ Delete Rule. Off rules fade. `readOnly`: just shown. */
function RuleRow({
  rule,
  label,
  currency,
  options,
  readOnly,
  toggling,
  onToggle,
  onChange,
  onDelete,
}: {
  rule: ProjectionRule
  label: string
  currency: string
  options: RuleOptions
  readOnly?: boolean
  toggling?: boolean
  onToggle: (on: boolean) => void
  onChange: (values: Record<string, string>) => Promise<unknown>
  onDelete: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <tr className="h-14" data-active={menuOpen || undefined}>
      <td className="pl-3 md:pl-4">
        <Switch
          checked={rule.enabled}
          onCheckedChange={onToggle}
          disabled={readOnly || toggling}
          aria-busy={toggling || undefined}
          aria-label={`${label}: ${rule.enabled ? 'on' : 'off'}`}
        />
      </td>
      <td className={cn('py-3 text-foreground transition-opacity', !rule.enabled && 'opacity-50')}>
        <RuleSentence
          template={rule.template}
          values={rule.values}
          onChange={readOnly ? undefined : onChange}
          currency={currency}
          options={options}
        />
      </td>
      <td className="pr-3 text-right md:pr-4">
        {!readOnly && (
          <DropdownMenu onOpenChange={setMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" aria-label={`${label} options`}>
                <DotsIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onDelete}>
                <Trash2Icon className="size-4" />
                Delete Rule
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </td>
    </tr>
  )
}
