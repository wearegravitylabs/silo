// The vault's encryption, all in the browser (WebCrypto). The API never sees the password or the vault key:
//  - a random vault key (AES-GCM, 256-bit) encrypts each file, with a new IV per file;
//  - the password, through PBKDF2 with a random salt, gives a wrapping key (which encrypts the vault key: the
//    "wrapped key" the API keeps) and a verifier (the API keeps only its hash, and checks it before handing the wrapped
//    key back).
// A forgotten password can't be got round: without it the vault key, and so the files, can't be opened.

/** How the password is stretched into keys; kept with the vault so it can change for new vaults. */
export interface Kdf {
  name: 'PBKDF2'
  hash: 'SHA-256'
  iterations: number
}

/** How a file was encrypted, stored with it. */
export interface FileEncryption {
  alg: 'AES-GCM'
  /** base64 */
  iv: string
  key_version: number
}

/** What the API keeps to let the password open the vault again. */
export interface VaultSetup {
  /** base64(IV ‖ AES-GCM(vault key)) */
  wrapped_key: string
  /** base64 */
  salt: string
  kdf: Kdf
  /** base64; the API stores only its hash */
  verifier: string
}

export const DEFAULT_KDF: Kdf = { name: 'PBKDF2', hash: 'SHA-256', iterations: 600_000 }

const IV_BYTES = 12
const SALT_BYTES = 16

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length))

/** The password's wrapping key and verifier, for this salt and KDF. */
async function fromPassword(password: string, salt: string, kdf: Kdf) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: kdf.hash, iterations: kdf.iterations, salt: fromBase64(salt) }, base, 512),
  )
  const wrappingKey = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt'])
  return { wrappingKey, verifier: toBase64(bits.slice(32)) }
}

/** Locks `key` with a key from `password` and a fresh salt: what the API keeps. */
async function wrap(key: CryptoKey, password: string, kdf: Kdf): Promise<VaultSetup> {
  const salt = toBase64(random(SALT_BYTES))
  const { wrappingKey, verifier } = await fromPassword(password, salt, kdf)
  const iv = random(IV_BYTES)
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', key))
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrappingKey, raw))
  const wrapped = new Uint8Array(IV_BYTES + sealed.length)
  wrapped.set(iv)
  wrapped.set(sealed, IV_BYTES)
  return { wrapped_key: toBase64(wrapped), salt, kdf, verifier }
}

/** A new vault: a random vault key, and the setup that lets `password` open it again. */
export async function createVault(password: string, kdf: Kdf = DEFAULT_KDF) {
  // Extractable so it can be wrapped again when the password changes.
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  return { key, setup: await wrap(key, password, kdf) }
}

/** The verifier that proves `password` to the API (sent to /unlock), for the vault's salt and KDF. */
export async function verifierFor(password: string, vault: { salt: string; kdf: Kdf }) {
  return (await fromPassword(password, vault.salt, vault.kdf)).verifier
}

/** Opens the wrapped vault key with `password`. Rejects with "Incorrect password" when it doesn't open. */
export async function unwrapKey(wrappedKey: string, password: string, vault: { salt: string; kdf: Kdf }) {
  const { wrappingKey } = await fromPassword(password, vault.salt, vault.kdf)
  const wrapped = fromBase64(wrappedKey)
  try {
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: wrapped.slice(0, IV_BYTES) }, wrappingKey, wrapped.slice(IV_BYTES))
    return await crypto.subtle.importKey('raw', raw, 'AES-GCM', true, ['encrypt', 'decrypt'])
  } catch {
    throw new Error('Incorrect password')
  }
}

/** The same vault key locked with a new password (and a new salt), for a change of password. */
export const rewrapKey = (key: CryptoKey, newPassword: string, kdf: Kdf = DEFAULT_KDF) => wrap(key, newPassword, kdf)

/** A file's encrypted bytes, and how they were encrypted (sent with the upload). */
export async function encryptFile(key: CryptoKey, keyVersion: number, file: Blob) {
  const iv = random(IV_BYTES)
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await file.arrayBuffer())
  const encryption: FileEncryption = { alg: 'AES-GCM', iv: toBase64(iv), key_version: keyVersion }
  return { data: new Blob([sealed], { type: 'application/octet-stream' }), encryption }
}

/** A file's original bytes. Rejects when the key or the bytes don't match. */
export async function decryptFile(key: CryptoKey, data: ArrayBuffer, encryption: FileEncryption) {
  try {
    return await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(encryption.iv) }, key, data)
  } catch {
    throw new Error('This file couldn’t be decrypted')
  }
}
