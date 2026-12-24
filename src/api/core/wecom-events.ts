import { apiClient } from './client'

export interface EventChoice { scopeId: string; label: string }
export interface InboxItem {
  eventId: string
  change: string
  state: string
  sequence: number
  watermark: number
  attempts: number
  ageSeconds: number
  error: string | null
  revision: number
  uncertain: boolean
  conflict: boolean
}
export interface InboxReport {
  state: string
  pending: number
  failed: number
  blocked: number
  duplicates: number
  unresolved: number
  oldestSeconds: number
  noticeDelay: number
  total: number
  items: InboxItem[]
  retry: boolean
  dismiss: boolean
}
const root = '/integration/wecom/events'
export const eventApi = {
  domains: () => apiClient.get<EventChoice[]>(root + '/domains'),
  report: (scopeId: string, page: number, size: number) =>
    apiClient.get<InboxReport>(root, { params: { scopeId, page, size } }),
  operate: (item: InboxItem, action: 'retry' | 'dismiss', scopeId: string, requestId: string,
    reason: string, evidence?: string) =>
    apiClient.post<void>(root + '/' + item.eventId + '/' + action,
      { scopeId, requestId, revision: item.revision, reason, evidence, impactVerified: action === 'dismiss' }),
}
