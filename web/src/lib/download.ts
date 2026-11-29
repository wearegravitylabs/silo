import { apiFile } from './api-client'

/** Clicks a link that saves `url` as `fileName`; blob URLs are revoked afterwards. */
function save(url: string, fileName: string) {
  Object.assign(document.createElement('a'), { href: url, download: fileName }).click()
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Saves the file at `url` as `fileName`, without leaving the page. A blob (or data) URL is saved as it is. Any other
 * (a document's signed storage link, on whatever host the API gives) is fetched and saved under `fileName`, since the
 * browser ignores `download` on another origin's link and would open it in place of the app. If the browser may not
 * read it (storage that doesn't allow this site, CORS), it opens in a new tab instead. Rejects when the link answers
 * with an error (e.g. it expired).
 */
export async function downloadUrl(url: string, fileName: string) {
  if (url.startsWith('blob:') || url.startsWith('data:')) return save(url, fileName)
  let res: Response
  try {
    res = await fetch(url, { credentials: 'omit' })
  } catch {
    Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer' }).click()
    return
  }
  if (!res.ok) throw new Error(`Download failed: ${res.status}`)
  save(URL.createObjectURL(await res.blob()), fileName)
}

/** Downloads a file the API sends (e.g. a CSV export) under the name it gives it. Throws ApiError on failure. */
export async function downloadApiFile(path: string, fallbackName: string) {
  const { blob, fileName } = await apiFile(path, fallbackName)
  save(URL.createObjectURL(blob), fileName)
}
