import { apiClient } from './client'

const root = '/crm/matches/source-links'
const options = { cacheBypass: true, stayOnUnauthorized: true, errorFeedback: 'inline' as const }
export interface Pilot { enabled: boolean; generate: boolean; linked?: boolean }
export interface StoreTarget { customerId: string; storeId: string; name: string; address: string }
export interface StoreSource {
  sourceName: string
  sourceObjectId: string
  sourceCode: string
  customerCode: string
  historicalCodes: string[]
  branch: string
  status: string
  fromMs: number
  untilMs: number
  syncedAt: number | null
}
export interface StoreSources {
  storeId: string
  status: 'CONNECTED' | 'CONFIRMED_EMPTY' | 'NOT_CONNECTED'
  items?: StoreSource[]
}
export interface SourcePreview {
  customerId: string
  customerCode: string
  sourceCode: string
  branch: string
  revision: number
  linkId: string | null
  linkedStoreId: string | null
  writable: boolean
  approvableStores: string[]
  customerName: string
  fromMs: number
  untilMs: number
}
export interface SourceDecision {
  sourceId: string
  version: string
  storeId: string
  linkId: string | null
  revision: number
  reason: string
}
export interface StorePayment {
  number: string
  status: string
  amount: number
  hasDepartment: boolean
  biBasis: string | null
  discrepancy: boolean
}
export interface StoreOrder {
  number: string
  customerId: string | null
  historicalCode: string | null
  currentCode: string | null
  at: number | null
  bucket: string
  mapping: string
  storeId: string | null
  changedCode: boolean
  multipleSources: boolean
  payable: number
  paid: number
  unpaid: number
  department: string
  biBasis: string | null
  discrepancy: boolean
  paidDelta: number | null
  unpaidDelta: number | null
  shipments: number | null
  refunds: number | null
  refunded: number | null
  funds: number | null
  payments: StorePayment[]
}
type Totals = Record<string, { count: number; amount: number }>
export interface StoreRehearsal {
  buckets: Record<string, number>
  ledgerOrders: Totals
  biOrders: Totals
  ledgerPayments: Totals
  biPayments: Totals
  payable: number
  paid: number
  unpaid: number
  unallocatedFunds: number | null
  draftPayments: number
  discrepancies: number
  orders: StoreOrder[]
}
type Query = { sourceCode: string } | { customerCode: string } | { customerIds: string[] }

export const sourceLinks = {
  capabilities: () => apiClient.get<Pilot>(root + '/capabilities', options),
  lookup: (query: Query) => apiClient.post<StoreTarget[]>(root + '/lookup', query, options),
  generate: () => apiClient.post<number>(root + '/generate', undefined, options),
  previews: (ids: string[]) => apiClient.post<Record<string, SourcePreview>>(root + '/preview', ids, options),
  decide: (data: SourceDecision) => apiClient.post<boolean>(root + (data.linkId ? '/revoke' : '/approve'), data, options),
  report: () => apiClient.get<StoreRehearsal>('/orders/store-links/xian/rehearsal', options),
}

const date = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium', hour12: false })
export const sourceTime = (value: number | null) => value == null ? '—'
  : value >= 253402300799999 ? '长期' : date.format(value)
const currency = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const yuan = (value: number | null) => value == null ? '—' : currency.format(value)
export const effective = (o: StoreOrder) => o.bucket === 'COMPLETED' || o.bucket === 'SUBMITTED'
export const received = (p: StorePayment) => p.status === 'CHECKED' || p.status === 'RECEIVED'
