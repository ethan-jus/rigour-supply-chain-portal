import type { CollectionOrder } from '@/api/core/payment-risk'
import { businessDate, businessPeriodRange } from '@/utils/business-date'

export interface CollectionFilter {
  orderFrom: string
  orderTo: string
  recognizedOn: string
  through: string
  regionCode: string
  customerRegionCode: string
  ownerStaffCode: string
  level: '' | CollectionOrder['riskLevel']
}

export function defaultCollectionFilter(now: Date, department = ''): CollectionFilter {
  const [, recognizedOn] = businessPeriodRange('last-month', now)
  return {
    orderFrom: recognizedOn.slice(0, 4) + '-01-01',
    orderTo: recognizedOn,
    recognizedOn,
    through: businessDate(now),
    regionCode: department,
    customerRegionCode: '',
    ownerStaffCode: '',
    level: '',
  }
}

export const collectionLevels = {
  HIGH: { label: '高风险', color: '#ffbd80' },
  SEVERE: { label: '严重风险', color: '#8eaff0' },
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
