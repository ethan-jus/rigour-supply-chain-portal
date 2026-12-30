import type { AuditGroup, AuditPayment, PaymentAuditState, VoucherFact } from '@/api/core/payment-voucher-audit'
import { displayDateTime } from './business-date'
import { businessDictionaryLabel } from './business-dictionary'
export const auditStatusLabel = (code: string) => businessDictionaryLabel('ORDER', 'PAYMENT_VOUCHER_AUDIT_STATUS', code)
export const auditReasonLabel = (code: string) => businessDictionaryLabel('ORDER', 'PAYMENT_VOUCHER_AUDIT_REASON', code)
export function auditConclusionLabel(code?: string) {
  const normalized = code === 'NORMAL_COMBINED' ? 'NORMAL' : code === 'CONFIRMED_DUPLICATE' ? 'ABNORMAL' : code === 'NEED_EVIDENCE' ? 'PENDING_REVIEW' : code
  return normalized ? auditStatusLabel(normalized) : '—'
}
export function filterAuditGroups(groups: AuditGroup[], filters: { result: string; keyword: string; salesperson: string; customer: string; dates: string[]; review: string; reason?: string; voucherDates?: string[]; city?: string }, areaLabel?: (code: string) => string) {
  const city = filters.city?.trim()
  return groups.filter(g => {
    if (filters.result === 'ATTENTION' ? g.auditStatusCode === 'NORMAL' : filters.result && filters.result !== g.auditStatusCode) return false
    if (filters.reason && !g.reasonCodes.includes(filters.reason)) return false
    if (filters.review === 'PENDING' && g.reviews.length && !g.reviewStale) return false
    if (filters.review === 'STALE' && !g.reviewStale) return false
    if (filters.keyword && ![g.transactionNo, ...g.payments.flatMap(p => [p.paymentNo, p.orderNo])].some(s => s?.includes(filters.keyword.trim()))) return false
    // 先聚合所有月份，再选出含符合条件回款的组；不截断金额。
    return g.payments.some(p =>
      (!city || (!!p.regionCode && (p.regionCode.includes(city) || areaLabel?.(p.regionCode).includes(city)))) &&
      (!filters.salesperson || p.salesperson?.includes(filters.salesperson)) && (!filters.customer || p.customer?.includes(filters.customer)) && (!filters.voucherDates?.length || matchedVoucherTimes(g, p).some(e => displayDateTime(e.paidTime).slice(0, 10) >= filters.voucherDates![0] && displayDateTime(e.paidTime).slice(0, 10) <= filters.voucherDates![1])) && (!filters.dates.length || (!!p.time && displayDateTime(p.time).slice(0, 10) >= filters.dates[0] && displayDateTime(p.time).slice(0, 10) <= filters.dates[1])))
  })
}

export function voucherTimeText(value?: string | null, precision?: string | null) {
  const text = displayDateTime(value)
  return precision === 'DAY' ? text.slice(0, 10) : precision === 'MINUTE' ? text.slice(0, 16) : text
}
function imageIdentity(key: string) {
  if (!key.includes('/fund-attachments/') && !key.includes('/voucher-audit-20261009/')) return key
  return key.match(/(?:^|\/)([a-f0-9]{64})\.[a-z0-9]+$/i)?.[1]?.toLowerCase() || key
}
export function matchedVoucherTimes(group: AuditGroup, payment?: AuditPayment) {
  return (payment ? [payment] : group.payments).filter(p => !p.excluded).flatMap(p => p.evidence.filter(e =>
    !!e.paidTime && Number.isFinite(Date.parse(e.paidTime)) && p.attachmentKeys.includes(e.key) &&
    (group.kind === 'TRANSACTION' ? e.transactionNo?.trim().toUpperCase() === group.transactionNo?.trim().toUpperCase()
      : group.kind === 'IMAGE' ? !!group.imageKey && imageIdentity(e.key) === imageIdentity(group.imageKey) : true)))
}
export function voucherTimeLabels(group: AuditGroup) {
  return [...new Set(matchedVoucherTimes(group).map(e => voucherTimeText(e.paidTime, e.paidTimePrecision)))].sort()
}
export function sortVoucherGroups(groups: AuditGroup[], direction: string | null) {
  if (!direction) return groups
  const value = (g: AuditGroup) => {
    const times = matchedVoucherTimes(g).map(e => Date.parse(e.paidTime!))
    return times.length ? (direction === 'ascending' ? Math.min(...times) : Math.max(...times)) : null
  }
  return [...groups].sort((a, b) => {
    const x = value(a), y = value(b)
    if (x === null || y === null) return x === y ? a.key.localeCompare(b.key) : x === null ? 1 : -1
    return (direction === 'ascending' ? x - y : y - x) || a.key.localeCompare(b.key)
  })
}

/** 金额按回款 ID 去重。筛选后仍检查该回款在其他组是否存在未结论的核查。 */
export function auditAmounts(groups: AuditGroup[], allGroups: AuditGroup[]) {
  const cents = (amount: number) => Math.round(amount * 100)
  const normal = (g: AuditGroup) => !g.reviewStale && g.auditStatusCode === 'NORMAL'
  const values = new Map<string, number>()
  const unresolved = new Set<string>()
  for (const group of allGroups) {
    if (!normal(group)) for (const p of group.payments) if (!p.excluded) unresolved.add(p.id)
  }
  // 交易与同图两种线索按共享回款合并。按分计算，重叠线索不重复累加。
  type Risk = { ids: Set<string>; transaction: number; image: number }
  const byId = new Map<string, Risk>()
  const seen = new Set<string>()
  for (const g of groups) {
    const payments = g.payments.filter(p => !p.excluded)
    for (const p of payments) values.set(p.id, cents(p.amount))
    const excess = cents(g.excessAmount ?? 0)
    if (normal(g) || excess <= 500 || !payments.length || seen.has(g.key)) continue
    seen.add(g.key)
    const joined = new Set<Risk>()
    for (const p of payments) {
      const previous = byId.get(p.id)
      if (previous) joined.add(previous)
    }
    let risk: Risk = { ids: new Set(), transaction: 0, image: 0 }
    for (const other of joined) if (other.ids.size > risk.ids.size) risk = other
    for (const other of joined) {
      if (risk === other) continue
      for (const id of other.ids) { byId.set(id, risk); risk.ids.add(id) }
      risk.transaction += other.transaction
      risk.image = Math.max(risk.image, other.image)
    }
    for (const p of payments) { byId.set(p.id, risk); risk.ids.add(p.id) }
    if (g.kind === 'TRANSACTION') risk.transaction += excess
    if (g.kind === 'IMAGE') risk.image = Math.max(risk.image, excess)
  }
  let total = 0, correct = 0, problem = 0
  for (const [id, amount] of values) {
    total += amount
    if (!unresolved.has(id)) correct += amount
  }
  for (const risk of new Set(byId.values())) problem += Math.max(risk.image, risk.transaction)
  return { total: total / 100, correct: correct / 100, problem: problem / 100 }
}

/** 一张凭证一行。老版本没有对应关系时，不能把任意单号配给原图日期或金额。 */
export function paymentVoucherRows(
  payment: { transactionNo?: string | null; voucherTransactionNos?: string[] },
  state?: PaymentAuditState,
): VoucherFact[] {
  const rows: VoucherFact[] = state?.voucherFacts?.length
    ? [...state.voucherFacts]
    : [...(state?.voucherTimes || [])]
  const known = new Set(rows.map(row => row.transactionNo?.trim()).filter(Boolean))
  for (const value of [payment.transactionNo, ...(payment.voucherTransactionNos || [])]) {
    const number = value?.trim()
    if (number && !known.has(number)) {
      rows.push({ transactionNo: number })
      known.add(number)
    }
  }
  return rows.length ? rows : [{}]
}
