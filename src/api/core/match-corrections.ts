import { apiClient } from './client'

export type Kind = 'STORE' | 'BRANCH' | 'PERSON' | 'TIME'
export interface Subject {
  decision: string
  store: string
  person: string
  label: string
  started: number
  version: string
  latest: string | null
  state: 'CONFIRMED' | 'PENDING' | 'DISPATCHING' | 'PARTIAL' | 'DEAD' | 'CLOSED'
  statusVersion: number
  successor: boolean
  reversible: boolean
  referral: boolean
  kind: Kind | null
  fromMs: number | null
  untilMs: number | null
}
export interface Change {
  requestId: string
  decision: string
  store: string
  version: string
  kind: Kind
  targetStore?: string
  targetPerson?: string
  fromMs: number
  untilMs: number | null
  reverse: string | null
  reason: string
}
export interface Preview {
  token: string | null
  expires: number
  version: string
  fromMs: number
  untilMs: number | null
  relations: number
  documents: number
  summaries: number
  successor: boolean
  digest: string | null
  targetLabel: string | null
  referred: boolean
}
interface Receipt { id: string; revision: number; state: string }
const path = '/crm/matches/corrections'
export const corrections = {
  list: (storeId: string) => apiClient.get<Subject[]>(path, { params: { storeId }, cacheBypass: true, stayOnUnauthorized: true }),
  preview: (change: Change) => apiClient.post<Preview>(path + '/preview', change),
  confirm: (change: Change, token: string) => apiClient.post<Receipt>(path, { change, token }),
  retry: (row: Subject, reason: string) => apiClient.post<Receipt>(path + '/replay', {
    store: row.store, decision: row.decision, correction: row.latest, version: row.statusVersion, reason,
  }),
}
