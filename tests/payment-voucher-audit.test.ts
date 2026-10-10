import { describe, it, expect } from 'vitest'
import { filterAuditGroups, applyAuditReview } from '../src/utils/payment-voucher-audit'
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
