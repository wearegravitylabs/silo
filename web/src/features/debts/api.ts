import { api, uploadWithProgress } from '@/lib/api-client'
import { downloadApiFile } from '@/lib/download'
import { fromApiFolderId } from '@/lib/folders'
import {
  createRule,
  deleteRule,
  listRules,
  noteBody,
  noteTags,
  ruleDays,
  toggleRule,
  updateRule,
  type ApiDocument,
  type ApiNote,
  type ApiRule,
} from '@/lib/item-api'
import { periodDays, type ChartPeriod } from '@/lib/periods'
import type {
  CreateDebtInput,
  Debt,
  DebtDocument,
  DebtHistoryEntry,
  DebtNote,
  DebtNoteInput,
  DebtRule,
  DebtRuleInput,
  DebtsOverview,
} from './types'

// Debts are the API's. TODO: the API's debts lack needs_attention (false here).
// ─── API shapes ───────────────────────────────────────────────────────────────

type ApiDebt = Omit<Debt, 'folder_id' | 'change_pct_1m' | 'needs_attention' | 'icon' | 'start_date' | 'payoff_date'> & {
  icon?: string | null
  folder_id?: string | null
  change_pct_1m?: number | null
  start_date?: string | null
  payoff_date?: string | null
}

/** A debt from the API's shape (also what a public link sends). */
export const toDebt = (d: ApiDebt): Debt => ({
  ...d,
  folder_id: fromApiFolderId(d.folder_id),
  frequency: d.frequency ?? '',
  start_date: d.start_date ?? null,
  payoff_date: d.payoff_date ?? null,
  change_pct_1m: d.change_pct_1m ?? null,
  needs_attention: false,
  icon: d.icon || null,
})

const debtsPath = (portfolioId: string) => `/portfolios/${portfolioId}/debts`

// ─── Debts page ───────────────────────────────────────────────────────────────

/** The portfolio's debt total (owned share) in its base currency, and its change over the last month. */
export const getDebtsOverview = async (portfolioId: string, currency: string): Promise<DebtsOverview> => {
  const o = await api<{ currency: string; total: number; change_amount_1m: number | null; change_pct_1m: number | null }>(
    `${debtsPath(portfolioId)}/overview`,
  )
  const change = o.change_amount_1m != null && o.change_pct_1m != null ? { amount: o.change_amount_1m, pct: o.change_pct_1m } : null
  return { currency: o.currency || currency, total: o.total, change }
}

/** Downloads every debt in the portfolio as a CSV file. */
export const exportDebts = async (portfolioId: string) => {
  await downloadApiFile(`${debtsPath(portfolioId)}/export`, 'debts.csv')
}

/** A folder's debts; no folder lists every debt in the portfolio. */
export const listDebts = async (portfolioId: string, folderId?: string): Promise<Debt[]> => {
  const list = await api<ApiDebt[] | null>(debtsPath(portfolioId), { params: { folder_id: folderId || undefined } })
  return (list ?? []).map(toDebt)
}

/** Files a debt in another folder. */
export const moveDebt = async (portfolioId: string, debtId: string, folderId: string): Promise<Debt> =>
  toDebt(await api<ApiDebt>(`${debtsPath(portfolioId)}/${debtId}`, { method: 'PATCH', body: { folder_id: folderId } }))

/** Adds a debt at its balance (what's owed now is also what was borrowed). A real one goes in a folder. */
export const createDebt = async (portfolioId: string, input: CreateDebtInput): Promise<Debt> => {
  if (!input.folder_id) throw new Error('Create a folder for this debt first')
  const { icon, frequency, ...rest } = input
  const body = { ...rest, principal: input.balance, frequency: frequency || undefined, icon: icon ?? undefined }
  return toDebt(await api<ApiDebt>(debtsPath(portfolioId), { method: 'POST', body }))
}

export const deleteDebt = async (portfolioId: string, debtId: string) => {
  await api(`${debtsPath(portfolioId)}/${debtId}`, { method: 'DELETE' })
  return null
}

const newest = <T extends { created_at: string }>(list: T[]) => [...list].sort((a, b) => b.created_at.localeCompare(a.created_at))

// ─── Detail panel: API ────────────────────────────────────────────────────────
// The panel shows the debt's own currency, owned share, like the table; its balance history is the API's, in the
// portfolio's currency. A typed balance is the owned share in the debt's currency, so it's saved as the whole balance.

const debtPath = (portfolioId: string, debtId: string) => `${debtsPath(portfolioId)}/${debtId}`
const getDebt = async (portfolioId: string, debtId: string) => toDebt(await api<ApiDebt>(debtPath(portfolioId, debtId)))
const ownedShare = (d: Debt) => d.ownership_pct / 100

/** Sets the whole debt's balance so the owned share comes to `owned`, as of `date`; `note` labels it in the history. */
const setOwnedBalance = (portfolioId: string, d: Debt, owned: number, date: string, note: 'Repayment' | 'Adjustment') =>
  api(debtPath(portfolioId, d.id), {
    method: 'PATCH',
    body: { balance: owned / (ownedShare(d) || 1), balance_date: date, balance_note: note },
  })

interface ApiBalance {
  id: string
  debt_id: string
  /** create: the opening balance, written when the debt was added; manual: one the user entered */
  source: string
  note?: string
  recorded_at: string
  /** The owned share then, in `converted_currency` */
  owned_balance_converted: number
  converted_currency: string
  /** The move from the entry before; null for the first */
  change_amount: number | null
}

/** The API's balance entries since `from`, oldest first. */
const balanceHistory = async (portfolioId: string, debtId: string, from: Date) =>
  [
    ...((await api<ApiBalance[] | null>(`${debtPath(portfolioId, debtId)}/balance-history`, {
      params: { from: from.toISOString() },
    })) ?? []),
  ].sort((x, y) => x.recorded_at.localeCompare(y.recorded_at))

/** An entry as the History tab shows it: the opening balance, a repayment (saved as one), or an adjustment. */
const toEntry = (b: ApiBalance, i: number, all: ApiBalance[]): DebtHistoryEntry => ({
  id: b.id,
  debt_id: b.debt_id,
  kind: b.source === 'create' ? 'initial' : b.note === 'Repayment' ? 'repayment' : 'adjustment',
  date: b.recorded_at.slice(0, 10),
  balance: b.owned_balance_converted,
  previous: i ? all[i - 1].owned_balance_converted : null,
  change: b.change_amount,
  currency: b.converted_currency,
  created_at: b.recorded_at,
})

// Auto-Pilot pays a debt down ("remove" from its balance) or adds to it.
const toRule = (r: ApiRule): DebtRule => ({
  id: r.id,
  debt_id: r.target_id,
  action: r.action === 'remove' ? 'payment' : 'add',
  amount: r.amount,
  frequency: r.frequency,
  ...ruleDays(r),
  is_active: r.is_active,
  created_at: r.created_at,
})

const toNote = (n: ApiNote & { debt_id: string }): DebtNote => ({
  id: n.id,
  debt_id: n.debt_id,
  title: n.title,
  content: n.content,
  tags: noteTags(n),
  created_at: n.created_at,
})

const toDocument = ({ id, debt_id, file_name, file_size, uploaded_at }: ApiDocument & { debt_id: string }): DebtDocument => ({
  id,
  debt_id,
  file_name,
  file_size,
  uploaded_at,
})

// ─── Detail panel: exports ───────────────────────────────────────────────────

/** Newest first, as the History tab lists them. */
export const listDebtHistory = async (portfolioId: string, debtId: string): Promise<DebtHistoryEntry[]> => {
  return (await balanceHistory(portfolioId, debtId, new Date(0))).map(toEntry).reverse()
}

/** The balance over the period: the API's entries in it, in the portfolio's currency. */
export const getDebtChart = async (portfolioId: string, debtId: string, period: ChartPeriod) => {
  const entries = await balanceHistory(portfolioId, debtId, new Date(Date.now() - periodDays(period) * 86_400_000))
  return {
    currency: entries[0]?.converted_currency ?? null,
    points: entries.map((b) => ({ date: b.recorded_at, value: b.owned_balance_converted })),
  }
}

/** A repayment lowers the balance by `amount` (not below zero). */
export const addDebtRepayment = async (portfolioId: string, debtId: string, { amount, date }: { amount: number; date: string }) => {
  const d = await getDebt(portfolioId, debtId)
  await setOwnedBalance(portfolioId, d, Math.max(0, d.owned_balance - amount), date, 'Repayment')
  return null
}

/** Sets the balance to `amount`. */
export const adjustDebtBalance = async (portfolioId: string, debtId: string, { amount, date }: { amount: number; date: string }) => {
  await setOwnedBalance(portfolioId, await getDebt(portfolioId, debtId), amount, date, 'Adjustment')
  return null
}

export const listDebtRules = async (portfolioId: string, debtId: string): Promise<DebtRule[]> => {
  return newest((await listRules(portfolioId, debtId)).map(toRule))
}

/** Adds a repayment rule, or updates one (`ruleId`: remade with its action, since the API can't edit one). */
export const saveDebtRule = async (portfolioId: string, debtId: string, { ruleId, ...input }: DebtRuleInput & { ruleId?: string }) => {
  if (ruleId) await updateRule(portfolioId, ruleId, input)
  else await createRule(portfolioId, { target_id: debtId, target_type: 'debt', action: 'remove', ...input })
  return null
}

export const toggleDebtRule = async (portfolioId: string, ruleId: string) => {
  await toggleRule(portfolioId, ruleId)
  return null
}

export const deleteDebtRule = async (portfolioId: string, ruleId: string) => {
  await deleteRule(portfolioId, ruleId)
  return null
}

export const listDebtNotes = async (portfolioId: string, debtId: string): Promise<DebtNote[]> => {
  const list = (await api<Array<ApiNote & { debt_id: string }> | null>(`${debtPath(portfolioId, debtId)}/notes`)) ?? []
  return newest(list.map(toNote))
}

export const saveDebtNote = async (portfolioId: string, debtId: string, { noteId, ...input }: DebtNoteInput & { noteId?: string }) => {
  const path = `${debtPath(portfolioId, debtId)}/notes${noteId ? `/${noteId}` : ''}`
  await api(path, { method: noteId ? 'PATCH' : 'POST', body: noteBody(input) })
  return null
}

export const deleteDebtNote = async (portfolioId: string, debtId: string, noteId: string) => {
  await api(`${debtPath(portfolioId, debtId)}/notes/${noteId}`, { method: 'DELETE' })
  return null
}

export const listDebtDocuments = async (portfolioId: string, debtId: string): Promise<DebtDocument[]> => {
  const list = (await api<Array<ApiDocument & { debt_id: string }> | null>(`${debtPath(portfolioId, debtId)}/documents`)) ?? []
  return list.map(toDocument).sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at))
}

/** Uploads with progress 0–1; abort with `signal`. */
export const uploadDebtDocument = async (
  portfolioId: string,
  debtId: string,
  file: File,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
) => {
  const path = `${debtPath(portfolioId, debtId)}/documents`
  return toDocument(await uploadWithProgress<ApiDocument & { debt_id: string }>(path, file, onProgress, signal))
}

/** A link to open the file: a short-lived signed URL from the API. */
export const getDebtDocumentUrl = async (portfolioId: string, debtId: string, doc: Pick<DebtDocument, 'id' | 'file_name'>) =>
  (await api<{ url: string }>(`${debtPath(portfolioId, debtId)}/documents/${doc.id}/download-url`)).url

export const deleteDebtDocument = async (portfolioId: string, debtId: string, docId: string) => {
  await api(`${debtPath(portfolioId, debtId)}/documents/${docId}`, { method: 'DELETE' })
  return null
}
