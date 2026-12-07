import { useRef, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useReadOnly } from '@/components/read-only'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useVaultDocumentMutations,
  useVaultDocuments,
  useVaultStatus,
  VaultHeader,
  VaultSetupDialog,
  VaultTable,
  VaultUnlock,
  vaultDocumentsQuery,
  vaultStatusQuery,
} from '@/features/vault'
import { VaultSettingsDialog } from './-components/vault-settings-dialog'

export const Route = createFileRoute('/portfolio/$portfolioId/vault')({
  // The documents load only once the vault is open (no password yet, or unlocked), never behind the lock screen.
  loader: async ({ context: { queryClient }, params: { portfolioId } }) => {
    const status = await queryClient.query({ ...vaultStatusQuery(portfolioId), staleTime: 'static' })
    if (!status.has_password || status.unlocked) await queryClient.query({ ...vaultDocumentsQuery(portfolioId), staleTime: 'static' })
  },
  pendingComponent: VaultSkeleton,
  component: VaultPage,
})

/**
 * Vault: locked until the password is re-entered; otherwise the document table. A vault without a password
 * opens the setup (intro → create password) on arrival, and again from Upload Document. A viewer can only open and
 * download: no setup, Settings, Upload or Delete. Settings opens this vault's password and the auto-lock time.
 */
function VaultPage() {
  const { portfolioId } = Route.useParams()
  const status = useVaultStatus(portfolioId)
  const open = !status.has_password || status.unlocked
  const { data: documents = [], isPending } = useVaultDocuments(portfolioId, open)
  const { uploads, upload, cancel } = useVaultDocumentMutations(portfolioId)
  const readOnly = useReadOnly()
  const [setupOpen, setSetupOpen] = useState(!status.has_password && !readOnly)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  if (!open) return <VaultUnlock portfolioId={portfolioId} />

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <VaultHeader
        count={documents.length}
        onSettings={readOnly ? undefined : () => setSettingsOpen(true)}
        onUpload={readOnly ? undefined : () => (status.has_password ? fileInput.current?.click() : setSetupOpen(true))}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          Array.from(e.target.files ?? []).forEach(upload)
          e.target.value = ''
        }}
      />
      <VaultTable portfolioId={portfolioId} documents={documents} loading={isPending} uploads={uploads} onCancelUpload={cancel} />
      <VaultSetupDialog portfolioId={portfolioId} open={setupOpen} onOpenChange={setSetupOpen} />
      <VaultSettingsDialog portfolioId={portfolioId} open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}

/** Header, toolbar and table outline while the vault loads. */
function VaultSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col" role="status" aria-label="Loading vault">
      <div className="flex items-center justify-between gap-3 px-4 pt-5 md:px-10">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-2.5 w-10" />
          <Skeleton className="h-6 w-28" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-7 w-22 rounded-md" />
          <Skeleton className="h-7 w-36 rounded-md" />
        </div>
      </div>
      <div className="mx-4 mb-6 flex min-h-0 flex-1 flex-col md:mx-10 md:mb-10">
        <div className="flex flex-wrap justify-between gap-2 py-6">
          <Skeleton className="h-7 w-32 rounded-md" />
          <Skeleton className="h-8 w-full rounded-lg md:w-100" />
        </div>
        <Skeleton className="flex-1 rounded-2xl" />
      </div>
    </div>
  )
}
