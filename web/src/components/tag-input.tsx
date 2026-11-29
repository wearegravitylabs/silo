import { useRef, useState } from 'react'
import { CornerDownLeftIcon, PlusIcon, XIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const MAX_TAG_LENGTH = 30

/** `tags` plus those in `text` (commas separate several); repeats (any case) and any past `max` are dropped. */
export function addTags(tags: string[], text: string, max: number) {
  const next = [...tags]
  for (const raw of text.split(',')) {
    const tag = raw.trim().slice(0, MAX_TAG_LENGTH)
    if (tag && next.length < max && !next.some((t) => t.toLowerCase() === tag.toLowerCase())) next.push(tag)
  }
  return next
}

/**
 * A text field holding tags as chips. Type a tag and press Enter, a comma or Add (it's also added when the field loses
 * focus); × or Backspace removes one. A counter shows how many of `max` are used, and `suggestions` (e.g. tags used
 * elsewhere) add with one click. `text` is what's typed but not yet added, so the caller can keep it on save.
 */
export function TagInput({
  id,
  tags,
  onTagsChange,
  text,
  onTextChange,
  max,
  suggestions = [],
}: {
  id: string
  tags: string[]
  onTagsChange: (tags: string[]) => void
  text: string
  onTextChange: (text: string) => void
  max: number
  suggestions?: string[]
}) {
  const input = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const full = tags.length >= max
  const typed = text.trim()
  const offered = full ? [] : suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase())).slice(0, 6)

  const add = (value = text) => {
    const next = addTags(tags, value, max)
    if (next.length !== tags.length) onTagsChange(next)
    onTextChange('')
  }
  const remove = (tag: string) => {
    onTagsChange(tags.filter((t) => t !== tag))
    input.current?.focus()
  }

  return (
    <div className="flex flex-col gap-2">
      {/* The whole box focuses the text input, like a single field. */}
      <div
        onClick={() => input.current?.focus()}
        className={cn(
          'flex min-h-10 w-full cursor-text flex-wrap items-center gap-1.5 rounded-xl border border-transparent bg-surface py-1.5 pr-2 pl-2.5 transition-colors',
          focused && 'border-primary',
        )}
      >
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex h-7 max-w-full items-center gap-1 rounded-lg border border-border bg-background pr-1 pl-2 text-xs text-foreground"
          >
            <span className="truncate">{tag}</span>
            <button
              type="button"
              aria-label={`Remove ${tag}`}
              onClick={(e) => {
                e.stopPropagation()
                remove(tag)
              }}
              className="flex size-4 items-center justify-center rounded-sm text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <XIcon className="size-3" />
            </button>
          </span>
        ))}
        <input
          ref={input}
          id={id}
          value={text}
          // Stays focusable when full, so Backspace can still remove the last tag.
          readOnly={full}
          onChange={(e) => (e.target.value.includes(',') ? add(e.target.value) : onTextChange(e.target.value))}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false)
            add()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault() // a tag, not a submit
              add()
            } else if (e.key === 'Backspace' && !text && tags.length) onTagsChange(tags.slice(0, -1))
          }}
          placeholder={full ? '' : tags.length ? 'Add another' : 'e.g. Insurance, Paperwork'}
          className="h-7 min-w-24 flex-1 bg-transparent px-1 text-foreground outline-none placeholder:text-subtle"
        />
        {typed && !full ? (
          <button
            type="button"
            // Before the input's blur, which would add it too.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => add()}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-primary px-2 text-xs font-medium text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            Add
            <CornerDownLeftIcon className="size-3" aria-hidden />
          </button>
        ) : (
          <span
            aria-label={`${tags.length} of ${max} tags`}
            className={cn('shrink-0 px-1 text-xs tabular-nums', full ? 'text-foreground' : 'text-subtle')}
          >
            {tags.length}/{max}
          </span>
        )}
      </div>

      {full ? (
        <p className="text-xs leading-5 text-muted-foreground">That’s the most a note can have. Remove one to add another.</p>
      ) : (
        offered.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs leading-5 text-muted-foreground">Used before:</span>
            {offered.map((tag) => (
              <button
                key={tag}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => add(tag)}
                className="inline-flex h-6 items-center gap-0.5 rounded-md border border-dashed border-border px-1.5 text-xs text-muted-foreground outline-none hover:border-primary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <PlusIcon className="size-3" aria-hidden />
                {tag}
              </button>
            ))}
          </div>
        )
      )}
    </div>
  )
}
