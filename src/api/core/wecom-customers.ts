import { apiClient } from './client'

export type CustomerView = 'MINE' | 'ALL'
export interface DepartmentNode {
  id: string
  parentId?: string | null
  name: string
}
export interface CustomerFilter {
  view: CustomerView
  keyword?: string
  employeeId?: string
  relationState?: string
  linkState?: string
  addedFrom?: string
  addedTo?: string
  departmentId?: string
  team?: string
  addWay?: number
  tag?: string
  handoverUserid?: string
}
export interface Named {
  id: string
  name: string
  team?: string
  departmentId?: string
}
export interface Interval {
  mine: boolean
  employeeName?: string
  addedAt: number
  endedAt?: number
  state: string
  team?: string
  addWay?: number | null
  tags?: string[]
  remarkSummary?: string
  handoverUserid?: string
  transferStatus?: string
  takeoverName?: string
  lostReason?: string
  lostAt?: number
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
  capabilities: {
    links: boolean
    employees: boolean
    notes?: boolean
    teams?: boolean
    transfer?: boolean
    broadcast?: boolean
    group?: boolean
  }
  employees: Named[]
  departments?: DepartmentNode[]
  teams?: string[]
  tags?: string[]
}
export interface DepartedOwner {
  handoverUserid: string
  handoverName: string
  employeeCode?: string | null
  departmentId?: string | null
  departmentName?: string | null
  dimissionTime: number
  totalCount: number
  pureCount: number
  inProgressCount: number
}
export interface TakeoverAccount {
  employeeId: string
  employeeName: string
  departmentId?: string | null
  departmentName?: string | null
  userid: string
  primary: boolean
}
export interface UnassignedContext {
  departedOwners: DepartedOwner[]
  takeoverAccounts: TakeoverAccount[]
}
export interface TransferCommand {
  mode: 'SELECTED' | 'BY_DEPARTED'
  identityIds?: string[]
  handoverUserid?: string
  takeoverUserids: string[]
  skipExistingSales: boolean
}
export interface TransferItemView {
  id: string
  identityId: string
  customerName?: string | null
  displayId?: string | null
  handoverUserid: string
  handoverName?: string | null
  handoverDepartmentName?: string | null
  takeoverEmployeeId?: string | null
  takeoverUserid: string
  takeoverName?: string | null
  takeoverDepartmentName?: string | null
  status: string
  errcode: number
  errmsg?: string | null
  takeoverTime?: number | null
  createdAt: number
  lastSyncedAt?: number | null
}
export interface TransferBatchView {
  id: string
  mode: string
  handoverUserid?: string | null
  skipExistingSales: boolean
  totalCount: number
  acceptedCount: number
  failedCount: number
  completedCount: number
  waitingCount: number
  rejectedCount: number
  operatorName?: string | null
  createdAt: number
  items: TransferItemView[]
}
const path = '/crm/wecom/customers'
const options = {
  cacheBypass: true,
  stayOnUnauthorized: true,
  timeout: 15000,
  errorFeedback: 'inline',
} as const
export const wecomCustomers = {
  search: (filter: CustomerFilter, size: number, page: number, signal: AbortSignal) =>
    apiClient.post<CustomerPage>(
      path + '/query',
      { ...filter, size, page },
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
export const wecomTransfers = {
  context: (signal?: AbortSignal) =>
    apiClient.get<UnassignedContext>(path + '/unassigned/context', { ...options, signal }),
  submit: (command: TransferCommand) =>
    apiClient.post<TransferBatchView>(path + '/unassigned/transfer', command, {
      ...options,
      timeout: 60000,
    }),
  batches: (limit = 20) =>
    apiClient.get<TransferBatchView[]>(path + '/transfers', { ...options, params: { limit } }),
  batchDetail: (batchId: string) => {
    if (!/^[1-9]\d{0,18}$/.test(batchId)) throw new Error('无效的批次编号')
    return apiClient.get<TransferBatchView>(path + '/transfers/' + batchId, options)
  },
  syncBatch: (batchId: string) => {
    if (!/^[1-9]\d{0,18}$/.test(batchId)) throw new Error('无效的批次编号')
    return apiClient.post<TransferBatchView>(path + '/transfers/' + batchId + '/sync', {}, {
      ...options,
      timeout: 60000,
    })
  },
}

export interface BroadcastAudienceFilter {
  view?: CustomerView
  keyword?: string
  relationState?: string
  departmentId?: string
  employeeId?: string
  addedFrom?: string
  addedTo?: string
}
export interface BroadcastPreviewCommand {
  mode: 'SELECTED' | 'FILTERED'
  identityIds?: string[]
  filter?: BroadcastAudienceFilter
  deduplicateByCustomer?: boolean
}
export interface BroadcastSenderSummary {
  employeeId: string
  userid: string
  name: string
  departmentName?: string | null
  customerCount: number
}
export interface BroadcastCustomerPreview {
  identityId: string
  name: string
  displayId: string
  avatarUrl?: string | null
  senderName: string
  senderDepartmentName?: string | null
}
export interface BroadcastPreviewResult {
  matchedCustomerCount: number
  deliverableCustomerCount: number
  skippedCount: number
  senderCount: number
  senders: BroadcastSenderSummary[]
  sampleCustomers: BroadcastCustomerPreview[]
}
export interface BroadcastCreateCommand extends BroadcastPreviewCommand {
  title: string
  textContent?: string
  imageMediaId?: string
  imageFilename?: string
  linkTitle?: string
  linkDesc?: string
  linkUrl?: string
  linkPicUrl?: string
}
export interface BroadcastRecipientView {
  id: string
  identityId: string
  customerName?: string | null
  displayId?: string | null
  senderUserid: string
  deliveryStatus: string
  sendTime?: number | null
  lastSyncedAt?: number | null
}
export interface BroadcastTaskView {
  id: string
  senderEmployeeId?: string | null
  senderUserid: string
  senderName?: string | null
  senderDepartmentName?: string | null
  msgid?: string | null
  customerCount: number
  submitErrcode: number
  submitErrmsg?: string | null
  sendStatus: string
  sentTime?: number | null
  deliveredCount: number
  undeliveredCount: number
  deletedCount: number
  limitCount: number
  remindCount: number
  lastRemindedAt?: number | null
  lastSyncedAt?: number | null
}
export interface BroadcastBatchView {
  id: string
  title: string
  textContent?: string | null
  imageMediaId?: string | null
  imageFilename?: string | null
  linkTitle?: string | null
  linkDesc?: string | null
  linkUrl?: string | null
  linkPicUrl?: string | null
  targetMode: string
  totalCustomers: number
  totalSenders: number
  acceptedSenders: number
  failedSenders: number
  sentSenders: number
  deliveredCustomers: number
  undeliveredCustomers: number
  deletedCustomers: number
  limitCustomers: number
  newlyDetectedDeleted: number
  operatorName?: string | null
  createdAt: number
  tasks: BroadcastTaskView[]
  deletedRecipients: BroadcastRecipientView[]
}
export interface BroadcastRemindResult {
  taskId: string
  errcode: number
  errmsg: string
  remindCount: number
  lastRemindedAt?: number | null
}
export interface GroupMemberOption {
  employeeId?: string | null
  userid: string
  name: string
  departmentId?: string | null
  departmentName?: string | null
  primary: boolean
}
export interface GroupMemberContext {
  currentOperator?: GroupMemberOption | null
  members: GroupMemberOption[]
}
export interface GroupCustomerSummary {
  identityId: string
  name: string
  displayId: string
  avatarUrl?: string | null
  salesEmployeeId?: string | null
  salesUserid: string
  salesName?: string | null
  salesDepartmentName?: string | null
}
export interface GroupInviteCommand {
  identityIds: string[]
  salesUserid?: string
  memberUserids?: string[]
  groupName?: string
}
export interface GroupInviteView {
  id: string
  launchToken: string
  launchUrl: string
  groupName: string
  salesEmployeeId?: string | null
  salesUserid: string
  salesName?: string | null
  salesDepartmentName?: string | null
  creatorName?: string | null
  creatorUserid?: string | null
  memberUserids: string[]
  memberNames: string[]
  customers: GroupCustomerSummary[]
  customerCount: number
  status: string
  notifyErrcode: number
  notifyErrmsg?: string | null
  chatId?: string | null
  createdAt: number
  completedAt?: number | null
}
export interface GroupLaunchPayload {
  id: string
  groupName: string
  salesEmployeeId?: string | null
  salesUserid: string
  salesName?: string | null
  salesDepartmentName?: string | null
  creatorName?: string | null
  memberUserids: string[]
  memberNames: string[]
  externalUserids: string[]
  customers: GroupCustomerSummary[]
  status: string
  chatId?: string | null
  createdAt: number
  completedAt?: number | null
  targetSales: boolean
}
export interface GroupJsSdkConfig {
  corpId: string
  agentId: string
  timestamp: number
  nonceStr: string
  corpSignature: string
  agentSignature: string
}

export const wecomBroadcasts = {
  uploadImage: (payload: { filename: string; contentType: string; base64Content: string }) =>
    apiClient.post<{ mediaId: string; filename: string; createdAt?: number }>(
      path + '/broadcast/upload-image',
      payload,
      { ...options, timeout: 30000 },
    ),
  preview: (command: BroadcastPreviewCommand) =>
    apiClient.post<BroadcastPreviewResult>(path + '/broadcast/preview', command, options),
  create: (command: BroadcastCreateCommand) =>
    apiClient.post<BroadcastBatchView>(path + '/broadcast', command, {
      ...options,
      timeout: 60000,
    }),
  batches: (limit = 20) =>
    apiClient.get<BroadcastBatchView[]>(path + '/broadcasts', { ...options, params: { limit } }),
  batchDetail: (batchId: string) => {
    if (!/^[1-9]\d{0,18}$/.test(batchId)) throw new Error('无效的批次编号')
    return apiClient.get<BroadcastBatchView>(path + '/broadcasts/' + batchId, options)
  },
  syncBatch: (batchId: string) => {
    if (!/^[1-9]\d{0,18}$/.test(batchId)) throw new Error('无效的批次编号')
    return apiClient.post<BroadcastBatchView>(
      path + '/broadcasts/' + batchId + '/sync',
      {},
      { ...options, timeout: 60000 },
    )
  },
  remindTask: (batchId: string, taskId: string) => {
    if (!/^[1-9]\d{0,18}$/.test(batchId) || !/^[1-9]\d{0,18}$/.test(taskId)) {
      throw new Error('无效的任务编号')
    }
    return apiClient.post<BroadcastRemindResult>(
      path + '/broadcasts/' + batchId + '/tasks/' + taskId + '/remind',
      {},
      options,
    )
  },
}

async function publicLaunchFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  const payload = (await resp.json().catch(() => null)) as
    | { code?: string; message?: string; data?: T }
    | null
  if (!resp.ok || !payload || payload.code !== 'OK' || payload.data === undefined) {
    throw new Error(payload?.message || `请求失败（HTTP ${resp.status}）`)
  }
  return payload.data
}

export const wecomGroups = {
  members: (signal?: AbortSignal) =>
    apiClient.get<GroupMemberContext>(path + '/groups/members', { ...options, signal }),
  invite: (command: GroupInviteCommand) =>
    apiClient.post<GroupInviteView>(path + '/groups/invite', command, {
      ...options,
      timeout: 30000,
    }),
  invites: (limit = 20) =>
    apiClient.get<GroupInviteView[]>(path + '/groups/invites', { ...options, params: { limit } }),
  launchDetail: (token: string) =>
    publicLaunchFetch<GroupLaunchPayload>(
      '/api/v1/public/wecom/group-launch/' + encodeURIComponent(token),
    ),
  launchSignature: (token: string, url: string) =>
    publicLaunchFetch<GroupJsSdkConfig>(
      '/api/v1/public/wecom/group-launch/' + encodeURIComponent(token) + '/signature',
      { method: 'POST', body: JSON.stringify({ url }) },
    ),
  completeLaunch: (token: string, chatId?: string) =>
    publicLaunchFetch<GroupLaunchPayload>(
      '/api/v1/public/wecom/group-launch/' + encodeURIComponent(token) + '/complete',
      { method: 'POST', body: JSON.stringify({ chatId }) },
    ),
}
