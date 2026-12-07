import { useState } from 'react'
import { CountryPhoneInput } from '@/components/country-phone-input'
import { FieldError } from '@/components/field-error'
import { FormField, FormHeading } from '@/components/form-field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getErrorMessage } from '@/lib/api-client'
import { ALL_COUNTRIES, findCountry, findCountryByDialCode, validatePhoneNumber, type Country } from '@/lib/countries'
import { useMe, useOnboard, useUpdateProfile } from '@/features/account'

const DEFAULT_COUNTRY: Country = findCountry('US') ?? ALL_COUNTRIES[0]

/**
 * Name + phone. Calls onDone once the profile is saved. Coming back (Back from the next step) it starts with what was
 * saved, and saves changes as a profile update; unchanged, it just moves on.
 */
export function ProfileStep({ onDone }: { onDone: () => void }) {
  const { data: me } = useMe() // cached by the route guard
  const [firstName, setFirstName] = useState(me?.first_name ?? '')
  const [lastName, setLastName] = useState(me?.last_name ?? '')
  const [phoneNumber, setPhoneNumber] = useState(me?.phone_number ?? '')
  const [country, setCountry] = useState<Country>(
    (me?.phone_country_code && findCountryByDialCode(me.phone_country_code)) || DEFAULT_COUNTRY,
  )
  const [submitted, setSubmitted] = useState(false)
  const onboard = useOnboard()
  const update = useUpdateProfile()
  const { mutate, isPending, error } = me?.is_onboarded ? update : onboard

  const phoneError = submitted && !validatePhoneNumber(phoneNumber, country) ? 'Enter a valid phone number' : undefined
  const canSubmit = firstName.trim() !== '' && lastName.trim() !== ''

  const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
    e.preventDefault()
    setSubmitted(true)
    if (!canSubmit || !validatePhoneNumber(phoneNumber, country)) return
    const profile = {
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      phone_number: phoneNumber.replace(/\s/g, ''),
      phone_country_code: country.dialCode,
    }
    const unchanged =
      me?.is_onboarded &&
      profile.first_name === me.first_name &&
      profile.last_name === me.last_name &&
      profile.phone_number === me.phone_number &&
      profile.phone_country_code === me.phone_country_code
    if (unchanged) return onDone()
    mutate(profile, { onSuccess: onDone })
  }

  return (
    <div>
      <FormHeading
        className="mb-6 gap-2"
        title="Complete Account Creation"
        subtitle="Provide your basic information to complete your account creation"
      />

      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <FormField label="First Name" htmlFor="first-name">
          <Input
            id="first-name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            placeholder="John"
            autoComplete="given-name"
          />
        </FormField>

        <FormField label="Last Name" htmlFor="last-name">
          <Input
            id="last-name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            placeholder="Doe"
            autoComplete="family-name"
          />
        </FormField>

        <FormField label="Phone Number" htmlFor="phone" error={phoneError}>
          <CountryPhoneInput
            id="phone"
            value={phoneNumber}
            onChange={setPhoneNumber}
            country={country}
            onCountryChange={(c) => {
              setCountry(c)
              setPhoneNumber('')
            }}
            invalid={!!phoneError}
          />
        </FormField>

        {error && <FieldError message={getErrorMessage(error, 'Something went wrong')} />}

        <Button type="submit" size="lg" disabled={!canSubmit} loading={isPending} loadingText="Saving…" className="mt-2 w-full">
          Continue
        </Button>
      </form>
    </div>
  )
}
