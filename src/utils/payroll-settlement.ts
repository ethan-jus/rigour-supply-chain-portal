import type {
  PayrollCalculation,
  PayrollCollectionEvidence,
  PayrollDetail,
  PayrollRecord,
} from '@/api/core/payroll'
import type { PayBoardEmployee } from '@/api/core/sales-payroll-board'
import { businessMonth } from './business-date'

export const payrollSettlementRule =
  '个人提成、回款和订单相关绩效按业绩所属月份核算。多人回款时，这三项全部归首次整单结清时的最后一位有效回款人，前序回款人不分摊。个人提成按该回款人在结清日的任职部门和当日有效规则计算。'

export const previousCommissionWarning =
  '本单为旧口径快照，请在月度薪酬按结清回款人重新核算后再核对提成'

export function previousCommission(record: PayrollRecord) {
  if (!['READY', 'REVIEW'].includes(record.statusCode)) return false
  const saved = record.calculation
  if (saved.issues?.some((issue) => issue.endsWith('订单日期或原销售归属缺失，无法匹配提成规则'))) return true
  const hasPayer = saved.settledOrders?.some((order) => order.paymentOwnerCode)
  return saved.details?.some((line) => {
    if (line.recipientRoleCode !== 'SALES') return false
    const d = line.trace?.diagnostic
    return d
      ? !!d.closingPayerCode && d.departmentSource !== 'CLOSING_PAYER_ASSIGNMENT'
      : hasPayer
  })
}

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

/** 归属由 HR 核算。看板只去重，同一订单只有已锁定的历史快照允许保留多人份额。 */
export function summarizePayrollOrders(people: PayBoardEmployee[]) {
  type Order = { whole?: number; owners: Map<string, number>; live: boolean }
  const orders = new Map<string, Order>()
  const conflicts = new Set<string>()
  for (const person of people) {
    for (const order of person.orders) {
      if (order.basis == null) continue
      const id = order.id?.replace(/^FULL:/, '') || order.orderNo
      const entry: Order = orders.get(id) ?? { owners: new Map(), live: false }
      const owner = order.paymentOwnerCode
      if (owner) {
        const previous = entry.owners.get(owner)
        if (previous != null && previous !== order.basis) conflicts.add(id)
        entry.owners.set(owner, order.basis)
        if (person.basisSource !== 'SNAPSHOT') entry.live = true
        if (entry.live && entry.owners.size > 1) conflicts.add(id)
      } else if (person.basisSource === 'SETTLEMENT_PAYMENT') {
        conflicts.add(id)
      } else {
        // 老版管理岗可能另有同单整单记录，仅在没有个人回款凭据时使用。
        if (entry.whole != null && entry.whole !== order.basis) conflicts.add(id)
        entry.whole = order.basis
      }
      orders.set(id, entry)
    }
  }
  let total = 0
  for (const entry of orders.values()) {
    if (entry.owners.size) {
      for (const amount of entry.owners.values()) total += amount
    } else total += entry.whole ?? 0
  }
  return {
    count: orders.size,
    total: conflicts.size || people.some((person) => person.basis == null) ? null : total,
    conflicts: conflicts.size,
  }
}
