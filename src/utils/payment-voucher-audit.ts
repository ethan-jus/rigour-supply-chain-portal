import { displayVoucherPaidTime } from './payment-voucher-rows'
import type { AuditGroup } from '@/api/core/payment-voucher-audit'
import { displayDateTime } from './business-date'
export const auditResultLabels: Record<string, string> = {
  EXCESS: '疑似重复计入',
  AMOUNT_MISMATCH: '回款与凭证不符',
  CONFLICT: '凭证金额冲突',
  IMAGE_REUSE: '同图复用待核',
  PENDING_ALLOCATION: '待核分配',
  MISSING_EVIDENCE: '待补付款凭证',
  PENDING_RECOGNITION: '凭证待识别',
  MISSING_TRANSACTION: '待补完整单号',
  UNALLOCATED: '尚有未分配金额',
  BALANCED: '正常（自动核对）',
  TOLERATED: '正常（差额≤5元）',
  REVIEWED_NORMAL: '正常（人工核查）',
  REVIEW_REQUIRED: '数据变化待复核',
  CONFIRMED_DUPLICATE: '已确认重复计入',
}
export const auditConclusionLabels: Record<string, string> = {
  NORMAL: '确认正常',
  NORMAL_COMBINED: '正常合并付款',
  CONFIRMED_DUPLICATE: '确认重复计入',
  NEED_EVIDENCE: '待补凭证',
}
export function isAuditNormal(group: AuditGroup) {
  return !group.reviewStale && ['BALANCED', 'TOLERATED', 'REVIEWED_NORMAL'].includes(group.result)
}
export function applyAuditReview(group: AuditGroup, review: AuditGroup['reviews'][number]) {
  group.reviews.unshift(review)
  group.reviewStale = review.fingerprint !== group.fingerprint
  group.result = group.reviewStale
    ? 'REVIEW_REQUIRED'
    : ['NORMAL', 'NORMAL_COMBINED'].includes(review.conclusion)
      ? 'REVIEWED_NORMAL'
      : review.conclusion === 'CONFIRMED_DUPLICATE'
        ? 'CONFIRMED_DUPLICATE'
        : 'MISSING_EVIDENCE'
  group.reasons = [
    group.reviewStale
      ? '关联回款或凭证已变化，请重新核查'
      : `${auditConclusionLabels[review.conclusion]}：${review.note}`,
  ]
}
export function filterAuditGroups(
  groups: AuditGroup[],
  filters: {
    status?: string
    result: string
    keyword: string
    salesperson: string
    customer: string
    dates: string[]
    review: string
  },
) {
  return groups.filter((g) => {
    const normal = isAuditNormal(g)
    if (filters.status === 'ATTENTION' && normal) return false
    if (filters.status === 'NORMAL' && !normal) return false
    if (filters.status === 'PENDING' && (normal || g.result === 'CONFIRMED_DUPLICATE')) return false
    if (filters.status === 'CONFIRMED_DUPLICATE' && g.result !== 'CONFIRMED_DUPLICATE') return false
    if (filters.result === 'ATTENTION' ? normal : filters.result && filters.result !== g.result)
      return false
    if (filters.review === 'PENDING' && g.reviews.length && !g.reviewStale) return false
    if (filters.review === 'STALE' && !g.reviewStale) return false
    if (
      filters.keyword &&
      ![g.transactionNo, ...g.payments.flatMap((p) => [p.paymentNo, p.orderNo])].some((s) =>
        s?.includes(filters.keyword.trim()),
      )
    )
      return false
    // 先聚合所有月份，再选出含符合条件回款的组；不截断金额。
    return g.payments.some(
      (p) =>
        (!filters.salesperson || p.salesperson?.includes(filters.salesperson)) &&
        (!filters.customer || p.customer?.includes(filters.customer)) &&
        (!filters.dates.length ||
          (!!p.time &&
            displayDateTime(p.time).slice(0, 10) >= filters.dates[0] &&
            displayDateTime(p.time).slice(0, 10) <= filters.dates[1])),
    )
  })
}

/** 保持同一订单的城市、业务员与订单号逐行对应。 */
export function auditOrders(group: AuditGroup) {
  return [...new Map(group.payments.map((p) => [p.orderId, p])).values()]
}
export function auditPaidTimes(group: AuditGroup) {
  const normalize = (s: string | null) => s?.trim().toUpperCase()
  return [
    ...new Set(
      group.payments
        .filter((p) => !p.excluded)
        .flatMap((p) =>
          p.evidence
            .filter(
              (e) =>
                e.paidTime &&
                (group.kind === 'TRANSACTION'
                  ? normalize(e.transactionNo) === normalize(group.transactionNo)
                  : group.kind === 'IMAGE'
                    ? e.key === group.imageKey
                    : true),
            )
            .map((e) => displayVoucherPaidTime(e)),
        ),
    ),
  ].sort()
}
export function auditAmounts(groups: AuditGroup[], allGroups: AuditGroup[]) {
  const cents = (v: number) => Math.round(v * 100)
  const payments = new Map(
    groups.flatMap((g) => g.payments.filter((p) => !p.excluded).map((p) => [p.id, p] as const)),
  )
  const unresolved = new Set(
    allGroups.filter((g) => !isAuditNormal(g)).flatMap((g) => g.payments.map((p) => p.id)),
  )
  const normal = new Set(
    allGroups.filter(isAuditNormal).flatMap((g) => g.payments.map((p) => p.id)),
  )
  const risks = [
    ...new Map(
      groups
        .filter((g) => !isAuditNormal(g) && g.excessAmount != null && cents(g.excessAmount) > 500)
        .map((g) => [g.key, g]),
    ).values(),
  ]
  // 交易线索与同图线索可能覆盖同一回款。连通的重叠线索只取较大超额，避免重复累计。
  const components: { ids: Set<string>; transaction: number; image: number }[] = []
  for (const g of risks) {
    const ids = new Set(g.payments.filter((p) => !p.excluded).map((p) => p.id))
    const overlapping = components.filter((c) => [...ids].some((id) => c.ids.has(id)))
    const component = {
      ids,
      transaction: g.kind === 'TRANSACTION' ? cents(g.excessAmount!) : 0,
      image: g.kind === 'IMAGE' ? cents(g.excessAmount!) : 0,
    }
    for (const c of overlapping) {
      c.ids.forEach((id) => component.ids.add(id))
      component.transaction += c.transaction
      component.image = Math.max(component.image, c.image)
      components.splice(components.indexOf(c), 1)
    }
    components.push(component)
  }
  return {
    total: [...payments.values()].reduce((sum, p) => sum + cents(p.amount), 0) / 100,
    problem: components.reduce((sum, c) => sum + Math.max(c.transaction, c.image), 0) / 100,
    correct:
      [...payments.values()]
        .filter((p) => normal.has(p.id) && !unresolved.has(p.id))
        .reduce((sum, p) => sum + cents(p.amount), 0) / 100,
  }
}
