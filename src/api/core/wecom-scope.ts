import { apiClient } from './client'

export interface Choice {
  scopeId: string
  label: string
  corpId: string
  agentId: string
  departmentId: string
  callbackReady: boolean
  canCheck: boolean
  canBind: boolean
  canIdentify: boolean
}
export interface Member {
  employeeId: string | null
  name: string | null
  code: string | null
  userid: string | null
  department: string | null
  reason: string
  visible: boolean
  activated: boolean
  followEnabled: boolean
  bindingRevision: number
  employeeRevision: number
}
export interface Report {
  runId: string | null
  state: string
  error: string | null
  paused: boolean
  generation: number
  observedAt: string | null
  lastSuccessAt: string | null
  staff: number
  aligned: number
  candidates: number
  gaps: number
  unknown: number
  extra: number
  removed: number
  total: number
  items: Member[]
}
const root = '/integration/wecom/employee-scope'
type Result = { runId: string; state: string }
export const scopeApi = {
  domains: () => apiClient.get<Choice[]>(root + '/domains'),
  report: (scopeId: string, filter: string, page: number, size: number) =>
    apiClient.get<Report>(root, { params: { scopeId, filter, page, size } }),
  check: (scopeId: string, requestId: string, acceptShrinkRun?: string, reason?: string) =>
    apiClient.post<Result>(root + '/checks', { scopeId, requestId, acceptShrinkRun, reason }),
  bind: (scopeId: string, requestId: string, runId: string, row: Member, userid: string, evidence: string) =>
    apiClient.post<Result>(root + '/bindings', {
      scopeId, requestId, runId, employeeId: row.employeeId, employeeRevision: row.employeeRevision,
      bindingRevision: row.bindingRevision, userid, evidence,
    }),
}
