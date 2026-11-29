import { api } from '@/lib/api-client'
import type { CreatePortfolioInput, Currency, Invitation, Portfolio, UpdatePortfolioInput } from './types'

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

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

/** Stop being a partner of a portfolio; it stays for everyone else. */
// TODO: no endpoint yet (removing a member is owner-only), so leaving always fails with the usual error toast.
// Real call: api(`/portfolios/${id}/members/${me.id}`, { method: 'DELETE' })
export const leavePortfolio = async (_id: string) => {
  await delay(600)
  throw new Error('Leaving a portfolio isn’t available yet')
}

export const listCurrencies = () => api<Currency[] | null>('/currencies').then((d) => d ?? [])

// TODO: mocked until the backend has invitations. Expected endpoints:
// GET /portfolios/:id/invite-link, GET /invitations/:token, POST /invitations/:token/requests

/** Shareable link that starts the invited flow. Points at this app so the mock flow can be clicked through. */
export const getInviteLink = async (portfolioId: string): Promise<string> => {
  await delay(300)
  return `${window.location.origin}/invite/${portfolioId}`
}

export const getInvite = async (token: string): Promise<Invitation> => {
  await delay(300)
  return {
    token,
    portfolio: { id: token, name: 'Retirement portfolio', image_url: 'avatar:lime' },
    owner: { first_name: 'Daniel', last_name: 'Okafor', avatar_url: null },
  }
}

/** Ask the owner to let this user in. Access is granted only once they approve. */
export const requestToJoin = async (_token: string) => {
  await delay(800)
}
