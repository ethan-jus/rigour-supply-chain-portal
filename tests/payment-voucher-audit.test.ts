import { describe, it, expect } from 'vitest'
import { filterAuditGroups, applyAuditReview, auditAmounts, auditPaidTimes, auditOrders, sortAuditGroups } from '../src/utils/payment-voucher-audit'
import type { AuditGroup } from '../src/api/core/payment-voucher-audit'
const g = {
  kind: 'TRANSACTION',
  imageKey: null,
  reasons: [],
  unresolvedPayments: 0,
  fingerprint: 'f',
  key: 'G',
  result: 'EXCESS',
  transactionNo: 'T',
  allocatedAmount: 600,
  voucherAmount: 300,
  excessAmount: 300,
  reviewStale: false,
  reviews: [],
  payments: [
    {
      orderId: '1',
      status: 'CHECKED',
      excluded: false,
      primaryTransaction: 'T',
      attachmentKeys: [],
      evidence: [],
      id: '1',
      paymentNo: 'P1',
      orderNo: 'SO1',
      salesperson: '张三',
      customer: '客户',
      time: '2026-08-01T00:00:00Z',
      amount: 300,
    },
    {
      orderId: '2',
      status: 'CHECKED',
      excluded: false,
      primaryTransaction: 'T',
      attachmentKeys: [],
      evidence: [],
      id: '2',
      paymentNo: 'P2',
      orderNo: 'SO2',
      salesperson: '张三',
      customer: '客户',
      time: '2026-09-02T00:00:00Z',
      amount: 300,
    },
  ],
} as AuditGroup
const filters = {
  result: 'ATTENTION',
  keyword: '',
  salesperson: '',
  customer: '',
  dates: [],
  review: '',
}
describe('voucher audit group filters', () => {
  it('keeps cross-month amounts and linked payments when filtering September', () => {
    const out = filterAuditGroups([g], { ...filters, dates: ['2026-09-01', '2026-09-30'] })
    expect(out[0].allocatedAmount).toBe(600)
    expect(out[0].payments).toHaveLength(2)
  })
  it('hides balanced groups by default but allows explicit selection', () => {
    const balanced = { ...g, result: 'BALANCED' }
    expect(filterAuditGroups([balanced], filters)).toHaveLength(0)
    expect(filterAuditGroups([balanced], { ...filters, result: 'BALANCED' })).toHaveLength(1)
  })
  it('reopens stale reviews and combines customer and salesperson on one matched payment', () => {
    expect(
      filterAuditGroups(
        [
          {
            ...g,
            reviewStale: true,
            reviews: [
              {
                id: 'r',
                fingerprint: 'old',
                conclusion: 'NORMAL_COMBINED',
                note: '已核对',
                actor: 'u',
                time: '2026-09-01T00:00:00Z',
                paymentIds: ['1', '2'],
              },
            ],
          },
        ],
        { ...filters, review: 'PENDING' },
      ),
    ).toHaveLength(1)
    expect(filterAuditGroups([g], { ...filters, salesperson: '李四' })).toHaveLength(0)
  })
  it('all three normal results leave attention and appear in normal results', () => {
    const normal = ['BALANCED', 'TOLERATED', 'REVIEWED_NORMAL'].map((result) => ({ ...g, result }))
    expect(filterAuditGroups(normal, { ...filters, result: '', status: 'ATTENTION' })).toHaveLength(
      0,
    )
    expect(filterAuditGroups(normal, { ...filters, result: '', status: 'NORMAL' })).toHaveLength(3)
    expect(
      filterAuditGroups([{ ...g, result: 'REVIEWED_NORMAL', reviewStale: true }], {
        ...filters,
        result: '',
        status: 'NORMAL',
      }),
    ).toHaveLength(0)
  })
  it('saved normal review immediately leaves pending even before rescan completes', () => {
    const group = { ...g, reviews: [] }
    applyAuditReview(group, {
      id: 'r',
      fingerprint: 'f',
      conclusion: 'NORMAL',
      note: '凭证已核实',
      actor: 'u',
      time: '2026-10-10T00:00:00Z',
      paymentIds: ['1', '2'],
    })
    expect(group.result).toBe('REVIEWED_NORMAL')
    expect(
      filterAuditGroups([group], { ...filters, result: '', status: 'ATTENTION' }),
    ).toHaveLength(0)
    expect(filterAuditGroups([group], { ...filters, result: '', status: 'NORMAL' })).toHaveLength(1)
  })
  it('confirmed problems remain visible and changed review is never normal', () => {
    const group = { ...g, reviews: [] }
    applyAuditReview(group, {
      id: 'r',
      fingerprint: 'f',
      conclusion: 'CONFIRMED_DUPLICATE',
      note: '已确认',
      actor: 'u',
      time: '2026-10-10T00:00:00Z',
      paymentIds: ['1', '2'],
    })
    expect(
      filterAuditGroups([group], { ...filters, result: '', status: 'CONFIRMED_DUPLICATE' }),
    ).toHaveLength(1)
    applyAuditReview(group, {
      id: 's',
      fingerprint: 'old',
      conclusion: 'NORMAL',
      note: '旧依据',
      actor: 'u',
      time: '2026-10-10T00:00:00Z',
      paymentIds: ['1', '2'],
    })
    expect(group.result).toBe('REVIEW_REQUIRED')
    expect(filterAuditGroups([group], { ...filters, result: '', status: 'PENDING' })).toHaveLength(
      1,
    )
  })
})

describe('voucher audit columns and amount totals', () => {
  it('uses only matching original proof times, never receipt time', () => {
    const group = { ...g, payments: [{ ...g.payments[0], evidence: [
      { key: 'a', amount: 300, transactionNo: 'T', note: '', paidTime: '2026-08-03T08:45:38Z' },
      { key: 'b', amount: 100, transactionNo: 'OTHER', note: '', paidTime: '2026-09-30T00:00:00Z' },
    ] }] }
    expect(auditPaidTimes(group)).toEqual(['2026-08-03 16:45:38'])
    expect(auditPaidTimes(g)).toEqual([])
  })
  it('keeps order, city and salesperson aligned and deduplicates installments', () => {
    const rows = auditOrders({ ...g, payments: [
      { ...g.payments[0], city: '长沙市', salesperson: '章可伟' },
      { ...g.payments[0], id: 'installment', city: '长沙市', salesperson: '章可伟' },
      { ...g.payments[1], city: '西安市', salesperson: '马冬平' },
    ] })
    expect(rows.map((p) => [p.orderNo, p.city, p.salesperson])).toEqual([
      ['SO1', '长沙市', '章可伟'], ['SO2', '西安市', '马冬平'],
    ])
  })
  it('deduplicates receipts and overlapping image risks, excludes cancelled amounts', () => {
    const image = { ...g, key: 'image', kind: 'IMAGE', payments: [...g.payments, { ...g.payments[0], id: 'cancelled', excluded: true }] }
    expect(auditAmounts([g, image], [g, image])).toEqual({ total: 600, problem: 300, correct: 0 })
  })
  it('normal and tolerated receipts count as correct, pending does not', () => {
    const normal = { ...g, result: 'REVIEWED_NORMAL' }
    expect(auditAmounts([normal], [normal])).toEqual({ total: 600, problem: 0, correct: 600 })
    const tolerated = { ...g, result: 'TOLERATED', excessAmount: 5 }
    expect(auditAmounts([tolerated], [tolerated]).problem).toBe(0)
    expect(auditAmounts([normal], [normal, { ...g, key: 'pending', result: 'PENDING_ALLOCATION', excessAmount: null }]).correct).toBe(0)
  })
  it('totals every filtered page and preserves known split transaction excesses', () => {
    const groups = Array.from({ length: 31 }, (_, i) => ({ ...g, key: `tx${i}`, payments: g.payments.map((p) => ({ ...p, id: `${i}-${p.id}` })) }))
    expect(auditAmounts(groups, groups)).toEqual({ total: 18600, problem: 9300, correct: 0 })
    expect(auditAmounts([g, { ...g, key: 'second', excessAmount: 10 }], [g]).problem).toBe(310)
  })
})

describe('voucher payment date and city queries', () => {
  const group: AuditGroup = { ...g, payments: g.payments.map((p, i) => ({
    ...p,
    city: i === 0 ? '长沙市' : '西安市',
    salesperson: i === 0 ? '张三' : '李四',
    evidence: [{ key: `proof-${i}`, amount: 300, transactionNo: 'T', note: null,
      paidTime: i === 0 ? '2026-08-31T16:00:00Z' : '2026-09-30T15:59:59Z' }],
  })) }
  const september = ['2026-09-01', '2026-09-30']

  it('filters by image date in China time, independently of system receipt date', () => {
    expect(filterAuditGroups([group], { ...filters, voucherDates: september })).toEqual([group])
    expect(filterAuditGroups([group], { ...filters, voucherDates: ['2026-08-01', '2026-08-31'] })).toEqual([])
    expect(filterAuditGroups([g], { ...filters, voucherDates: september })).toEqual([])
    expect(filterAuditGroups([group], { ...filters, voucherDates: september, dates: ['2026-08-01', '2026-08-31'] })).toEqual([group])
  })

  it('keeps all linked cities and months when one city matches', () => {
    const out = filterAuditGroups([group], { ...filters, city: '长沙市' })
    expect(out).toEqual([group])
    expect(out[0]!.payments).toHaveLength(2)
    expect(auditAmounts(out, [group])).toEqual({ total: 600, problem: 300, correct: 0 })
    expect(filterAuditGroups([group], { ...filters, city: '长沙' })).toEqual([])
  })

  it('requires city, salesperson and voucher date to match the same payment', () => {
    expect(filterAuditGroups([group], { ...filters, city: '长沙市', salesperson: '李四' })).toEqual([])
    expect(filterAuditGroups([group], { ...filters, city: '长沙市', voucherDates: ['2026-09-30', '2026-09-30'] })).toEqual([])
    expect(filterAuditGroups([group], { ...filters, city: '西安市', voucherDates: ['2026-09-30', '2026-09-30'] })).toEqual([group])
  })

  it('ignores unrelated transaction images and cancelled payments', () => {
    const unrelated = { ...group, transactionNo: 'OTHER' }
    expect(filterAuditGroups([unrelated], { ...filters, voucherDates: september })).toEqual([])
    const image = { ...group, kind: 'IMAGE', imageKey: 'proof-0' }
    expect(filterAuditGroups([image], { ...filters, voucherDates: ['2026-09-30', '2026-09-30'] })).toEqual([])
    const cancelled = { ...group, payments: group.payments.map((p) => ({ ...p, excluded: true })) }
    expect(filterAuditGroups([cancelled], { ...filters, voucherDates: september })).toEqual([])
  })

  it('accepts day and minute precision and clears both new filters', () => {
    const day = { ...group, payments: [{ ...group.payments[0]!, evidence: [{
      ...group.payments[0]!.evidence[0]!, paidTimePrecision: 'DAY' as const,
    }] }] }
    expect(filterAuditGroups([day], { ...filters, voucherDates: ['2026-09-01', '2026-09-01'] })).toEqual([day])
    const minute = { ...day, payments: [{ ...day.payments[0]!, evidence: [{
      ...day.payments[0]!.evidence[0]!, paidTimePrecision: 'MINUTE' as const,
    }] }] }
    expect(filterAuditGroups([minute], { ...filters, voucherDates: september })).toEqual([minute])
    expect(filterAuditGroups([g, group], { ...filters, city: '', voucherDates: [] })).toEqual([g, group])
  })

  it('does not bring normal combined payments back into the problem queue', () => {
    const normal = { ...group, result: 'REVIEWED_NORMAL' }
    expect(filterAuditGroups([normal], { ...filters, city: '长沙市', voucherDates: september })).toEqual([])
  })

  it('sorts all results before pagination, keeps missing dates last and does not mutate', () => {
    const rows = Array.from({ length: 35 }, (_, i) => ({ ...group, key: `${i}`, payments: [{
      ...group.payments[0]!, evidence: [{ ...group.payments[0]!.evidence[0]!,
        paidTime: new Date(Date.UTC(2026, 7, i + 1)).toISOString() }],
    }] }))
    const input = [g, ...rows]
    const sorted = sortAuditGroups(input, 'descending')
    expect(sorted.slice(0, 30).map((x) => x.key)).toEqual(rows.slice(5).reverse().map((x) => x.key))
    expect(sorted.at(-1)).toBe(g)
    expect(sortAuditGroups(input, 'ascending')[0]).toBe(rows[0])
    expect(sortAuditGroups(input, 'ascending').at(-1)).toBe(g)
    expect(sortAuditGroups(input, null)).toEqual(input)
    expect(input[0]).toBe(g)
  })

  it('uses earliest date for ascending and latest for descending in multi-date groups', () => {
    const middle = { ...group, key: 'middle', payments: [{ ...group.payments[0]!, evidence: [{
      ...group.payments[0]!.evidence[0]!, paidTime: '2026-09-15T00:00:00Z',
    }] }] }
    expect(sortAuditGroups([middle, group], 'ascending')[0]).toBe(group)
    expect(sortAuditGroups([middle, group], 'descending')[0]).toBe(group)
  })
})
