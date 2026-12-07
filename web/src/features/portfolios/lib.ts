import type { Currency } from './types'

// Everyday names for pickers ("Naira", not "Nigerian Naira").
const SHORT_NAMES: Record<string, string> = {
  USD: 'Dollar',
  EUR: 'Euro',
  GBP: 'Pounds',
  NGN: 'Naira',
  CAD: 'Canadian Dollar',
  JPY: 'Yen',
}

/** "Naira (NGN)" */
export const currencyLabel = (c: Pick<Currency, 'code' | 'name'>) => `${SHORT_NAMES[c.code] ?? c.name} (${c.code})`
