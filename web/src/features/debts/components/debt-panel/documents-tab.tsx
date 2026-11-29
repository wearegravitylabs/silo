import { DocumentsTabView } from '@/components/documents-tab-view'
import { downloadUrl } from '@/lib/download'
import { getDebtDocumentUrl } from '../../api'
import { useDebtDocumentMutations, useDebtDocuments } from '../../queries'
import type { Debt } from '../../types'

/** Documents tab: the debt's files (download, delete) and uploads in progress; upload with the button or by dropping. */
export function DocumentsTab({ debt, portfolioId }: { debt: Debt; portfolioId: string }) {
  const { data: documents, isPending } = useDebtDocuments(portfolioId, debt.id)
  const { uploads, upload, cancel, remove } = useDebtDocumentMutations(portfolioId, debt.id)
  return (
    <DocumentsTabView
      documents={documents}
      loading={isPending}
      uploads={uploads}
      onUpload={upload}
      onCancelUpload={cancel}
      onDownload={async (doc) => downloadUrl(await getDebtDocumentUrl(portfolioId, debt.id, doc), doc.file_name)}
      deletePending={remove.isPending}
      onDelete={(id, done) => remove.mutate(id, { onSuccess: done })}
    />
  )
}
