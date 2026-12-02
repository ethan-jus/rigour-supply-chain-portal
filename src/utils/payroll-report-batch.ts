import type {
  PayrollCommissionReview,
  PayrollExportReference,
  PayrollPerformanceExport,
  PayrollQuery,
  PayrollRecord,
} from '@/api/core/payroll'
import { ApiError, errorMessage } from '@/api/core/error'

const reportBatchSize = 20
type ReportRow = PayrollPerformanceExport | PayrollCommissionReview
type ReportRead<T> = (query: PayrollQuery, signal: AbortSignal) => Promise<T[]>
type ReportFilters = Omit<PayrollQuery, 'begin' | 'step' | 'payrollIds'> & { month: string }

async function retryRead<T>(
  read: () => Promise<T>,
  onRetry: () => void,
  signal: AbortSignal,
  retryAuthorization = false,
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
        (retryAuthorization && error.code === 'IAM_AUTHORIZATION_CHANGED') ||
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

export async function readPayrollReportBatches<T extends ReportRow>(
  references: PayrollExportReference[],
  filters: ReportFilters,
  readRecords: ReportRead<PayrollRecord>,
  readFacts: ReportRead<T>,
  progress: (completed: number, retrying: boolean) => void,
  signal: AbortSignal,
): Promise<{ records: PayrollRecord[]; facts: T[] }> {
  if (
    new Set(references.map((row) => row.id)).size !== references.length ||
    references.some((row) => row.month !== filters.month)
  )
    throw new Error('待导出的工资单重复或月份不一致，请刷新后重试')

  const output = { records: [] as PayrollRecord[], facts: [] as T[] }
  for (let begin = 0; begin < references.length; begin += reportBatchSize) {
    signal.throwIfAborted()
    const batch = references.slice(begin, begin + reportBatchSize)
    const query = {
      ...filters,
      begin: 0,
      step: reportBatchSize,
      payrollIds: batch.map((row) => row.id),
    }
    const onRetry = () => progress(begin, true)
    try {
      const records = orderedRows(
        batch,
        await retryRead(() => readRecords(query, signal), onRetry, signal),
        (row) => row.id,
        (row, ref) =>
          row.revision === ref.revision &&
          row.month === ref.month &&
          row.employeeCode === ref.employeeCode,
        '所选工资单已变更，请刷新后重新导出',
      )
      signal.throwIfAborted()
      const fingerprints = new Map(
        records.map((row) => [row.id, row.calculation.sourceFingerprint]),
      )
      const facts = orderedRows(
        batch,
        await retryRead(() => readFacts(query, signal), onRetry, signal, true),
        (row) => row.payrollId,
        (row, ref) =>
          row.payrollRevision === ref.revision &&
          row.month === ref.month &&
          row.employeeCode === ref.employeeCode &&
          (!('sourceFingerprint' in row) || row.sourceFingerprint === fingerprints.get(ref.id)),
        '业绩来源与所选工资单不一致，请刷新后重新导出',
      )
      signal.throwIfAborted()
      output.records.push(...records)
      output.facts.push(...facts)
      progress(output.records.length, false)
    } catch (error) {
      signal.throwIfAborted()
      const batchNumber = Math.floor(begin / reportBatchSize) + 1
      throw new Error(
        `第 ${batchNumber} 批读取失败，已读取 ${begin} / ${references.length} 人。${errorMessage(error, '请稍后重新导出')}`,
      )
    }
  }
  return output
}
