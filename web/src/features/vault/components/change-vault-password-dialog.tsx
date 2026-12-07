import { useId, useState, type ReactNode } from 'react'
import { InfoIcon } from 'lucide-react'
import { toast } from 'sonner'
import { FieldError } from '@/components/field-error'
import { FormField } from '@/components/form-field'
import { OtpInput } from '@/components/otp-input'
import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ApiError, getErrorMessage } from '@/lib/api-client'
import { MIN_PASSWORD_LENGTH } from '../constants'
import { useVaultPasswordChange } from '../queries'

const CODE_LENGTH = 6

/** intro: we'll email you a code → code: enter it → password: the current one and the new one. */
export type ChangeVaultPasswordStep = 'intro' | 'code' | 'password'

/**
 * Change Vault Password, after proving it's you: email a code to `email`, take the code, then the current password and
 * the new one. The API checks the code and the current password together on the last step; a wrong code goes back to
 * the code step with the API's message. Reopens on the first step.
 */
export function ChangeVaultPasswordDialog({
  portfolioId,
  email,
  open,
  onOpenChange,
  defaultStep = 'intro',
  defaultCode = '',
  defaultCodeError,
  defaultPassword = '',
}: {
  portfolioId: string
  email: string
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Dev gallery: open part-way through. */
  defaultStep?: ChangeVaultPasswordStep
  defaultCode?: string
  defaultCodeError?: string
  defaultPassword?: string
}) {
  const [step, setStep] = useState<ChangeVaultPasswordStep>(defaultStep)
  const [code, setCode] = useState(defaultCode)
  const [codeError, setCodeError] = useState(defaultCodeError)
  const { request, change } = useVaultPasswordChange(portfolioId)
  const [currentError, setCurrentError] = useState<string>()

  const reset = () => {
    setStep('intro')
    setCode('')
    setCodeError(undefined)
    setCurrentError(undefined)
  }

  const sendLink = () =>
    request.mutate(undefined, {
      onSuccess: () => {
        toast.success(`We’ve sent a code to ${email}`)
        setStep('code')
      },
      onError: (err) => toast.error(getErrorMessage(err, 'Couldn’t send the code. Try again.')),
    })

  // The API checks the code with the change itself, so this only moves on.
  const takeCode = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (code.length === CODE_LENGTH) setStep('password')
  }

  const submitChange = (currentPassword: string, password: string) =>
    change.mutate(
      { code, currentPassword, password },
      {
        onSuccess: () => {
          toast.success('Vault password has been changed successfully!')
          onOpenChange(false)
        },
        onError: (err) => {
          const apiCode = err instanceof ApiError ? err.code : undefined
          if (apiCode === 'INVALID_CODE') {
            setCodeError(getErrorMessage(err, 'That code is wrong or has expired'))
            setStep('code')
          } else if (apiCode === 'INVALID_VAULT_PASSWORD' || err.message === 'Incorrect password') {
            setCurrentError('Incorrect password')
          } else toast.error(getErrorMessage(err, 'Couldn’t change the password. Try again.'))
        },
      },
    )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" aria-describedby={undefined} onCloseAutoFocus={reset}>
        <DialogHeader>
          <DialogTitle className="font-sans">Change Vault Password</DialogTitle>
        </DialogHeader>

        {step === 'intro' && (
          <>
            <DialogBody>
              <VerifyCopy email={email} />
            </DialogBody>
            <Footer>
              <Button size="xs" loading={request.isPending} loadingText="Sending…" onClick={sendLink}>
                Send Code
              </Button>
            </Footer>
          </>
        )}

        {step === 'code' && (
          <form className="contents" onSubmit={takeCode}>
            <DialogBody className="flex flex-col gap-4">
              <VerifyCopy email={email} sent />
              <div>
                <OtpInput
                  value={code}
                  onChange={(next) => {
                    setCode(next)
                    setCodeError(undefined)
                  }}
                  length={CODE_LENGTH}
                  hasError={!!codeError}
                  className="max-[25rem]:gap-1.5 max-[25rem]:[&>input]:size-10"
                />
                {codeError && <FieldError message={codeError} />}
                <Button variant="link" size="xs" loading={request.isPending} loadingText="Sending…" onClick={sendLink} className="mt-2">
                  Send a new code
                </Button>
              </div>
            </DialogBody>
            <Footer>
              <Button type="submit" size="xs" disabled={code.length < CODE_LENGTH}>
                Continue
              </Button>
            </Footer>
          </form>
        )}

        {step === 'password' && (
          <NewPasswordForm
            defaultPassword={defaultPassword}
            pending={change.isPending}
            currentError={currentError}
            onCurrentChange={() => setCurrentError(undefined)}
            onSubmit={submitChange}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function VerifyCopy({ email, sent }: { email: string; sent?: boolean }) {
  return (
    <div className="flex flex-col gap-2 text-xs leading-5">
      <p>For security reasons, we need to verify it’s you before we complete this action.</p>
      <p>{sent ? `Enter the 6-digit code we sent to ${email}` : `We’ll send a 6-digit code to: ${email}`}</p>
    </div>
  )
}

/**
 * Current + new + confirm. Checked on submit; each field's message clears as it's edited. `currentError` is the API's
 * answer about the current password.
 */
function NewPasswordForm({
  defaultPassword,
  pending,
  currentError,
  onCurrentChange,
  onSubmit,
}: {
  defaultPassword: string
  pending: boolean
  currentError?: string
  onCurrentChange: () => void
  onSubmit: (currentPassword: string, password: string) => void
}) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState(defaultPassword)
  const [confirm, setConfirm] = useState(defaultPassword && defaultPassword.length >= MIN_PASSWORD_LENGTH ? defaultPassword : '')
  // Gallery: a too-short default shows its error straight away.
  const [errors, setErrors] = useState<{ current?: string; password?: string; confirm?: string }>(() =>
    defaultPassword && defaultPassword.length < MIN_PASSWORD_LENGTH ? { password: tooShort } : {},
  )
  const id = useId()

  const submit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    const found = {
      current: !current ? 'Enter your current vault password' : undefined,
      password: password.length < MIN_PASSWORD_LENGTH ? tooShort : undefined,
      confirm: !confirm ? 'Confirm your new password' : confirm !== password ? 'Passwords don’t match' : undefined,
    }
    setErrors(found)
    if (!found.current && !found.password && !found.confirm && !pending) onSubmit(current, password)
  }

  return (
    <form className="contents" onSubmit={submit} noValidate>
      <DialogBody className="flex flex-col gap-4">
        <FormField label="Current Password" htmlFor={`${id}-current`} error={errors.current ?? currentError}>
          <PasswordInput
            id={`${id}-current`}
            value={current}
            onChange={(e) => {
              setCurrent(e.target.value)
              setErrors((v) => ({ ...v, current: undefined }))
              onCurrentChange()
            }}
            invalid={!!(errors.current ?? currentError)}
            placeholder="•••••••••••"
            autoComplete="current-password"
            autoFocus
          />
        </FormField>
        <FormField
          label="New Password"
          htmlFor={`${id}-new`}
          error={errors.password}
          hint={
            <p className="flex items-center gap-1.5 text-xs leading-5">
              <InfoIcon className="size-3 shrink-0 fill-subtle text-background" aria-hidden />
              {tooShort}
            </p>
          }
        >
          <PasswordInput
            id={`${id}-new`}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setErrors((v) => ({ ...v, password: undefined }))
            }}
            invalid={!!errors.password}
            placeholder="•••••••••••"
            autoComplete="new-password"
          />
        </FormField>
        <FormField label="Confirm Password" htmlFor={`${id}-confirm`} error={errors.confirm}>
          <PasswordInput
            id={`${id}-confirm`}
            value={confirm}
            onChange={(e) => {
              setConfirm(e.target.value)
              setErrors((v) => ({ ...v, confirm: undefined }))
            }}
            invalid={!!errors.confirm}
            placeholder="•••••••••••"
            autoComplete="new-password"
          />
        </FormField>
      </DialogBody>
      <Footer>
        <Button type="submit" size="xs" loading={pending} loadingText="Changing…">
          Change Password
        </Button>
      </Footer>
    </form>
  )
}

const tooShort = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`

/** Close + the step's primary action. */
function Footer({ children }: { children: ReactNode }) {
  return (
    <DialogFooter>
      <DialogClose asChild>
        <Button variant="secondary" size="xs">
          Close
        </Button>
      </DialogClose>
      {children}
    </DialogFooter>
  )
}
