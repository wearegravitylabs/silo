import { api, ApiError } from '@/lib/api-client'
import { downloadApiFile } from '@/lib/download'
import { fromApiFolderId } from '@/lib/folders'
import { MOCK_ADDRESSES } from './mock-data'
import type {
  AddressSuggestion,
  AssetItem,
  AssetsOverview,
  ConnectInput,
  CreateAssetInput,
  CreateValuedAssetInput,
  TickerKind,
  TickerResult,
} from './types'

// Assets are the API's. Still to come (shown as "Coming soon" in Add Asset): listed crypto (the API has no coin prices),
// and connected banks and exchanges or wallets. Address search is mocked until the backend offers one.

// ─── API shapes ───────────────────────────────────────────────────────────────

/** The fields of the API's asset the UI uses. */
export interface ApiAsset {
  id: string
  portfolio_id: string
  folder_id: string | null
  name: string
  asset_type: string
  ticker: string
  quantity: number
  investability: 'cash' | 'investable' | 'non_investable'
  investability_editable?: boolean
  logo_url: string
  ownership_pct: number
  metadata?: { detail?: string; status?: string; color?: string; pictures?: string[] } | null
  owned_value_converted: number
  converted_currency: string
  /** Change over the last 30 days, in %; null for an asset added in that time */
  change_pct_1m?: number | null
  /** What the owned share cost, and the gain on it, in `converted_currency`; null when no purchase has a price */
  invested?: number | null
  gain?: number | null
  gain_pct?: number | null
  created_at: string
  updated_at: string
}

// The API calls venture capital "vc".
const toApiType = (type: string) => (type === 'venture_capital' ? 'vc' : type)
const fromApiType = (type: string) => (type === 'vc' ? 'venture_capital' : type)
const HELD_IN_UNITS = ['stock_ticker', 'stock_manual', 'crypto_ticker', 'crypto_manual']

export const toAssetItem = (a: ApiAsset): AssetItem => ({
  id: a.id,
  portfolio_id: a.portfolio_id,
  folder_id: fromApiFolderId(a.folder_id),
  asset_type: fromApiType(a.asset_type),
  name: a.name,
  ticker: a.ticker || null,
  logo_url: a.logo_url || null,
  investability: a.investability === 'non_investable' ? 'non_investable' : 'investable',
  investability_editable: a.investability_editable ?? true,
  owned_value_converted: a.owned_value_converted,
  converted_currency: a.converted_currency,
  total_quantity: HELD_IN_UNITS.includes(a.asset_type) ? a.quantity : null,
  change_pct_1m: a.change_pct_1m ?? null,
  needs_attention: false,
  detail: a.metadata?.detail ?? (a.ticker || null),
  status: a.metadata?.status ?? null,
  color: a.metadata?.color ?? null,
  pictures: a.metadata?.pictures ?? [],
  ownership_pct: a.ownership_pct,
  created_at: a.created_at,
  updated_at: a.updated_at,
})

/** A picked image is a local blob: URL until uploaded; returns the URL to store. */
async function uploaded(url: string | null | undefined) {
  if (!url?.startsWith('blob:')) return url ?? undefined
  const form = new FormData()
  form.append('file', await (await fetch(url)).blob())
  return (await api<{ url: string }>('/upload', { method: 'POST', body: form })).url
}

const today = () => new Date().toISOString().slice(0, 10)

/** A real asset is always created in a folder (the page asks for one first). */
const folderFor = (folderId: string | null) => {
  if (!folderId) throw new Error('Create a folder for this asset first')
  return folderId
}

// ─── Assets page ──────────────────────────────────────────────────────────────

/** Total owned, and its change over the last 30 days. */
export const getAssetsOverview = async (portfolioId: string): Promise<AssetsOverview> => {
  const o = await api<{ currency: string; total_assets: { value: number }; growth_30d: { amount: number; percentage: number } }>(
    `/portfolios/${portfolioId}/assets/overview`,
  )
  return { currency: o.currency, total: o.total_assets.value, change: { amount: o.growth_30d.amount, pct: o.growth_30d.percentage } }
}

/** Downloads every asset in the portfolio as a CSV file. */
export const exportAssets = async (portfolioId: string) => {
  await downloadApiFile(`/portfolios/${portfolioId}/assets/export`, 'assets.csv')
}

/** A folder's assets; no folder lists every asset in the portfolio. */
export const listAssets = async (portfolioId: string, folderId?: string): Promise<AssetItem[]> => {
  const list = await api<ApiAsset[] | null>(`/portfolios/${portfolioId}/assets`, { params: { folder_id: folderId || undefined } })
  return (list ?? []).map(toAssetItem)
}

/** File an asset in another folder. */
export const moveAsset = async (portfolioId: string, assetId: string, folderId: string) => {
  const body = { folder_id: folderFor(folderId) }
  return toAssetItem(await api<ApiAsset>(`/portfolios/${portfolioId}/assets/${assetId}`, { method: 'PATCH', body }))
}

export const deleteAsset = async (portfolioId: string, assetId: string) => {
  await api(`/portfolios/${portfolioId}/assets/${assetId}`, { method: 'DELETE' })
  return null
}

// ─── Ticker search ────────────────────────────────────────────────────────────

interface ApiStock {
  symbol: string
  name: string
  logo_url: string
  currency: string
  price: number
  prev_close: number
  change_pct: number
}

const MARKETS = ['US', 'NG'] as const

/** Listed stocks from both markets the API covers, merged; one market failing still shows the other. */
async function searchStocks(q: string): Promise<TickerResult[]> {
  const results = await Promise.allSettled(
    MARKETS.map((country) =>
      api<{ items: ApiStock[] | null }>('/stocks', { params: { country, search: q || undefined, limit: 10 } }).then((page) =>
        (page?.items ?? []).map((s): TickerResult => ({
          ticker: s.symbol,
          name: s.name,
          logo_url: s.logo_url || null,
          price: s.price,
          currency: s.currency,
          change: s.price - s.prev_close,
          change_pct: s.change_pct,
          country,
        })),
      ),
    ),
  )
  const found = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  const failure = results.find((r) => r.status === 'rejected')
  if (!found.length && failure) throw failure.reason
  return found
}

/** Listed stocks whose ticker or name matches `q` (the popular ones while it's empty). Coins: none until the API has them. */
export const searchTickers = async (kind: TickerKind, q: string): Promise<TickerResult[]> =>
  kind === 'stock' ? searchStocks(q.trim().toLowerCase()) : []

/**
 * A listed stock's price for pricing a purchase: today's, as an estimate (the API prices each purchase on its own date
 * when the asset is created).
 */
export const priceOn = (stock: Pick<TickerResult, 'price'>, _isoDateTime: string): number => stock.price

// ─── Create ───────────────────────────────────────────────────────────────────

const createInApi = async (portfolioId: string, body: Record<string, unknown>) =>
  toAssetItem(await api<ApiAsset>(`/portfolios/${portfolioId}/assets`, { method: 'POST', body }))

/**
 * Adds a stock or coin. A listed stock's purchases are priced by the API on their dates; if it can't find a price,
 * today's (what the summary showed) is used. Manual ones are priced at the entered price.
 */
export const createAsset = async (portfolioId: string, input: CreateAssetInput): Promise<AssetItem> => {
  if (input.asset_type === 'crypto_ticker') throw new Error('Crypto tickers can’t be added yet')
  const manual = input.asset_type.endsWith('_manual')
  const body = {
    folder_id: folderFor(input.folder_id),
    asset_type: input.asset_type,
    ticker: input.ticker,
    name: input.name,
    image_url: await uploaded(input.logo_url),
    currency: input.currency,
    country: input.country,
    current_price: manual ? input.price : undefined,
  }
  const lots = (price?: number) =>
    input.lots.map((l) => ({ quantity: l.quantity, acquisition_date: l.acquired_at.slice(0, 10), acquisition_price: price }))
  try {
    return await createInApi(portfolioId, { ...body, lots: lots(manual ? input.price : undefined) })
  } catch (err) {
    if (manual || !(err instanceof ApiError && err.code === 'ACQUISITION_PRICE_REQUIRED')) throw err
    return createInApi(portfolioId, { ...body, lots: lots(input.price) })
  }
}

/** Addresses containing what's typed (from 3 characters). TODO: Google Places Autocomplete via the backend. */
export const searchAddresses = (q: string): Promise<AddressSuggestion[]> => {
  const query = q.trim().toLowerCase()
  if (query.length < 3) return Promise.resolve([])
  return new Promise((resolve) =>
    setTimeout(() => resolve(MOCK_ADDRESSES.filter((a) => a.description.toLowerCase().includes(query)).slice(0, 5)), 200),
  )
}

/**
 * Adds an asset you value yourself (real estate, a domain, a physical valuable, …) at its value. The API needs a
 * purchase: the one entered (physical valuables), else one unit bought today at the value.
 */
export const createValuedAsset = async (portfolioId: string, input: CreateValuedAssetInput): Promise<AssetItem> => {
  const pictures = input.pictures?.length ? await Promise.all(input.pictures.map(uploaded)) : undefined
  const metadata = Object.fromEntries(
    Object.entries({ detail: input.detail, status: input.status, color: input.color, pictures }).filter(([, v]) => v != null && v !== ''),
  )
  const bought = input.acquisition
  return createInApi(portfolioId, {
    folder_id: folderFor(input.folder_id),
    asset_type: toApiType(input.asset_type),
    name: input.name,
    image_url: await uploaded(input.logo_url),
    subtype: input.subtype,
    currency: input.currency,
    // Preset for most types; the API needs it for manual assets and domains.
    investability: input.investable ? 'investable' : 'non_investable',
    location: input.asset_type === 'real_estate' ? input.name : undefined,
    current_price: input.value,
    metadata: Object.keys(metadata).length ? metadata : undefined,
    lots: [
      bought
        ? { quantity: 1, acquisition_date: bought.date.slice(0, 10), acquisition_price: bought.price }
        : { quantity: 1, acquisition_date: today(), acquisition_price: input.value },
    ],
  })
}

/**
 * Connect a bank (Plaid) or a crypto exchange or wallet. TODO: Plaid Link / the exchange's OAuth, then
 * POST /portfolios/:id/connections. Not offered yet: Add Asset shows these as unavailable.
 */
export const connectProvider = (_portfolioId: string, _input: ConnectInput): Promise<AssetItem> =>
  Promise.reject(new Error('Connecting accounts isn’t available yet'))
