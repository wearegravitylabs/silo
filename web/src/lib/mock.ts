/**
 * Stand-in latency for in-memory mocks: `const later = mockDelay(500)` then `return later(value)` resolves after
 * 500ms, so loading states show as they would against the API.
 */
export const mockDelay =
  (ms: number) =>
  <T>(value: T) =>
    new Promise<T>((resolve) => setTimeout(() => resolve(value), ms))

/** Stand-in upload progress: reports 0–1 over ~2.5s, then resolves; rejects with an AbortError on `signal`. */
export const mockUploadProgress = (onProgress: (progress: number) => void, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    let progress = 0
    const timer = setInterval(() => {
      progress = Math.min(1, progress + 0.1)
      onProgress(progress)
      if (progress < 1) return
      clearInterval(timer)
      resolve()
    }, 250)
    signal?.addEventListener('abort', () => {
      clearInterval(timer)
      reject(new DOMException('Upload cancelled', 'AbortError'))
    })
  })
