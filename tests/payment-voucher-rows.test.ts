import { describe, it, expect } from 'vitest'
import { paymentVoucherRows, displayVoucherPaidTime } from '../src/utils/payment-voucher-rows'
import type { OrderRegisterPaymentItem } from '../src/api/core/order-register'
const row = { transactionNo: 'A', paymentTime: '2026-09-30T00:00:00Z', paidAmount: 444.6 } as OrderRegisterPaymentItem

describe('payment list original voucher values', () => {
  it('uses each image amount and time, without parent receipt fallback', () => {
    const entries = [
      { voucherKey: 'a', paidTime: '2026-08-03T08:45:38Z', voucherAmount: 148.2, transactionNo: 'A', evidenceNote: null, url: null },
      { voucherKey: 'b', paidTime: null, voucherAmount: 296.4, transactionNo: null, evidenceNote: null, url: null },
    ]
    expect(paymentVoucherRows({ ...row, voucherTransactions: entries })).toEqual(entries)
  })
  it('keeps a legacy number but leaves unknown image facts blank', () => {
    expect(paymentVoucherRows(row)).toEqual([{ voucherKey: 'legacy:A', paidTime: null, voucherAmount: null, transactionNo: 'A', evidenceNote: null, url: null }])
  })
  it('does not duplicate a legacy number and keeps completely empty receipts empty', () => {
    expect(paymentVoucherRows({ ...row, voucherTransactionNos: ['A', 'B', 'B'] })).toHaveLength(2)
    expect(paymentVoucherRows({ ...row, transactionNo: null })).toEqual([])
  })
})

it('preserves printed seconds, minutes, and date-only precision without inventing time', () => {
  const paidTime = '2026-10-09T09:33:00Z'
  expect(displayVoucherPaidTime({paidTime, paidTimePrecision: 'MINUTE'})).toBe('2026-10-09 17:33')
  expect(displayVoucherPaidTime({paidTime, paidTimePrecision: 'DAY'})).toBe('2026-10-09')
  expect(displayVoucherPaidTime({paidTime, paidTimePrecision: 'SECOND'})).toBe('2026-10-09 17:33:00')
  expect(displayVoucherPaidTime({paidTime: null, paidTimePrecision: 'MINUTE'})).toBe('')
})
