import { useState } from 'react'
import { toast } from 'sonner'
import { Callout } from '@/components/callout'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError, getErrorMessage } from '@/lib/api-client'
import { PUBLIC_SECTIONS, type PublicLink, type PublicSection } from '../api'
import { SECTIONS } from '../mock-data'
import { usePublicLink, usePublicLinkMutations } from '../queries'
import { ShareLinkFooter } from './share-link-footer'

const LABEL = Object.fromEntries(SECTIONS.map((s) => [s.key, s.label])) as Record<PublicSection, string>

/**
 * Share modal → Public link: a read-only page anyone with the link can open, no account needed. Pick the sections
 * (never the vault), then Create; changing them makes a new link (the old address stops working). Turn off removes
 * it. Off while the owner has "Viewers must sign up" on in Security.
 */
export function PublicLinkTab({ portfolioId }: { portfolioId: string }) {
  const { data: link, isPending } = usePublicLink(portfolioId)

  if (isPending)
    return (
      <div className="flex flex-col gap-3 p-4">
        <Skeleton className="h-4 w-60" />
        <Skeleton className="h-34 rounded-lg" />
      </div>
    )
  // Keyed so the picked sections start from the link's own each time it changes.
  return <PublicLinkForm key={link?.url ?? 'none'} portfolioId={portfolioId} link={link ?? null} />
}

function PublicLinkForm({ portfolioId, link }: { portfolioId: string; link: PublicLink | null }) {
  const { create, revoke } = usePublicLinkMutations(portfolioId)
  const [sections, setSections] = useState<PublicSection[]>(link?.sections ?? ['dashboard', 'assets', 'debts'])
  const changed = !link || sections.length !== link.sections.length || sections.some((s) => !link.sections.includes(s))
  const disabled = create.error instanceof ApiError && create.error.code === 'PUBLIC_LINKS_DISABLED'

  const save = () =>
    create.mutate(sections, {
      onSuccess: () => toast.success(link ? 'Public link updated. The old link no longer works.' : 'Public link created'),
      onError: (err) =>
        !(err instanceof ApiError && err.code === 'PUBLIC_LINKS_DISABLED') &&
        toast.error(getErrorMessage(err, 'Couldn’t create the link. Try again.')),
    })

  const turnOff = () =>
    revoke.mutate(undefined, {
      onSuccess: () => toast.success('Public link turned off'),
      onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t turn off the link. Try again.')),
    })

  return (
    <>
      <div className="flex min-h-0 flex-col overflow-y-auto px-4 pt-4 pb-4">
        <p>Anyone with this link can see the sections you pick, read-only, without a Silo account</p>

        <span className="mt-4 mb-1 text-eyebrow">Sections</span>
        <div className="flex flex-col">
          {PUBLIC_SECTIONS.map((key) => (
            <label key={key} className="flex h-8.5 cursor-pointer items-center gap-3 text-foreground">
              <Checkbox
                checked={sections.includes(key)}
                onCheckedChange={(on) =>
                  setSections((list) =>
                    on === true ? PUBLIC_SECTIONS.filter((k) => k === key || list.includes(k)) : list.filter((k) => k !== key),
                  )
                }
              />
              {LABEL[key]}
            </label>
          ))}
        </div>

        {disabled && (
          <Callout variant="notice" title="Public links are off" className="mt-3">
            Turn off “Viewers must sign up” in Settings → Security to share a public link
          </Callout>
        )}
      </div>

      <div className="flex h-15 shrink-0 items-center justify-between gap-2 border-t border-border px-4">
        {link ? (
          <button
            type="button"
            onClick={turnOff}
            disabled={revoke.isPending}
            className="rounded-md text-xs font-semibold text-destructive transition-opacity outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
          >
            Turn off link
          </button>
        ) : (
          <span />
        )}
        <Button
          size="xs"
          disabled={sections.length === 0 || !changed}
          loading={create.isPending}
          loadingText={link ? 'Updating…' : 'Creating…'}
          onClick={save}
        >
          {link ? 'Update link' : 'Create link'}
        </Button>
      </div>
      {link && <ShareLinkFooter link={link.url} />}
    </>
  )
}
