import { apiClient } from './client'

export type CustomerView = 'MINE' | 'ALL'
export interface CustomerFilter {
  view: CustomerView
  keyword?: string
  employeeId?: string
  relationState?: string
  linkState?: string
  addedFrom?: string
  addedTo?: string
}
interface Named {
  id: string
  name: string
}
interface Interval {
  mine: boolean
  employeeName?: string
  addedAt: number
  endedAt?: number
  state: string
  fields?: { userid?: string; remark?: string; description?: string; tags?: string[]; addWay?: number | null }
}
export interface Customer {
  identityId: string
  profile?: {
    nickname: string
    avatarUrl?: string
    displayId: string
    externalUserId?: string
    canCopy: boolean
  }
  myNoteSummary?: string
  visibleFollowSummary: Interval[]
  linkState: string
  relationState: string
  contactRef?: Named
  storeRefs: (Named & { ownershipState?: string })[]
  followRows: Interval[]
  lastSuccessAt?: number
}
export interface CustomerPage {
  directory?: boolean
  reconciliation?: Record<string, number>
  items: Customer[]
  total?: number | null
  persons?: number | null
  activeFollows?: number | null
  stores?: number | null
  asOf: number
  expiresAt: number
  nextCursor?: string
  lastSuccessAt?: number
  dataStatus: string
  capabilities: { links: boolean; employees: boolean }
  employees: Named[]
}
const path = '/crm/wecom/customers'
const options = {
  cacheBypass: true,
  stayOnUnauthorized: true,
  timeout: 15000,
  errorFeedback: 'inline',
} as const
export const wecomCustomers = {
  search: (filter: CustomerFilter, size: number, cursor: string | undefined, signal: AbortSignal) =>
    apiClient.post<CustomerPage>(
      path + '/query',
      { ...filter, size, cursor },
      { ...options, signal },
    ),
  detail: (id: string, view: CustomerView, cursor: string | undefined, signal: AbortSignal) => {
    if (!/^[1-9]\d{0,18}$/.test(id)) throw new Error('无效的企微客户标识')
    return apiClient.get<CustomerPage>(path + '/' + id, {
      ...options,
      params: { view, cursor },
      signal,
    })
  },
}
