import { createFileRoute, redirect } from '@tanstack/react-router'
import { hasSession } from '@/lib/session'

/**
 * Invite-link entry point (the API's links are APP_BASE_URL/join/<token>). Signed in: straight to the join step.
 * Signed out: sign up (or in) with the token, which rides along to onboarding's join step.
 */
export const Route = createFileRoute('/join/$token')({
  beforeLoad: ({ params }) => {
    if (hasSession()) throw redirect({ to: '/onboarding/join', search: { invite: params.token } })
    throw redirect({ to: '/sign-up', search: { invite: params.token } })
  },
})
