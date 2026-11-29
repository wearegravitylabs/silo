import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { getErrorMessage } from '@/lib/api-client'
import { DOCUMENT_MAX_BYTES, DOCUMENT_MAX_LABEL } from '@/lib/uploads'

/** A file still uploading: its share done so far (0–1). */
export interface PendingUpload {
  id: string
  file_name: string
  file_size: number
  progress: number
}

/** Sends one file, reporting progress 0–1; rejects with an AbortError when `signal` aborts. */
export type SendDocument = (file: File, onProgress: (progress: number) => void, signal: AbortSignal) => Promise<unknown>

/**
 * Document uploads with progress, for every place that takes documents (asset, debt, vault): each file is listed in
 * `uploads` until it's done (then `onUploaded`, e.g. a refetch), `cancel` aborts one. Files over the API's limit
 * aren't sent; they, and failed uploads, show an error toast.
 */
export function useDocumentUploads(send: SendDocument, onUploaded: () => unknown) {
  const [uploads, setUploads] = useState<PendingUpload[]>([])
  const controllers = useRef(new Map<string, AbortController>())
  const drop = (id: string) => {
    controllers.current.delete(id)
    setUploads((list) => list.filter((u) => u.id !== id))
  }

  const upload = (file: File) => {
    if (file.size > DOCUMENT_MAX_BYTES) {
      toast.error(`${file.name} is over ${DOCUMENT_MAX_LABEL}`)
      return
    }
    const id = crypto.randomUUID()
    const controller = new AbortController()
    controllers.current.set(id, controller)
    setUploads((list) => [{ id, file_name: file.name, file_size: file.size, progress: 0 }, ...list])
    send(file, (progress) => setUploads((list) => list.map((u) => (u.id === id ? { ...u, progress } : u))), controller.signal)
      .then(() => onUploaded())
      .catch((e) => e?.name !== 'AbortError' && toast.error(getErrorMessage(e, `Couldn’t upload ${file.name}. Try again.`)))
      .finally(() => drop(id))
  }

  return { uploads, upload, cancel: (id: string) => controllers.current.get(id)?.abort() }
}
