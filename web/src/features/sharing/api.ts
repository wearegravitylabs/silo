import { appLink } from '@/lib/api'
import { api } from '@/lib/api-client'
import type { AccessRole, Member, MemberInput, SectionKey } from './types'

// A portfolio's people are the API's. A member is addressed by their user id: inviting someone makes them an account
// if they have none, so every invite has one. The design's "partner" is the API's "editor". Invite emails go out
// through the API's mail service (Resend); the invite stands even if the email fails, and can be resent.

interface ApiMember {
  user_id: string
  role: 'owner' | 'editor' | 'viewer'
  status: 'active' | 'invited'
  invited_email?: string | null
  joined_at?: string | null
  sections?: SectionKey[] | null
  user?: { email: string; first_name?: string | null; last_name?: string | null; avatar_url?: string | null } | null
}

const toApiRole = (role: AccessRole) => (role === 'partner' ? 'editor' : 'viewer')

const toMember = (m: ApiMember): Member => {
  const name = [m.user?.first_name, m.user?.last_name].filter(Boolean).join(' ')
  return {
    id: m.user_id,
    name: name || undefined,
    email: m.user?.email || m.invited_email || '',
    avatarUrl: m.user?.avatar_url || null,
    role: m.role === 'owner' ? 'owner' : m.role === 'editor' ? 'partner' : 'viewer',
    status: m.status,
    sections: m.sections ?? [],
    joined_at: m.joined_at?.slice(0, 10),
  }
}

const membersPath = (portfolioId: string) => `/portfolios/${portfolioId}/members`

/** Everyone with access or an open invite, except the owner. */
export const listMembers = async (portfolioId: string) =>
  ((await api<ApiMember[] | null>(membersPath(portfolioId))) ?? []).map(toMember).filter((m) => m.role !== 'owner')

/** What the signed-in user can do in a portfolio: their role and the sections they can open (an owner, all). */
export interface MyAccess {
  role: Member['role']
  sections: SectionKey[]
}

const ALL: SectionKey[] = ['dashboard', 'insights', 'assets', 'debts', 'vault', 'projections']

/** Read from the portfolio's member list, which every member can see. */
export const getMyAccess = async (portfolioId: string, userId: string): Promise<MyAccess> => {
  const mine = ((await api<ApiMember[] | null>(membersPath(portfolioId))) ?? []).find((m) => m.user_id === userId)
  // Not listed (shouldn't happen for a portfolio you can open): leave it to the API to refuse what you can't see.
  if (!mine || mine.role === 'owner') return { role: mine ? 'owner' : 'partner', sections: ALL }
  const member = toMember(mine)
  return { role: member.role, sections: member.sections }
}

/** Invites someone (an email goes to them; they also see it in the app). Answers the updated list's new member. */
export const inviteMember = async (portfolioId: string, input: MemberInput): Promise<Member> => {
  await api(membersPath(portfolioId), {
    method: 'POST',
    body: { email: input.email, role: toApiRole(input.role), sections: input.sections },
  })
  const added = (await listMembers(portfolioId)).find((m) => m.email.toLowerCase() === input.email.toLowerCase())
  if (!added) throw new Error('The invite was sent, but couldn’t be found. Refresh to see it.')
  return added
}

/** Change a member's role and sections. */
export const updateMember = async (portfolioId: string, memberId: string, patch: { role: AccessRole; sections: SectionKey[] }) =>
  toMember(
    await api<ApiMember>(`${membersPath(portfolioId)}/${memberId}`, {
      method: 'PATCH',
      body: { role: toApiRole(patch.role), sections: patch.sections },
    }),
  )

/**
 * Edit an open invite and send it again. A new email can't be changed in place: the old invite is cancelled and a new
 * one sent.
 */
export const resendInvite = async (portfolioId: string, memberId: string, input: MemberInput) => {
  const current = (await listMembers(portfolioId)).find((m) => m.id === memberId)
  if (!current) throw new Error('This invite no longer exists')
  if (current.email.toLowerCase() !== input.email.toLowerCase()) {
    await revokeMember(portfolioId, memberId)
    return inviteMember(portfolioId, input)
  }
  await updateMember(portfolioId, memberId, input)
  await api(`${membersPath(portfolioId)}/${memberId}/resend`, { method: 'POST' })
  return { ...current, ...input }
}

/** Remove someone's access, or cancel their invite. */
export const revokeMember = async (portfolioId: string, memberId: string) => {
  await api(`${membersPath(portfolioId)}/${memberId}`, { method: 'DELETE' })
  return null
}

// ─── Invites waiting for you ─────────────────────────────────────────────────

/** An email invite to someone else's portfolio, waiting for the signed-in user to accept or decline. */
export interface MyInvite {
  portfolioId: string
  portfolioName: string
  imageUrl: string | null
  /** The inviter's name */
  invitedBy: string
  role: AccessRole
  sections: SectionKey[]
}

interface ApiInvitePreview {
  portfolio_id: string
  portfolio_name: string
  image_url: string | null
  invited_by: string
  role: ApiMember['role']
  sections?: SectionKey[] | null
}

export const listMyInvites = async (): Promise<MyInvite[]> =>
  ((await api<ApiInvitePreview[] | null>('/users/me/invites')) ?? []).map((i) => ({
    portfolioId: i.portfolio_id,
    portfolioName: i.portfolio_name,
    imageUrl: i.image_url,
    invitedBy: i.invited_by,
    role: i.role === 'editor' ? 'partner' : 'viewer',
    sections: i.sections ?? [],
  }))

export const acceptInvite = async (portfolioId: string) => {
  await api(`/users/me/invites/${portfolioId}/accept`, { method: 'POST' })
  return null
}

export const declineInvite = async (portfolioId: string) => {
  await api(`/users/me/invites/${portfolioId}/decline`, { method: 'POST' })
  return null
}

// ─── Requests to join (through the invite link) ──────────────────────────────

/** Someone who asked to join through the invite link; the owner approves (they get the link's role) or declines. */
export interface AccessRequest {
  id: string
  /** Unset until they finish their profile */
  name?: string
  email: string
  avatarUrl: string | null
  role: AccessRole
}

interface ApiAccessRequest {
  id: string
  role: ApiMember['role']
  user?: { email: string; first_name?: string | null; last_name?: string | null; avatar_url?: string | null } | null
}

const requestsPath = (portfolioId: string) => `/portfolios/${portfolioId}/access-requests`

export const listAccessRequests = async (portfolioId: string): Promise<AccessRequest[]> =>
  ((await api<ApiAccessRequest[] | null>(requestsPath(portfolioId))) ?? []).map((r) => ({
    id: r.id,
    name: [r.user?.first_name, r.user?.last_name].filter(Boolean).join(' ') || undefined,
    email: r.user?.email ?? '',
    avatarUrl: r.user?.avatar_url || null,
    role: r.role === 'editor' ? 'partner' : 'viewer',
  }))

/** Lets them in with the link's role and the API's default sections (everything but the vault). */
export const approveAccessRequest = async (portfolioId: string, requestId: string) => {
  await api(`${requestsPath(portfolioId)}/${requestId}/approve`, { method: 'POST' })
  return null
}

export const declineAccessRequest = async (portfolioId: string, requestId: string) => {
  await api(`${requestsPath(portfolioId)}/${requestId}/decline`, { method: 'POST' })
  return null
}

// ─── Public read-only link ───────────────────────────────────────────────────

/** Sections a public link can show (never the vault; Insights has no public view). */
export const PUBLIC_SECTIONS = ['dashboard', 'assets', 'debts', 'projections'] as const satisfies readonly SectionKey[]
export type PublicSection = (typeof PUBLIC_SECTIONS)[number]

export interface PublicLink {
  url: string
  sections: PublicSection[]
}

const publicLinkPath = (portfolioId: string) => `/portfolios/${portfolioId}/public-link`

/** The portfolio's public link, or null when it has none. */
interface ApiPublicLink {
  token: string
  sections: PublicSection[]
}

// Built from the token on this app's own address, not the API's url (which needs APP_BASE_URL set right).
const toPublicLink = (l: ApiPublicLink): PublicLink => ({ url: appLink(`/share/${l.token}`), sections: l.sections })

export const getPublicLink = async (portfolioId: string) => {
  const link = await api<ApiPublicLink | null>(publicLinkPath(portfolioId))
  return link ? toPublicLink(link) : null
}

/**
 * Makes a public link for these sections, replacing the old one (whose address stops working). Rejects with
 * PUBLIC_LINKS_DISABLED while the owner has "viewers must sign up" on.
 */
export const createPublicLink = async (portfolioId: string, sections: PublicSection[]) =>
  toPublicLink(await api<ApiPublicLink>(publicLinkPath(portfolioId), { method: 'POST', body: { sections } }))

export const revokePublicLink = async (portfolioId: string) => {
  await api(publicLinkPath(portfolioId), { method: 'DELETE' })
  return null
}

/**
 * What a public link shows, for anyone. Each section's data is the API's own shape (an asset, a debt, a scenario and
 * its 10-year chart); the page maps it with each feature's mapper. A section without data is left out.
 */
export interface PublicView {
  portfolio_name: string
  image_url: string | null
  currency: string
  sections: PublicSection[]
  dashboard?: {
    net_worth: {
      total: number
      assets: number
      debts: number
      currency: string
      change_amount: number | null
      change_pct: number | null
    }
  }
  assets?: unknown[]
  debts?: unknown[]
  projections?: unknown[]
  projection_charts?: unknown[]
}

export const getPublicView = (token: string) => api<PublicView>(`/public/${token}`)
