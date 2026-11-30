import { api } from '@/lib/api-client'
import type { AccessRole, Member, MemberInput, SectionKey } from './types'

// A portfolio's people are the API's. A member is addressed by their user id: inviting someone makes them an account
// if they have none, so every invite has one. The design's "partner" is the API's "editor". Invite emails go out
// through the API's mail service (TODO: they need a working Resend key); the invite stands without the email.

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
