import { useNavigate } from '@tanstack/react-router'

/** Quick actions' asset shortcuts → the asset type the Create Asset sheet opens on. */
const ASSET_TYPE = { stock: 'stock_ticker', crypto: 'crypto_ticker', real_estate: 'real_estate' } as const

export type QuickAssetType = keyof typeof ASSET_TYPE

/**
 * Where the quick actions go (the dashboard's Quick Actions menu and the search palette): Create Asset opened on the
 * type, Create Debt, or the vault for uploads.
 */
export function useQuickActions(portfolioId: string) {
  const navigate = useNavigate()
  return {
    addAsset: (type: QuickAssetType) =>
      navigate({ to: '/portfolio/$portfolioId/assets', params: { portfolioId }, search: { create: true, type: ASSET_TYPE[type] } }),
    addDebt: () => navigate({ to: '/portfolio/$portfolioId/debts', params: { portfolioId }, search: { create: true } }),
    uploadDocument: () => navigate({ to: '/portfolio/$portfolioId/vault', params: { portfolioId } }),
  }
}
