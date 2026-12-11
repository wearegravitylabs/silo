import { appLink } from '@/lib/api'
import { api, ApiError } from '@/lib/api-client'
import type { CreatePortfolioInput, Currency, Invitation, Portfolio, UpdatePortfolioInput } from './types'

export const listPortfolios = async () => {
  const page = await api<{ items: Portfolio[] | null }>('/portfolios', { params: { size: 100 } })
  return page?.items ?? []
}

export const createPortfolio = (data: CreatePortfolioInput) => api<Portfolio>('/portfolios', { method: 'POST', body: data })

export const updatePortfolio = (id: string, data: UpdatePortfolioInput) =>
  api<Portfolio>(`/portfolios/${id}`, { method: 'PATCH', body: data })

/** Emails the owner the code that confirms deleting a portfolio. */
export const requestPortfolioDeletionCode = async (id: string) => {
  await api('/users/me/confirmation-code', { method: 'POST', body: { purpose: 'delete_portfolio', portfolio_id: id } })
}

/** Deletes the portfolio; `code` is the one emailed by requestPortfolioDeletionCode. */
export const deletePortfolio = async ({ id, code }: { id: string; code: string }) => {
  await api(`/portfolios/${id}`, { method: 'DELETE', body: { code } })
}

/** Stop being a partner of a portfolio; it stays for everyone else. The API refuses its last owner (LAST_OWNER). */
export const leavePortfolio = async (id: string) => {
  await api(`/portfolios/${id}/leave`, { method: 'POST' })
}

export const listCurrencies = () => api<Currency[] | null>('/currencies').then((d) => d ?? [])

// Invite links: one per portfolio (its owner's), at <this app>/join/<token>. Anyone with it can ask to join;
// the owner approves or declines in the Share modal or Settings → Partners.

interface ApiInviteLink {
  token: string
  role: 'editor' | 'viewer'
  url: string
}

/** The portfolio's invite link, made the first time it's asked for (owners only). */
export const getInviteLink = async (portfolioId: string): Promise<string> => {
  const path = `/portfolios/${portfolioId}/invite-link`
  const link = (await api<ApiInviteLink | null>(path)) ?? (await api<ApiInviteLink>(path, { method: 'POST' }))
  // Built from the token on this app's own address, not the API's url (which needs APP_BASE_URL set right).
  return appLink(`/join/${link.token}`)
}

interface ApiInvitePreview {
  portfolio_id: string
  portfolio_name: string
  image_url: string | null
  invited_by: string
  role: 'owner' | 'editor' | 'viewer'
}

/** What an invite link points at; anyone can look. Rejects with INVALID_LINK for a link that's off or replaced. */
export const getInvite = async (token: string): Promise<Invitation> => {
  const p = await api<ApiInvitePreview>(`/invite-links/${token}`)
  return {
    token,
    portfolio: { id: p.portfolio_id, name: p.portfolio_name, image_url: p.image_url },
    invitedBy: p.invited_by,
    role: p.role === 'editor' ? 'partner' : 'viewer',
  }
}

/**
 * Ask the owner to let this user in; access comes once they approve. Asking again, or already being in, answers
 * MEMBER_ALREADY_EXISTS, which counts as done.
 */
export const requestToJoin = async (token: string) => {
  try {
    await api(`/invite-links/${token}/request`, { method: 'POST' })
  } catch (err) {
    if (!(err instanceof ApiError && err.code === 'MEMBER_ALREADY_EXISTS')) throw err
  }
}
