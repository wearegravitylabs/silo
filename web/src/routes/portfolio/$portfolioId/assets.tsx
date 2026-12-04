import { useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { toast } from 'sonner'
import { CSV_ONLY, ExportDialog } from '@/components/export-dialog'
import { MoveFolderDialog } from '@/components/move-folder-dialog'
import { useReadOnly } from '@/components/read-only'
import { toastDone } from '@/components/ui/sonner'
import {
  AssetPanel,
  AssetsOverview,
  assetsOverviewQuery,
  assetsQuery,
  AssetsSummaryHeader,
  AssetTable,
  CreateAssetSheet,
  DeleteAssetDialog,
  useAsset,
  useAssetFolderCounts,
  useAssetMutations,
  useAssets,
  useAssetsOverview,
  type AssetItem,
  useExportAssets,
} from '@/features/assets'
import { useMe } from '@/features/account'
import { FolderFormDialog, foldersQuery, FolderTabs, useFolderMutations, useFolders } from '@/features/folders'
import { usePortfolio } from '@/features/portfolios'
import { useAskSiloAi } from '@/features/silo-ai'
import { getErrorMessage } from '@/lib/api-client'
import { folderColor } from '@/lib/folders'
import { AssetsSkeleton } from './-components/assets-skeleton'

interface AssetsSearch {
  /** Selected folder tab; defaults to the first folder */
  folder?: string
  /** Open the Create Asset sheet (e.g. from the dashboard's quick actions); with no folder yet, Create Folder first */
  create?: boolean
  /** With `create`: the asset type to start on (e.g. `crypto_ticker`) */
  type?: string
}

export const Route = createFileRoute('/portfolio/$portfolioId/assets')({
  validateSearch: (search: Record<string, unknown>): AssetsSearch => ({
    ...(typeof search.folder === 'string' && { folder: search.folder }),
    ...(search.create === true && { create: true }),
    ...(search.create === true && typeof search.type === 'string' && { type: search.type }),
  }),
  // Like debts: search is read from location (not loaderDeps) so switching folders keeps the page.
  loader: async ({ context: { queryClient }, params: { portfolioId }, location }) => {
    const [folders] = await Promise.all([
      queryClient.query({ ...foldersQuery(portfolioId, 'asset'), staleTime: 'static' }),
      queryClient.query({ ...assetsOverviewQuery(portfolioId), staleTime: 'static' }),
    ])
    const { folder } = location.search as AssetsSearch
    await queryClient.query({ ...assetsQuery(portfolioId, folder ?? folders[0]?.id ?? null), staleTime: 'static' })
  },
  pendingComponent: () => (
    <AssetsShell>
      <AssetsSkeleton />
    </AssetsShell>
  ),
  component: AssetsPage,
})

/** The page scrolls as a whole when the header, folder card and table don't fit; otherwise the table scrolls. */
function AssetsShell({ children }: { children: React.ReactNode }) {
  return <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
}

/**
 * Folder tabs (folders feature) drive which assets (assets feature) are shown and summarised. Every asset is in a
 * folder, so with none yet, Create Asset asks for one first and then adds the asset to it.
 */
function AssetsPage() {
  const { portfolioId } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const portfolio = usePortfolio(portfolioId)
  const folders = useFolders(portfolioId, 'asset')
  const { currency, total } = useAssetsOverview(portfolioId)
  const { data: me } = useMe()
  const { move, remove } = useAssetMutations(portfolioId)
  const { create: createFolder } = useFolderMutations(portfolioId, 'asset')
  const counts = useAssetFolderCounts(portfolioId)
  const ask = useAskSiloAi()
  // A viewer can't create, move or delete (the components leave those out), nor organize folders.
  const readOnly = useReadOnly()
  const [exporting, setExporting] = useState(false)
  const exportFile = useExportAssets(portfolioId)
  // Kept while the dialogs close. `picked`: a folder made from the Move dialog's Add Folder, preselected there.
  const [deleting, setDeleting] = useState<{ asset: AssetItem; open: boolean } | null>(null)
  const [moving, setMoving] = useState<{ asset: AssetItem; open: boolean; picked?: string } | null>(null)
  const [addingFolder, setAddingFolder] = useState(false)
  // The viewed asset outlives `open` so the panel can animate closed; `n` gives each opening a fresh panel.
  const [panel, setPanel] = useState<{ id: string; open: boolean; n: number } | null>(null)
  const { data: viewed } = useAsset(portfolioId, panel?.id ?? null)
  const coloredFolders = folders.map((f, i) => ({ ...f, color: folderColor(f, i) }))

  const folder = folders.find((f) => f.id === search.folder) ?? folders[0]
  const folderId = folder?.id ?? null
  const { data: assets = [], isPending, isPlaceholderData } = useAssets(portfolioId, folderId)
  const setSearch = (patch: Partial<AssetsSearch>) => navigate({ search: (s) => ({ ...s, ...patch }), replace: true })
  const setFolder = (id: string) => setSearch({ folder: id })
  const setCreating = (create: boolean) => setSearch(create ? { create } : { create: undefined, type: undefined })
  // ?create (e.g. from the dashboard) does nothing for a viewer.
  const creating = !!search.create && !readOnly

  const moveAsset = (to: string) =>
    moving &&
    move.mutate(
      { id: moving.asset.id, folderId: to },
      {
        onSuccess: () => {
          setMoving((m) => m && { ...m, open: false })
          toast.success('Asset has been moved to a different folder successfully!')
        },
        onError: () => toast.error('Couldn’t move this asset. Try again.'),
      },
    )

  // Create Asset with no folder yet: the new folder is selected, which opens the sheet on it.
  const addFirstFolder = (values: { name: string; color: string }) =>
    createFolder.mutate(values, {
      onSuccess: (folder) => {
        setFolder(folder.id)
        toast.success('Folder has been created successfully!')
      },
      onError: () => toast.error('Couldn’t create the folder. Try again.'),
    })

  const addFolder = (values: { name: string; color: string }) =>
    createFolder.mutate(values, {
      onSuccess: (folder) => {
        setAddingFolder(false)
        setMoving((m) => m && { ...m, picked: folder.id })
        toast.success('Folder has been created successfully!')
      },
      onError: () => toast.error('Couldn’t create the folder. Try again.'),
    })

  const confirmDelete = () =>
    deleting &&
    remove.mutate(deleting.asset.id, {
      onSuccess: () => {
        setDeleting((d) => d && { ...d, open: false })
        setPanel((p) => (p && p.id === deleting.asset.id ? { ...p, open: false } : p))
        toastDone('Asset has been deleted successfully!')
      },
      onError: () => toast.error('Couldn’t delete this asset. Try again.'),
    })

  return (
    <AssetsShell>
      <AssetsSummaryHeader portfolioId={portfolioId} onExport={() => setExporting(true)} onCreate={() => setCreating(true)} />
      <FolderTabs
        folders={folders}
        selectedId={folderId}
        onSelect={setFolder}
        portfolioId={portfolioId}
        folderType="asset"
        onOrganize={readOnly ? undefined : () => ask('Organize my assets into folders')}
        counts={counts}
      >
        <AssetsOverview folderName={folder?.name ?? 'Assets'} assets={assets} currency={currency} loading={isPending} />
      </FolderTabs>
      {/* Keyed by folder so filters, search and selection start fresh in each folder. */}
      <AssetTable
        key={folderId}
        assets={assets}
        loading={isPending}
        dimmed={isPlaceholderData}
        noneMessage={folderId ? undefined : { title: 'No Folders Yet', body: 'Create a folder, then add your assets to it' }}
        className="min-h-120"
        onView={(asset) => setPanel((p) => ({ id: asset.id, open: true, n: (p?.n ?? 0) + 1 }))}
        onMove={(asset) => setMoving({ asset, open: true })}
        onDelete={(asset) => setDeleting({ asset, open: true })}
      />

      {panel && viewed && (
        <AssetPanel
          key={panel.n}
          asset={viewed}
          portfolioId={portfolioId}
          folder={coloredFolders.find((f) => f.id === viewed.folder_id)}
          owner={{ name: me ? `${me.first_name} ${me.last_name}`.trim() : 'You', avatar_url: me?.avatar_url ?? null }}
          portfolioTotal={total}
          open={panel.open}
          onOpenChange={(open) => setPanel((p) => p && { ...p, open })}
          onMove={() => setMoving({ asset: viewed, open: true })}
          onDelete={() => setDeleting({ asset: viewed, open: true })}
        />
      )}
      <DeleteAssetDialog
        open={!!deleting?.open}
        onOpenChange={(open) => setDeleting((d) => d && { ...d, open })}
        assetName={deleting?.asset.name ?? ''}
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
      <MoveFolderDialog
        itemId={moving?.asset.id ?? null}
        noun="Asset"
        currentId={moving?.asset.folder_id ?? null}
        selectedId={moving?.picked}
        folders={coloredFolders}
        counts={counts}
        open={!!moving?.open}
        onOpenChange={(open) => setMoving((m) => m && { ...m, open })}
        pending={move.isPending}
        onMove={moveAsset}
        onAddFolder={() => setAddingFolder(true)}
      />
      {/* Add Folder from the Move dialog opens over it */}
      <FolderFormDialog open={addingFolder} onOpenChange={setAddingFolder} onSave={addFolder} saving={createFolder.isPending} />
      <FolderFormDialog
        hint="Assets are kept in folders. Create one for this asset first."
        open={creating && !folderId}
        onOpenChange={setCreating}
        onSave={addFirstFolder}
        saving={createFolder.isPending}
      />
      <CreateAssetSheet
        portfolioId={portfolioId}
        folderId={folderId}
        defaultCurrency={portfolio.base_currency}
        open={creating && !!folderId}
        onOpenChange={setCreating}
        defaultType={search.type}
        onCreated={() => toast.success('Asset has been created successfully!')}
      />
      <ExportDialog
        title="Export Asset"
        formats={CSV_ONLY}
        open={exporting}
        onOpenChange={setExporting}
        onExport={() =>
          exportFile.mutateAsync().then(
            () => toast.success('Your assets have been downloaded'),
            (error) => {
              toast.error(getErrorMessage(error, 'Couldn’t export your assets. Try again.'))
              throw error // keeps the dialog open
            },
          )
        }
      />
    </AssetsShell>
  )
}
