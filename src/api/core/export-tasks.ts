import { apiClient } from './client'
import type { LedgerFilters } from './sales-fieldwork-report'

export type ExportDomain = 'sales' | 'orders'
export interface ExportStatus {
  id: string
  name: string
  state: 'QUEUED' | 'RUNNING' | 'READY' | 'FAILED' | 'CANCELLED'
  done: number
  total: number
  bytes: number
  created: string
  expires: string
  message: string
}
const paths = { sales: '/sales/management/exports', orders: '/orders/register/exports' }
const read = { cacheBypass: true, errorFeedback: 'inline' } as const
export function exportVisits(
  filters: LedgerFilters,
  fields: { map: boolean; audio: boolean; images: boolean },
) {
  const params = { ...filters, ...fields }
  Reflect.deleteProperty(params, 'page')
  Reflect.deleteProperty(params, 'size')
  return apiClient.post<ExportStatus>(paths.sales + '/visits', undefined, { params, ...read })
}
export const myExports = (source: ExportDomain) =>
  apiClient.get<ExportStatus[]>(paths[source], read)
export const cancelExport = (source: ExportDomain, id: string) =>
  apiClient.delete<ExportStatus>(paths[source] + '/' + encodeURIComponent(id), read)
export const downloadExport = (source: ExportDomain, id: string) =>
  apiClient.get<Blob>(paths[source] + '/' + encodeURIComponent(id) + '/download', {
    ...read,
    responseType: 'blob',
    timeout: 600000,
  })
