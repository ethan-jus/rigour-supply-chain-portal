import { apiClient } from './client'

export interface MatchCandidate {
  storeId: string
  name: string
  address: string
  reasons: string[]
  version: string
}
export interface MatchRow {
  id: string
  state: string
  reason: string
  fromMs: number | null
  untilMs: number | null
  orders: number | null
  version: string | null
  candidates: MatchCandidate[]
}
export interface MatchPage {
  status?: 'READY' | 'DISABLED' | 'NO_BATCH'
  rule: string
  watermark: string | null
  total: number
  items: MatchRow[]
}
export function matchPreview(city: string, state: string, page: number, size: number) {
  return apiClient.get<MatchPage>('/crm/matches/candidates', {
    params: { city, state, page, size }, stayOnUnauthorized: true, cacheBypass: true,
  })
}
