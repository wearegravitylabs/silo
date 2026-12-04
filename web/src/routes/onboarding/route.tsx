import { createFileRoute, Link, Outlet, useLocation } from '@tanstack/react-router'
import { ChevronLeftIcon } from 'lucide-react'
import { Logo } from '@/components/logo'
import { ProgressDots } from '@/components/progress-dots'
import { Button } from '@/components/ui/button'
import { FLOWS, flowFor, prevStep, stepPosition, type OnboardingFlow } from '@/features/onboarding'
import { signOut } from '@/lib/session'
import { requireUser } from '@/routes/-guards'
import { STEP_PATH, stepFromPath } from './-steps'

interface OnboardingSearch {
  invite?: string // invite-link token: switches to the invited flow
  portfolio?: string // portfolio created in this flow, for the invite step
}

/** Onboarding shell: logo + log out on top, Back above every step but the first, step dots for the current flow at the bottom. */
export const Route = createFileRoute('/onboarding')({
  validateSearch: (search: Record<string, unknown>): OnboardingSearch => ({
    ...(typeof search.invite === 'string' && { invite: search.invite }),
    ...(typeof search.portfolio === 'string' && { portfolio: search.portfolio }),
  }),
  // Signed in is enough: onboarded users come back here to add a portfolio.
  beforeLoad: ({ context: { queryClient } }) => requireUser(queryClient, { onboarded: false }),
  component: OnboardingLayout,
})

function OnboardingLayout() {
  const { pathname } = useLocation()
  const { invite } = Route.useSearch()
  const step = stepFromPath(pathname)
  const searchFlow = flowFor(invite)
  // A step opened directly (e.g. /onboarding/join with no invite) belongs to whichever flow has it.
  const flow =
    !step || stepPosition(searchFlow, step) ? searchFlow : (Object.keys(FLOWS) as OnboardingFlow[]).find((f) => stepPosition(f, step))!
  const prev = step && prevStep(flow, step)

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="flex h-18 shrink-0 items-center justify-between px-4 md:px-10">
        <Logo />
        <Button variant="secondary" size="sm" asChild className="shadow-elevated">
          <Link to="/login" onClick={signOut}>
            Log out
          </Link>
        </Button>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="flex w-full max-w-86 flex-col gap-4">
          {/* Always takes its height, so steps with and without Back sit at the same place. */}
          <div className="h-6">
            {prev && (
              <Link
                to={STEP_PATH[prev]}
                search={(s) => s}
                replace
                className="flex w-fit items-center gap-1.5 rounded-md text-muted-foreground transition-opacity outline-none hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <ChevronLeftIcon className="size-3.5" />
                Back
              </Link>
            )}
          </div>
          {/* Shared step container: entrance. Keyed by path so each step animates in. */}
          <div key={pathname} className="animate-fade-in-up">
            <Outlet />
          </div>
        </div>
      </main>

      {/* Screens outside the step list (e.g. request-sent) show no dots. */}
      <footer className="flex shrink-0 justify-center pb-8">
        {step && <ProgressDots steps={FLOWS[flow].length} current={stepPosition(flow, step)} />}
      </footer>
    </div>
  )
}
