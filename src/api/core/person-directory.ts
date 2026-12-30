import { apiClient } from './client'

export type DirectoryView = 'MINE' | 'TEAM' | 'ALL'
export interface DirectoryFilter {
  view: DirectoryView
  keyword?: string
  cityCode?: string
  ownerEmployeeId?: string
  role?: string
  channel?: string
  wecomStatus?: string
  ownershipState?: string
  cooperationStatus?: string
  primaryOnly?: boolean
}
export interface StoreLink {
  ownershipState?: string
  storeId: string
  storeName: string
  city?: string
  roles: string[]
  primary: boolean
  ownerDisplayName?: string
  wecomState: string
  cooperationStatus?: string
  lastVisitAt?: string
  changes: { operation: string; occurredAt: string }[]
}
export interface Person {
  contactId: string
  name: string
  contactUpdatedAt: string
  maskedPhone?: string
  phoneState: string
  channels: string[]
  wecomState: string
  visibleStoreCount: number
  stores: StoreLink[]
  methods: { type: string; masked: string; status: string }[]
}
interface Option {
  id: string
  label: string
}
export interface PeopleStats {
  totalPeople: number
  withPhone: number
  wecomConnected?: number | null
  visibleStores: number
  cooperatedPeople: number
  multiStorePeople: number
  primaryPeople: number
}
export interface PeoplePage {
  items: Person[]
  total: number
  unit: 'PERSON'
  asOf: number
  expiresAt: number
  nextCursor?: string
  dataStatus: 'NOT_CONNECTED' | 'RESTRICTED' | 'STALE' | 'READY'
  capabilities: { email: boolean; wecom: boolean }
  cities: Option[]
  owners: Option[]
  roles?: string[]
  stats?: PeopleStats | null
}
const path = '/crm/people'
const options = {
  cacheBypass: true,
  stayOnUnauthorized: true,
  timeout: 15000,
  errorFeedback: 'inline',
} as const
export const directoryApi = {
  search: (
    filter: DirectoryFilter,
    size: number,
    page: number,
    signal: AbortSignal,
  ) =>
    apiClient.post<PeoplePage>(
      path + '/query',
      { ...filter, size, page },
      { ...options, signal },
    ),
  detail: (id: string, view: DirectoryView, cursor: string | undefined, signal: AbortSignal) => {
    if (!/^[1-9]\d{0,18}$/.test(id)) throw new Error('无效的联系人标识')
    return apiClient.get<PeoplePage>(path + '/' + id, {
      ...options,
      params: { view, cursor },
      signal,
    })
  },
}
