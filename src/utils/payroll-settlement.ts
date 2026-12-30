import type {
  PayrollCalculation,
  PayrollCollectionEvidence,
  PayrollDetail,
} from '@/api/core/payroll'
import { businessMonth } from './business-date'

/** 工资快照以北京时间的整单结清日记录业绩。历史凭据缺失时不能用工资月或到账日补齐。 */
export function payrollPerformanceMonth(settledOn?: string | null): string {
  if (!settledOn) return '—'
  try {
    return businessMonth(settledOn)
  } catch {
    return '—'
  }
}

export function payrollCollectionEvidence(calculation: PayrollCalculation) {
  return calculation.settledOrders ?? calculation.performanceDetail?.sources ?? []
}

export function commissionSettlementDate(trace: PayrollDetail['trace']) {
  return trace?.fullyPaidDate || trace?.diagnostic?.fullyPaidDate
}

/** 退货结清可能没有结清回款单，仍须展示退货、红冲等凭据。 */
export function hasSettlementEvidence(row: Partial<PayrollCollectionEvidence>) {
  return !!(
    row.settlementMethod ||
    row.returnNos ||
    row.refundNos ||
    row.reversalNos ||
    row.settlementPaymentNo ||
    row.paymentOwnerCode ||
    row.paymentOwnerName
  )
}
