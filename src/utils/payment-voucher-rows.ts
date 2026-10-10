import type { OrderRegisterPaymentItem, PaymentVoucherTransaction } from '@/api/core/order-register'

/** 逐张凭证对齐日期、金额与单号，历史单号没有原图识别值时只显示单号。 */
export function paymentVoucherRows(payment: OrderRegisterPaymentItem): PaymentVoucherTransaction[] {
  const rows = [...(payment.voucherTransactions || [])]
  const known = new Set(rows.map((v) => v.transactionNo))
  for (const number of [payment.transactionNo, ...(payment.voucherTransactionNos || [])]) {
    if (!number || known.has(number)) continue
    rows.push({ voucherKey: `legacy:${number}`, paidTime: null, voucherAmount: null, transactionNo: number, evidenceNote: null, url: null })
    known.add(number)
  }
  return rows
}
