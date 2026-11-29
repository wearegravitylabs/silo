import { useState } from 'react'
import { FormField } from '@/components/form-field'
import { addTags, TagInput } from '@/components/tag-input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useFormDraft } from '@/hooks/use-form-draft'

export interface NoteValues {
  title: string
  content: string
  tags: string[]
}

const MAX_TAGS = 4

/**
 * Add or edit a note: title, body and up to 4 tags (see TagInput; `tagSuggestions` are offered with one click). Pass
 * `note` to edit — Save Changes needs a change. The form resets each time it opens; `onSave` gets the trimmed values
 * (with any tag still being typed) — close the dialog from the caller once it's saved.
 */
export function NoteDialog({
  note,
  open,
  onOpenChange,
  onSave,
  saving,
  tagSuggestions,
}: {
  note: (NoteValues & { id: string }) | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (values: NoteValues) => void
  saving?: boolean
  tagSuggestions?: string[]
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined}>
        {open && <NoteForm note={note} onSave={onSave} saving={saving} tagSuggestions={tagSuggestions} />}
      </DialogContent>
    </Dialog>
  )
}

function NoteForm({
  note,
  onSave,
  saving,
  tagSuggestions,
}: {
  note: NoteValues | null
  onSave: (values: NoteValues) => void
  saving?: boolean
  tagSuggestions?: string[]
}) {
  const draft = useFormDraft<NoteValues>(note && { title: note.title, content: note.content, tags: note.tags }, {
    initial: { title: '', content: '', tags: [] },
    normalize: (v) => ({ ...v, title: v.title.trim(), content: v.content.trim() }),
  })
  const { title, content, tags } = draft.values
  const [tagText, setTagText] = useState('')

  // A tag typed but not yet added counts too, so it isn't lost on save.
  const values = { title: title.trim(), content: content.trim(), tags: addTags(tags, tagText, MAX_TAGS) }
  const valid = !!values.content && (draft.dirty || values.tags.length !== tags.length)

  const submit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (valid) onSave(values)
  }

  return (
    <form onSubmit={submit} className="contents">
      <DialogHeader>
        <DialogTitle className="font-sans">{note ? 'Edit Note' : 'Add Note'}</DialogTitle>
      </DialogHeader>
      <DialogBody className="flex flex-col gap-4">
        <FormField label="Title" htmlFor="note-title">
          <Input
            id="note-title"
            autoFocus
            value={title}
            onChange={(e) => draft.change('title', e.target.value)}
            placeholder="Enter title"
            className="border-transparent"
          />
        </FormField>
        <FormField label="Body" htmlFor="note-content" required>
          <textarea
            id="note-content"
            value={content}
            onChange={(e) => draft.change('content', e.target.value)}
            placeholder="Enter body"
            className="h-30 w-full resize-none rounded-xl border border-transparent bg-surface px-4 py-2.5 leading-5.5 outline-none placeholder:text-subtle focus:border-primary"
          />
        </FormField>
        <FormField
          label={
            <>
              Tags <span className="font-normal text-muted-foreground">(optional, up to {MAX_TAGS})</span>
            </>
          }
          htmlFor="note-tags"
        >
          <TagInput
            id="note-tags"
            tags={tags}
            onTagsChange={(value) => draft.change('tags', value)}
            text={tagText}
            onTextChange={setTagText}
            max={MAX_TAGS}
            suggestions={tagSuggestions}
          />
        </FormField>
      </DialogBody>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary" size="xs">
            Close
          </Button>
        </DialogClose>
        <Button type="submit" size="xs" disabled={!valid} loading={saving} loadingText="Saving…">
          {note ? 'Save Changes' : 'Add Note'}
        </Button>
      </DialogFooter>
    </form>
  )
}
