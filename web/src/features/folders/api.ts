import { api } from '@/lib/api-client'
import { fetchFolders, FOLDER_COLORS, type ApiFolder } from '@/lib/folders'
import type { Folder, FolderType } from './types'

// Folders are the API's, as they are: every asset and debt is in one, so there's no "All Assets" or "All Debts".

// ─── API ──────────────────────────────────────────────────────────────────────

// Folders coloured before the API had a colour field kept it in `icon` as "color:folder-N"; they're read from there
// until they're recoloured.
const ICON_PREFIX = 'color:folder-'
const iconColor = (icon: string | null) =>
  icon?.startsWith(ICON_PREFIX) ? (FOLDER_COLORS[Number(icon.slice(ICON_PREFIX.length)) - 1] ?? null) : null

const fromApi = (f: ApiFolder, position: number): Folder => ({
  ...f,
  icon: null,
  color: f.color || iconColor(f.icon),
  position,
})

export async function listFolders(portfolioId: string, type: FolderType) {
  return (await fetchFolders(portfolioId, type)).map(fromApi)
}

export async function createFolder(portfolioId: string, data: { name: string; folder_type: FolderType; color?: string | null }) {
  const created = await api<ApiFolder>(`/portfolios/${portfolioId}/folders`, {
    method: 'POST',
    body: { name: data.name, folder_type: data.folder_type, color: data.color ?? undefined },
  })
  return fromApi(created, created.position)
}

export async function updateFolder(portfolioId: string, folderId: string, data: { name?: string; color?: string | null }) {
  const updated = await api<ApiFolder>(`/portfolios/${portfolioId}/folders/${folderId}`, {
    method: 'PATCH',
    body: { name: data.name, color: data.color ?? undefined },
  })
  return fromApi(updated, updated.position)
}

/**
 * Deletes the folder, its assets or debts moved to `moveTo` first: the API would leave them in no folder, where no tab
 * shows them. (Null when it has none to move.)
 */
export async function deleteFolder(portfolioId: string, folderId: string, moveTo: string | null, type: FolderType) {
  if (moveTo) {
    const items = `/portfolios/${portfolioId}/${type === 'asset' ? 'assets' : 'debts'}`
    const inFolder = (await api<Array<{ id: string }> | null>(items, { params: { folder_id: folderId } })) ?? []
    for (const { id } of inFolder) await api(`${items}/${id}`, { method: 'PATCH', body: { folder_id: moveTo } })
  }
  await api(`/portfolios/${portfolioId}/folders/${folderId}`, { method: 'DELETE' })
  return null
}

/** `folders` in their new order: every folder of the type. */
export async function reorderFolders(portfolioId: string, folders: Array<{ id: string; position: number }>) {
  await api(`/portfolios/${portfolioId}/folders/reorder`, {
    method: 'PUT',
    body: { folders: folders.map(({ id }, position) => ({ id, position })) },
  })
  return null
}
