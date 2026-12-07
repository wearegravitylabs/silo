import { createContext, useContext, type ReactNode } from 'react'

const ReadOnlyContext = createContext(false)

/**
 * Marks everything inside as look-only (a viewer of a shared portfolio): components read it with `useReadOnly` and
 * leave out their add, edit, delete, upload and move controls. The API refuses those changes anyway.
 */
export function ReadOnly({ value, children }: { value: boolean; children: ReactNode }) {
  return <ReadOnlyContext value={value}>{children}</ReadOnlyContext>
}

/** True inside a look-only portfolio. */
export const useReadOnly = () => useContext(ReadOnlyContext)
