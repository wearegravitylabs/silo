import { useState } from 'react'
import { FolderChoiceList, type FolderChoice } from '@/components/folder-choice-list'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Move Folders (an asset or a debt): "Folders (n)" with an Add Folder card, then a card per folder, the item's own
 * ticked. Save Changes once another is picked. `selectedId` preselects a folder instead (e.g. one just made with Add
 * Folder).
 */
export function MoveFolderDialog({
  itemId,
  noun,
  currentId,
  selectedId,
  folders,
  counts,
  open,
  onOpenChange,
  pending,
  onMove,
  onAddFolder,
}: {
  /** The item being moved; kept while the dialog closes */
  itemId: string | null
  /** Singular item name for the folder counts ("Asset", "Debt") */
  noun: string
  /** The folder it's filed in; null when it's in none (its folder was deleted) */
  currentId: string | null
  selectedId?: string | null
  folders: FolderChoice[]
  counts?: Record<string, number>
  open: boolean
  onOpenChange: (open: boolean) => void
  pending?: boolean
  onMove: (folderId: string) => void
  onAddFolder?: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {/* Remounted per item (and per preselected folder), so the pick starts over */}
        <MoveBody
          key={`${itemId}:${selectedId ?? ''}`}
          currentId={currentId}
          initialId={selectedId ?? currentId}
          folders={folders}
          counts={counts}
          noun={noun}
          pending={pending}
          onMove={onMove}
          onAddFolder={onAddFolder}
        />
      </DialogContent>
    </Dialog>
  )
}

function MoveBody({
  currentId,
  initialId,
  folders,
  counts,
  noun,
  pending,
  onMove,
  onAddFolder,
}: {
  currentId: string | null
  initialId: string | null
  noun: string
  folders: FolderChoice[]
  counts?: Record<string, number>
  pending?: boolean
  onMove: (folderId: string) => void
  onAddFolder?: () => void
}) {
  const [picked, setPicked] = useState(initialId)
  return (
    <>
      <DialogHeader>
        <DialogTitle className="font-sans">Folders ({folders.length})</DialogTitle>
      </DialogHeader>
      <DialogBody>
        <FolderChoiceList
          folders={folders}
          value={picked}
          onChange={setPicked}
          counts={counts}
          noun={noun}
          onAdd={onAddFolder}
          label="Move to folder"
        />
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary" size="xs">
            Close
          </Button>
        </DialogClose>
        <Button
          size="xs"
          disabled={!picked || picked === currentId}
          loading={pending}
          loadingText="Saving…"
          onClick={() => picked && onMove(picked)}
        >
          Save Changes
        </Button>
      </DialogFooter>
    </>
  )
}
