import { api, ApiError, uploadWithProgress } from '@/lib/api-client'
import {
  createRule,
  deleteRule,
  listRules,
  noteBody,
  noteTags,
  ruleDays,
  toggleRule,
  updateRule,
  getRule,
  type ApiDocument,
  type ApiNote,
  type ApiRule,
} from '@/lib/item-api'
import { periodDays, type ChartPeriod } from '@/lib/periods'
import { toAssetItem, type ApiAsset } from './api'
import type {
  AddAssetHistoryInput,
  AssetDocument,
  AssetHistoryEntry,
  AssetNote,
  AssetNoteInput,
  AssetRule,
  AssetRuleInput,
  AssetStats,
  Investability,
  UpdateAssetPriceInput,
} from './types'

// ─── API ──────────────────────────────────────────────────────────────────────
// The panel shows money in the portfolio's currency, owned share only, like the table; the API gives each figure that
// way (its *_converted fields) and takes a typed value that way too (owned_value). (Rules, notes and documents: see
// lib/item-api.)

interface ApiLot {
  quantity: number
  acquisition_price: number | null
  acquisition_date: string
  created_at: string
  id: string
}

interface ApiAssetDetail extends ApiAsset {
  currency: string
  current_price: number
  exchange_rate: number
  lots?: ApiLot[]
}

interface ApiValuePoint {
  id: string
  recorded_at: string
  /** The owned share then, in `converted_currency` */
  owned_value_converted: number
  converted_currency: string
  /** The move from the record before; null for the first */
  change_amount: number | null
}

const base = (portfolioId: string, assetId: string) => `/portfolios/${portfolioId}/assets/${assetId}`
const getDetail = (portfolioId: string, assetId: string) => api<ApiAssetDetail>(base(portfolioId, assetId))

const heldInUnits = (a: ApiAssetDetail) => toAssetItem(a).total_quantity != null

/** The API's value records since `from`, oldest first. */
const valueHistory = async (portfolioId: string, assetId: string, from: Date) =>
  [
    ...((await api<ApiValuePoint[] | null>(`${base(portfolioId, assetId)}/value-history`, { params: { from: from.toISOString() } })) ?? []),
  ].sort((x, y) => x.recorded_at.localeCompare(y.recorded_at))

/**
 * What the API records, as it gives it: each purchase (ticker assets: units and the price paid, in the asset's own
 * currency) or each recorded value (the rest: the owned share, in the portfolio's currency). Oldest first.
 */
async function apiHistory(portfolioId: string, assetId: string): Promise<AssetHistoryEntry[]> {
  const a = await getDetail(portfolioId, assetId)
  const entry = (id: string, date: string, created_at: string, rest: Partial<AssetHistoryEntry>): AssetHistoryEntry => ({
    id,
    asset_id: assetId,
    date: date.slice(0, 10),
    kind: 'price',
    quantity: null,
    amount: null,
    price: null,
    previous: null,
    currency: a.currency,
    created_at,
    ...rest,
  })
  if (heldInUnits(a))
    return [...(a.lots ?? [])]
      .sort((x, y) => x.acquisition_date.localeCompare(y.acquisition_date))
      .map((l) => entry(l.id, l.acquisition_date, l.created_at, { kind: 'add', quantity: l.quantity, price: l.acquisition_price }))
  const points = await valueHistory(portfolioId, assetId, new Date(0))
  return points.map((p, i) =>
    entry(p.id, p.recorded_at, p.recorded_at, {
      amount: p.owned_value_converted,
      previous: i ? points[i - 1].owned_value_converted : null,
      change: p.change_amount,
      currency: p.converted_currency,
    }),
  )
}

/** Sets the owned share's value (in the portfolio's currency) as of `date` (YYYY-MM-DD); the API works out the price. */
const setOwnedValue = (portfolioId: string, assetId: string, value: number, date: string) =>
  api<ApiAsset>(base(portfolioId, assetId), { method: 'PATCH', body: { owned_value: value, price_date: date } })

const toRule = (r: ApiRule): AssetRule => ({
  id: r.id,
  asset_id: r.target_id,
  action: r.action,
  amount: r.units ?? r.amount,
  frequency: r.frequency,
  ...ruleDays(r),
  is_active: r.is_active,
  created_at: r.created_at,
})

const toNote = (n: ApiNote & { asset_id: string }): AssetNote => ({
  id: n.id,
  asset_id: n.asset_id,
  title: n.title,
  content: n.content,
  tags: noteTags(n),
  created_at: n.created_at,
})

const toDocument = ({ id, asset_id, file_name, file_size, uploaded_at }: ApiDocument & { asset_id: string }): AssetDocument => ({
  id,
  asset_id,
  file_name,
  file_size,
  uploaded_at,
})

// ─── Exports ──────────────────────────────────────────────────────────────────

/** Newest first, as the History tab lists them. */
export const listAssetHistory = async (portfolioId: string, assetId: string) => {
  return (await apiHistory(portfolioId, assetId)).reverse()
}

/** What's invested and the gain, in the portfolio's currency; null when the API has none (no purchase has a price). */
export const getAssetStats = async (portfolioId: string, assetId: string): Promise<AssetStats | null> => {
  const { invested, gain, gain_pct } = await getDetail(portfolioId, assetId)
  return invested == null || gain == null || gain_pct == null ? null : { invested, gain, gain_pct }
}

/**
 * Adds or removes units (ticker assets: a purchase, or a sale, on that date) or adds/removes an amount of money (the
 * rest: a new value on that date).
 */
export const addAssetHistory = async (portfolioId: string, assetId: string, input: AddAssetHistoryInput) => {
  const a = await getDetail(portfolioId, assetId)
  if (!heldInUnits(a)) {
    const value = toAssetItem(a).owned_value_converted
    if (input.kind === 'remove' && input.value > value) throw new Error('You can’t remove more than you hold')
    return setOwnedValue(portfolioId, assetId, value + (input.kind === 'add' ? input.value : -input.value), input.date)
  }
  if (input.kind === 'remove') {
    // A listed stock sells at that day's market price; anything else at its current price.
    const price = a.asset_type === 'stock_ticker' ? undefined : a.current_price
    return api(`${base(portfolioId, assetId)}/sell`, { method: 'POST', body: { quantity: input.value, date: input.date, price } })
  }
  // A listed stock is priced on the date by the API; otherwise (or if it can't) at today's price.
  const lot = (price?: number) => ({ quantity: input.value, acquisition_date: input.date, acquisition_price: price })
  const add = (price?: number) => api(`${base(portfolioId, assetId)}/lots`, { method: 'POST', body: lot(price) })
  if (a.asset_type !== 'stock_ticker') return add(a.current_price)
  try {
    return await add()
  } catch (err) {
    if (!(err instanceof ApiError && err.code === 'ACQUISITION_PRICE_REQUIRED')) throw err
    return add(a.current_price)
  }
}

/** Sets the value of an asset priced in money (real estate, a domain, …) as of the date given. */
export const updateAssetPrice = async (portfolioId: string, assetId: string, input: UpdateAssetPriceInput) => {
  return setOwnedValue(portfolioId, assetId, input.value, input.date)
}

export const getAssetChart = async (portfolioId: string, assetId: string, period: ChartPeriod) => {
  const points = await valueHistory(portfolioId, assetId, new Date(Date.now() - periodDays(period) * 86_400_000))
  const currency = points[0]?.converted_currency ?? toAssetItem(await getDetail(portfolioId, assetId)).converted_currency
  return { currency, points: points.map((p) => ({ date: p.recorded_at, value: p.owned_value_converted })) }
}

/** Investable or not, and the share you own (the value scales with it). */
export const updateAsset = async (
  portfolioId: string,
  assetId: string,
  patch: { investability?: Investability; ownership_pct?: number },
) => {
  return toAssetItem(await api<ApiAsset>(base(portfolioId, assetId), { method: 'PATCH', body: patch }))
}

export const listAssetRules = async (portfolioId: string, assetId: string) => {
  return (await listRules(portfolioId, assetId)).map(toRule)
}

/** Adds a rule, or updates one (`ruleId`: remade, since the API can't edit one). A new rule starts active. */
export const saveAssetRule = async (portfolioId: string, assetId: string, { ruleId, ...input }: AssetRuleInput & { ruleId?: string }) => {
  const units = heldInUnits(await getDetail(portfolioId, assetId))
  const rule = {
    ...(units ? { units: input.amount } : { amount: input.amount }),
    frequency: input.frequency,
    start_date: input.start_date,
    end_date: input.end_date,
  }
  // The API edits everything but a rule's action; a rule switched between adding and removing is remade.
  const before = ruleId ? await getRule(portfolioId, ruleId) : null
  if (ruleId && before?.action === input.action) await updateRule(portfolioId, ruleId, rule)
  else {
    await createRule(portfolioId, { target_id: assetId, target_type: 'asset', action: input.action, ...rule })
    if (ruleId) await deleteRule(portfolioId, ruleId)
  }
  return null
}

export const toggleAssetRule = async (portfolioId: string, ruleId: string) => {
  await toggleRule(portfolioId, ruleId)
  return null
}

export const deleteAssetRule = async (portfolioId: string, ruleId: string) => {
  await deleteRule(portfolioId, ruleId)
  return null
}

export const listAssetNotes = async (portfolioId: string, assetId: string) => {
  return ((await api<Array<ApiNote & { asset_id: string }> | null>(`${base(portfolioId, assetId)}/notes`)) ?? []).map(toNote)
}

export const saveAssetNote = async (portfolioId: string, assetId: string, { noteId, ...input }: AssetNoteInput & { noteId?: string }) => {
  const body = noteBody(input)
  await api(`${base(portfolioId, assetId)}/notes${noteId ? `/${noteId}` : ''}`, { method: noteId ? 'PATCH' : 'POST', body })
  return null
}

export const deleteAssetNote = async (portfolioId: string, assetId: string, noteId: string) => {
  await api(`${base(portfolioId, assetId)}/notes/${noteId}`, { method: 'DELETE' })
  return null
}

export const listAssetDocuments = async (portfolioId: string, assetId: string) => {
  return ((await api<Array<ApiDocument & { asset_id: string }> | null>(`${base(portfolioId, assetId)}/documents`)) ?? []).map(toDocument)
}

/** Uploads, reporting each step (0–1); abort with `signal`. */
export const uploadAssetDocument = async (
  portfolioId: string,
  assetId: string,
  file: File,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
) => {
  const path = `${base(portfolioId, assetId)}/documents`
  return toDocument(await uploadWithProgress<ApiDocument & { asset_id: string }>(path, file, onProgress, signal))
}

/** A link to open the file: a short-lived signed URL from the API. */
export const getAssetDocumentUrl = async (portfolioId: string, assetId: string, doc: Pick<AssetDocument, 'id' | 'file_name'>) => {
  return (await api<{ url: string }>(`${base(portfolioId, assetId)}/documents/${doc.id}/download-url`)).url
}

export const deleteAssetDocument = async (portfolioId: string, assetId: string, docId: string) => {
  await api(`${base(portfolioId, assetId)}/documents/${docId}`, { method: 'DELETE' })
  return null
}
