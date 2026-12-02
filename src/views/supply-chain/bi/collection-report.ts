import type { CollectionOrder } from '@/api/core/payment-risk'
import { businessDate, businessPeriodRange } from '@/utils/business-date'

export interface CollectionFilter {
  orderFrom: string
  orderTo: string
  recognizedOn: string
  receiptFrom: string
  through: string
  regionCode: string
  customerRegionCode: string
  ownerStaffCode: string
  levels: string[]
}

export function defaultCollectionFilter(now: Date, department = ''): CollectionFilter {
  const [, recognizedOn] = businessPeriodRange('last-month', now)
  return {
    orderFrom: recognizedOn.slice(0, 4) + '-01-01',
    orderTo: recognizedOn,
    recognizedOn,
    receiptFrom: dayAfter(recognizedOn),
    through: businessDate(now),
    regionCode: department,
    customerRegionCode: '',
    ownerStaffCode: '',
    levels: [],
  }
}

export function dayAfter(day: string) {
  return new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10)
}
export function collectionTotals(rows: CollectionOrder[]) {
  const total = { count: rows.length, opening: 0, net: 0 }
  for (const row of rows) {
    total.opening += Math.round(Number(row.openingAmount) * 100)
    total.net += Math.round(Number(row.netAmount) * 100)
  }
  return total
}
const number = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
export const amount = (value: number) => number.format(value)
export const percent = (value: number, total: number) =>
  total ? ((value * 100) / total).toFixed(2) + '%' : '—'
