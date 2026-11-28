import { apiFile } from './api-client'

/** Saves a URL as `fileName`; blob URLs are revoked afterwards. */
export function downloadUrl(url: string, fileName: string) {
  Object.assign(document.createElement('a'), { href: url, download: fileName }).click()
  if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Downloads a file the API sends (e.g. a CSV export) under the name it gives it. Throws ApiError on failure. */
export async function downloadApiFile(path: string, fallbackName: string) {
  const { blob, fileName } = await apiFile(path, fallbackName)
  downloadUrl(URL.createObjectURL(blob), fileName)
}
