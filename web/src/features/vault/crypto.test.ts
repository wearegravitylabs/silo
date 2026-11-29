import { describe, expect, it } from 'vitest'
import { createVault, decryptFile, encryptFile, rewrapKey, unwrapKey, verifierFor, type Kdf } from './crypto'

// Fewer iterations than the real default, so the tests stay quick; the maths is the same.
const FAST: Kdf = { name: 'PBKDF2', hash: 'SHA-256', iterations: 1_000 }
const exported = async (key: CryptoKey) => new Uint8Array(await crypto.subtle.exportKey('raw', key))

describe('vault crypto', () => {
  it('opens the vault key again with the same password', async () => {
    const { key, setup } = await createVault('correct horse', FAST)
    const opened = await unwrapKey(setup.wrapped_key, 'correct horse', setup)
    expect(await exported(opened)).toEqual(await exported(key))
  })

  it('refuses a wrong password', async () => {
    const { setup } = await createVault('correct horse', FAST)
    await expect(unwrapKey(setup.wrapped_key, 'wrong horse', setup)).rejects.toThrow('Incorrect password')
  })

  it('gives the same verifier for the same password, and another for a different one', async () => {
    const { setup } = await createVault('correct horse', FAST)
    expect(await verifierFor('correct horse', setup)).toBe(setup.verifier)
    expect(await verifierFor('wrong horse', setup)).not.toBe(setup.verifier)
  })

  it('never sends the key or password in the setup', async () => {
    const { key, setup } = await createVault('correct horse', FAST)
    const raw = btoa(String.fromCharCode(...(await exported(key))))
    expect(JSON.stringify(setup)).not.toContain(raw)
    expect(JSON.stringify(setup)).not.toContain('correct horse')
  })

  it('encrypts a file so only the vault key decrypts it', async () => {
    const { key } = await createVault('correct horse', FAST)
    const original = new TextEncoder().encode('bank statement, March')
    const { data, encryption } = await encryptFile(key, 1, new Blob([original]))
    expect(encryption).toMatchObject({ alg: 'AES-GCM', key_version: 1 })
    const sealed = await data.arrayBuffer()
    expect(new Uint8Array(sealed)).not.toEqual(original)
    expect(new Uint8Array(await decryptFile(key, sealed, encryption))).toEqual(original)

    const other = (await createVault('another', FAST)).key
    await expect(decryptFile(other, sealed, encryption)).rejects.toThrow('couldn’t be decrypted')
  })

  it('keeps the same vault key when the password changes', async () => {
    const { key, setup } = await createVault('old password', FAST)
    const changed = await rewrapKey(key, 'new password', FAST)
    expect(changed.salt).not.toBe(setup.salt)
    const opened = await unwrapKey(changed.wrapped_key, 'new password', changed)
    expect(await exported(opened)).toEqual(await exported(key))
    await expect(unwrapKey(changed.wrapped_key, 'old password', changed)).rejects.toThrow('Incorrect password')
  })
})
