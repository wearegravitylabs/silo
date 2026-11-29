/** The API's limit for a document upload (vault, asset and debt documents): 50 MB. */
export const DOCUMENT_MAX_BYTES = 50 * 1024 * 1024
export const DOCUMENT_MAX_LABEL = '50MB'

/** Splits picked files into those the API will take and those over the size limit. */
export function checkDocumentSizes(files: Iterable<File>) {
  const accepted: File[] = []
  const tooLarge: File[] = []
  for (const file of files) (file.size > DOCUMENT_MAX_BYTES ? tooLarge : accepted).push(file)
  return { accepted, tooLarge }
}
