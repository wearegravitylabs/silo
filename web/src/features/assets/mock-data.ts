import type { AddressSuggestion } from './types'

// Address search has no endpoint yet (TODO: Google Places via the backend); these stand in for it.

/** Addresses the mock "Google Places" can suggest (the design's two first). */
export const MOCK_ADDRESSES: AddressSuggestion[] = [
  '123, Abc road, London, United Kingdom',
  '123, Abc road, London Area, United Kingdom',
  '12 Admiralty Way, Lekki Phase 1, Lagos, Nigeria',
  '4 Bourdillon Road, Ikoyi, Lagos, Nigeria',
  '27 Aminu Kano Crescent, Wuse 2, Abuja, Nigeria',
  '221B Baker Street, London, United Kingdom',
  '10 Downing Street, London, United Kingdom',
  '350 Fifth Avenue, New York, NY, United States',
  '1600 Amphitheatre Parkway, Mountain View, CA, United States',
  '1 Infinite Loop, Cupertino, CA, United States',
  '88 Queensway, Admiralty, Hong Kong',
  '5 Rue de Rivoli, Paris, France',
].map((description, i) => ({ id: `place-${i + 1}`, description }))
