import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  acceptInvite,
  approveAccessRequest,
  createPublicLink,
  declineAccessRequest,
  declineInvite,
  getMyAccess,
  getPublicLink,
  getPublicView,
  inviteMember,
  listAccessRequests,
  listMembers,
  listMyInvites,
  resendInvite,
  revokeMember,
  revokePublicLink,
  updateMember,
  type PublicSection,
} from './api'
import type { AccessRole, MemberInput, SectionKey } from './types'

export const membersQuery = (portfolioId: string) =>
  queryOptions({ queryKey: ['portfolio', portfolioId, 'members'], queryFn: () => listMembers(portfolioId), staleTime: 60_000 })

export const useMembers = (portfolioId: string) => useQuery(membersQuery(portfolioId))

/** The signed-in user's role and sections in a portfolio. */
export const myAccessQuery = (portfolioId: string, userId: string) =>
  queryOptions({ queryKey: ['portfolio', portfolioId, 'members', 'me', userId], queryFn: () => getMyAccess(portfolioId, userId) })

/** Invite, edit/resend, change access, revoke — each refetches the list when it lands. */
export const useMemberMutations = (portfolioId: string) => {
  const qc = useQueryClient()
  const refetch = () => qc.invalidateQueries({ queryKey: membersQuery(portfolioId).queryKey })
  return {
    invite: useMutation({ mutationFn: (input: MemberInput) => inviteMember(portfolioId, input), onSuccess: refetch }),
    resend: useMutation({
      mutationFn: ({ id, ...input }: MemberInput & { id: string }) => resendInvite(portfolioId, id, input),
      onSuccess: refetch,
    }),
    update: useMutation({
      mutationFn: ({ id, ...patch }: { id: string; role: AccessRole; sections: SectionKey[] }) => updateMember(portfolioId, id, patch),
      onSuccess: refetch,
    }),
    revoke: useMutation({ mutationFn: (id: string) => revokeMember(portfolioId, id), onSuccess: refetch }),
  }
}

/** Email invites waiting for the signed-in user. */
export const myInvitesQuery = queryOptions({ queryKey: ['me', 'invites'], queryFn: listMyInvites, staleTime: 60_000 })

export const useMyInvites = () => useQuery(myInvitesQuery)

/** Accept or decline an invite; accepting refetches the portfolios, which now include it. */
export const useMyInviteMutations = () => {
  const qc = useQueryClient()
  const refetch = () => qc.invalidateQueries({ queryKey: myInvitesQuery.queryKey })
  return {
    accept: useMutation({
      mutationFn: acceptInvite,
      onSuccess: () => Promise.all([refetch(), qc.invalidateQueries({ queryKey: ['portfolios'] })]),
    }),
    decline: useMutation({ mutationFn: declineInvite, onSuccess: refetch }),
  }
}

/** Requests to join through the invite link (owners only). */
export const accessRequestsQuery = (portfolioId: string) =>
  queryOptions({
    queryKey: ['portfolio', portfolioId, 'access-requests'],
    queryFn: () => listAccessRequests(portfolioId),
    staleTime: 60_000,
  })

export const useAccessRequests = (portfolioId: string, enabled = true) => useQuery({ ...accessRequestsQuery(portfolioId), enabled })

/** Approve (they become a member) or decline; each refetches the requests and the people. */
export const useAccessRequestMutations = (portfolioId: string) => {
  const qc = useQueryClient()
  const refetch = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: accessRequestsQuery(portfolioId).queryKey }),
      qc.invalidateQueries({ queryKey: membersQuery(portfolioId).queryKey }),
    ])
  return {
    approve: useMutation({ mutationFn: (id: string) => approveAccessRequest(portfolioId, id), onSuccess: refetch }),
    decline: useMutation({ mutationFn: (id: string) => declineAccessRequest(portfolioId, id), onSuccess: refetch }),
  }
}

/** The portfolio's public read-only link, or null (owners only). */
export const publicLinkQuery = (portfolioId: string) =>
  queryOptions({ queryKey: ['portfolio', portfolioId, 'public-link'], queryFn: () => getPublicLink(portfolioId) })

export const usePublicLink = (portfolioId: string) => useQuery(publicLinkQuery(portfolioId))

/** Create (or replace, for new sections) and turn off the public link. */
export const usePublicLinkMutations = (portfolioId: string) => {
  const qc = useQueryClient()
  const set = (link: Awaited<ReturnType<typeof getPublicLink>>) => qc.setQueryData(publicLinkQuery(portfolioId).queryKey, link)
  return {
    create: useMutation({ mutationFn: (sections: PublicSection[]) => createPublicLink(portfolioId, sections), onSuccess: set }),
    revoke: useMutation({ mutationFn: () => revokePublicLink(portfolioId), onSuccess: set }),
  }
}

/** What a public link shows. */
export const publicViewQuery = (token: string) =>
  queryOptions({ queryKey: ['public', token], queryFn: () => getPublicView(token), retry: false })
