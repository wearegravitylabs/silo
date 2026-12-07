import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useMe, VaultAutoLockSetting } from '@/features/account'
import { myAccessQuery } from '@/features/sharing'
import { VaultPasswordSetting } from '@/features/vault'

/**
 * Vault → Settings: this portfolio's vault password (owners only; the API lets only the owner set or change it) and
 * the user's auto-lock time, which applies to every vault they open.
 */
export function VaultSettingsDialog({
  portfolioId,
  open,
  onOpenChange,
}: {
  portfolioId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { data: me } = useMe()
  const { data: access } = useQuery({ ...myAccessQuery(portfolioId, me?.id ?? ''), enabled: !!me })
  const isOwner = access?.role === 'owner'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Vault Settings</DialogTitle>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-8">
          {isOwner && me && <VaultPasswordSetting portfolioId={portfolioId} email={me.email} />}
          <VaultAutoLockSetting />
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary" size="xs">
              Close
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
