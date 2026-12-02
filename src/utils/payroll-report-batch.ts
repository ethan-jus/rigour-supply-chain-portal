import type {
  PayrollCommissionReview,
  PayrollExportReference,
  PayrollPerformanceExport,
  PayrollRecord,
} from '@/api/core/payroll'
import { ApiError } from '@/api/core/error'

type ReportRow = PayrollPerformanceExport | PayrollCommissionReview
type PayrollReport<T extends ReportRow> = { records: PayrollRecord[]; facts: T[] }

export async function retryPayrollReportRead<T>(
  read: () => Promise<T>,
  onRetry: () => void,
  signal: AbortSignal,
): Promise<T> {
  try {
    return await read()
  } catch (error) {
    signal.throwIfAborted()
    if (
      !(error instanceof ApiError) ||
      !(
        error.code === 'REQUEST_TIMEOUT' ||
        error.code === 'NETWORK_ERROR' ||
        error.code === 'IAM_AUTHORIZATION_CHANGED' ||
        [502, 503, 504].includes(error.status ?? 0)
      )
    )
      throw error
    onRetry()
    return read()
  }
}

function orderedRows<T>(
  expected: PayrollExportReference[],
  actual: T[],
  getId: (row: T) => string,
  matches: (row: T, reference: PayrollExportReference) => boolean,
  errorMessage: string,
): T[] {
  const byId = new Map(actual.map((row) => [getId(row), row]))
  if (actual.length !== expected.length || byId.size !== expected.length)
    throw new Error(errorMessage)
  return expected.map((reference) => {
    const row = byId.get(reference.id)
    if (!row || !matches(row, reference)) throw new Error(errorMessage)
    return row
  })
}

export function matchPayrollReport<T extends ReportRow>(
  report: PayrollReport<T>,
  month: string,
  selected: PayrollExportReference[],
): PayrollReport<T> {
  const references = selected.length > 0 ? selected : report.records
  if (new Set(references.map((row) => row.id)).size !== references.length ||
    references.some((row) => row.month !== month)) {
    throw new Error('待导出的工资单重复或月份不一致，请刷新后重试')
  }
  const records = orderedRows(references, report.records, (row) => row.id,
    (row, ref) => row.revision === ref.revision && row.month === ref.month && row.employeeCode === ref.employeeCode,
    '所选工资单已变更，请刷新后重新导出')
  const fingerprints = new Map(records.map((row) => [row.id, row.calculation.sourceFingerprint]))
  const facts = orderedRows(references, report.facts, (row) => row.payrollId,
    (row, ref) => row.payrollRevision === ref.revision && row.month === ref.month &&
      row.employeeCode === ref.employeeCode &&
      (!('sourceFingerprint' in row) || row.sourceFingerprint === fingerprints.get(ref.id)),
    '业绩来源与工资单不一致，请刷新后重新导出')
  return { records, facts }
}
