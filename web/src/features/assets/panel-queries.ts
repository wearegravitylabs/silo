import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useDocumentUploads } from '@/hooks/use-document-uploads'
import type { ChartPeriod } from '@/lib/periods'
import {
  addAssetHistory,
  deleteAssetDocument,
  deleteAssetNote,
  deleteAssetRule,
  getAssetChart,
  getAssetStats,
  listAssetDocuments,
  listAssetHistory,
  listAssetNotes,
  listAssetRules,
  saveAssetNote,
  saveAssetRule,
  toggleAssetRule,
  updateAsset,
  updateAssetPrice,
  uploadAssetDocument,
} from './panel-api'
import { assetKeys } from './queries'
import type { AddAssetHistoryInput, AssetNoteInput, AssetRuleInput, Investability, UpdateAssetPriceInput } from './types'

// The detail panel's queries. Every key sits under the portfolio's asset key, and every change refetches all of
// them: history moves the table, the header total and the panel together.

const panelKey = (portfolioId: string, assetId: string, part: string, ...rest: string[]) =>
  [...assetKeys.all(portfolioId), 'panel', assetId, part, ...rest] as const

const useRefetchAssets = (portfolioId: string) => {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: assetKeys.all(portfolioId) })
}

export const useAssetHistory = (portfolioId: string, assetId: string) =>
  useQuery({ queryKey: panelKey(portfolioId, assetId, 'history'), queryFn: () => listAssetHistory(portfolioId, assetId) })

export const useAssetStats = (portfolioId: string, assetId: string) =>
  useQuery({ queryKey: panelKey(portfolioId, assetId, 'stats'), queryFn: () => getAssetStats(portfolioId, assetId) })

/** Keeps the last period's line on screen while the next loads. */
export const useAssetChart = (portfolioId: string, assetId: string, period: ChartPeriod) =>
  useQuery({
    queryKey: panelKey(portfolioId, assetId, 'chart', period),
    queryFn: () => getAssetChart(portfolioId, assetId, period),
    placeholderData: keepPreviousData,
  })

export const useAddAssetHistory = (portfolioId: string, assetId: string) =>
  useMutation({
    mutationFn: (input: AddAssetHistoryInput) => addAssetHistory(portfolioId, assetId, input),
    onSuccess: useRefetchAssets(portfolioId),
  })

/** A new price for an asset valued in money. */
export const useUpdateAssetPrice = (portfolioId: string, assetId: string) =>
  useMutation({
    mutationFn: (input: UpdateAssetPriceInput) => updateAssetPrice(portfolioId, assetId, input),
    onSuccess: useRefetchAssets(portfolioId),
  })

/** Investable or not, and the share you own. */
export const useUpdateAsset = (portfolioId: string, assetId: string) =>
  useMutation({
    mutationFn: (patch: { investability?: Investability; ownership_pct?: number }) => updateAsset(portfolioId, assetId, patch),
    onSuccess: useRefetchAssets(portfolioId),
  })

export const useAssetRules = (portfolioId: string, assetId: string) =>
  useQuery({ queryKey: panelKey(portfolioId, assetId, 'rules'), queryFn: () => listAssetRules(portfolioId, assetId) })

export const useAssetRuleMutations = (portfolioId: string) => {
  const onSuccess = useRefetchAssets(portfolioId)
  return {
    save: useMutation({
      mutationFn: ({ assetId, ...input }: AssetRuleInput & { assetId: string; ruleId?: string }) =>
        saveAssetRule(portfolioId, assetId, input),
      onSuccess,
    }),
    toggle: useMutation({ mutationFn: (ruleId: string) => toggleAssetRule(portfolioId, ruleId), onSuccess }),
    remove: useMutation({ mutationFn: (ruleId: string) => deleteAssetRule(portfolioId, ruleId), onSuccess }),
  }
}

export const useAssetNotes = (portfolioId: string, assetId: string) =>
  useQuery({ queryKey: panelKey(portfolioId, assetId, 'notes'), queryFn: () => listAssetNotes(portfolioId, assetId) })

export const useAssetNoteMutations = (portfolioId: string, assetId: string) => {
  const onSuccess = useRefetchAssets(portfolioId)
  return {
    save: useMutation({
      mutationFn: (input: AssetNoteInput & { noteId?: string }) => saveAssetNote(portfolioId, assetId, input),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: (noteId: string) => deleteAssetNote(portfolioId, assetId, noteId), onSuccess }),
  }
}

export const useAssetDocuments = (portfolioId: string, assetId: string) =>
  useQuery({ queryKey: panelKey(portfolioId, assetId, 'documents'), queryFn: () => listAssetDocuments(portfolioId, assetId) })

/** Uploads with progress (listed until done; cancel aborts one), and delete. */
export const useAssetDocumentMutations = (portfolioId: string, assetId: string) => {
  const refetch = useRefetchAssets(portfolioId)
  return {
    ...useDocumentUploads((file, onProgress, signal) => uploadAssetDocument(portfolioId, assetId, file, onProgress, signal), refetch),
    remove: useMutation({ mutationFn: (docId: string) => deleteAssetDocument(portfolioId, assetId, docId), onSuccess: refetch }),
  }
}
