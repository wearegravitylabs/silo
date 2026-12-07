import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'

export interface ExportFormat {
  value: string
  label: string
}

const DEFAULT_FORMATS: ExportFormat[] = [
  { value: 'xlsx', label: 'Excel' },
  { value: 'csv', label: 'CSV' },
]

/** What the API exports assets and debts as. */
export const CSV_ONLY: ExportFormat[] = [{ value: 'csv', label: 'CSV' }]

/**
 * "Export …" modal: choose a file format, then Export or Close. When `onExport` returns a promise (a real download) the
 * button spins and the dialog closes once it resolves, staying open if it fails (the caller says why); otherwise it
 * closes at once.
 */
export function ExportDialog({
  title,
  open,
  onOpenChange,
  formats = DEFAULT_FORMATS,
  defaultFormat = formats[0]?.value,
  onExport,
}: {
  title: string
  open: boolean
  onOpenChange: (open: boolean) => void
  formats?: ExportFormat[]
  defaultFormat?: string
  onExport?: (format: string) => Promise<unknown> | void
}) {
  const [format, setFormat] = useState(defaultFormat)
  const [exporting, setExporting] = useState(false)
  const exportFile = async () => {
    if (!format || exporting) return
    setExporting(true)
    try {
      await onExport?.(format)
      onOpenChange(false)
    } catch {
      // stays open; the caller has said what went wrong
    } finally {
      setExporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="font-sans">{title}</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col pb-5">
          <p id="export-type" className="font-medium text-foreground">
            Export Type
          </p>
          <p className="mt-1 text-xs leading-5">Choose the file format</p>
          <RadioGroup value={format} onValueChange={setFormat} aria-labelledby="export-type" className="mt-3 grid grid-cols-2 gap-3">
            {formats.map((f) => (
              <label key={f.value} className="flex cursor-pointer items-center gap-2 text-foreground">
                <RadioGroupItem value={f.value} />
                {f.label}
              </label>
            ))}
          </RadioGroup>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary" size="xs" disabled={exporting}>
              Close
            </Button>
          </DialogClose>
          <Button size="xs" disabled={!format} loading={exporting} loadingText="Exporting…" onClick={() => void exportFile()}>
            Export
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
