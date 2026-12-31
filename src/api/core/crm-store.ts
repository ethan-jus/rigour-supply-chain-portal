import { randomId } from '@/utils/random-id'
import { apiClient } from './client'
import type { AdminArea } from './admin-divisions'
export type { AdminArea } from './admin-divisions'

export type StoreView = 'PUBLIC' | 'MINE' | 'TEAM' | 'COOPERATED' | 'ALL' | 'LEADS' | 'COVERAGE'
export type StoreCreationSource = 'AMAP' | 'TIANDITU' | 'MANUAL' | 'UNKNOWN'
export interface StoreContext {
  pendingLocationReviewEnabled?: boolean
  similarStoresEnabled?: boolean
  contactMultiRole?: boolean
  areaVersion: string
  scopeLabel: string
  national: boolean
  areas: AdminArea[]
  permissions: string[]
  employeeId: string | null
  emptyScopeReason: string | null
}
export interface TransferOffer { id: string; name: string; address: string; revision: number }
export interface StoreProfile {
  storeId: string
  view: StoreView
  policyVersion: number
  masterRevision: string
  summaryRevision: string
  currentOwnershipId: string | null
  ownershipRevision: string | null
  asOf: string
  adminAreaVersion: string
  regionCode: string | null
  ownershipStartedAt: string | null
  departmentIdAtStart?: string | null
  currentDepartmentName: string | null
  approvedBranchAlias: string | null
  coordinateVerification: string | null
  adminEffectiveAt: string | null
  regionVersion: string | null
  regionEffectiveAt: string | null
  fieldStatus: Record<string, string>
  wecomJump: boolean
}
export interface StoreRow {
  creationSource?: StoreCreationSource | null
  policyVersion?: number
  masterRevision?: string
  summaryRevision?: string
  ownershipRevision?: string | null
  id: string
  name: string
  address: string
  publicPhone: string | null
  storeTypeCode: string | null
  primaryPoi: string | null
  createdAt: string
  createdBy: string
  updatedAt: string
  updatedBy: string
  areaCode: string
  provinceName: string | null
  cityName: string | null
  countyName: string | null
  regionCode: string
  longitude: number | null
  latitude: number | null
  coordinateSystem: string | null
  recordStatus: string
  businessStatus: string
  businessStatusReason: string | null
  poolType: string
  ownerEmployeeId: string | null
  ownerName: string | null
  cooperationStatus: string
  customerTier: string
  tierUnratedReason: string | null
  activityStatus: string
  potentialLevel: string
  lastVisitAt: string | null
  lastOrderAt: string | null
  firstCooperatedAt: string | null
  phase: string | null
  deadlineAt: string | null
  cooldownUntil: string | null
  claimBlockedReason: string | null
  revision: number
  currentOwnershipId?: string | null
  holdReason?: string | null
  holdUntil?: string | null
  totalVisitCount?: number
  latestVisitAt?: string | null
  validVisitCount?: number | null
}
export type StoreSortField = 'name' | 'province' | 'city' | 'county' | 'ownerName' | 'createdAt' | 'updatedAt'
export interface StoreQuery {
  sortBy?: StoreSortField
  sortDirection?: 'asc' | 'desc'
  view: StoreView
  keyword?: string
  region?: string
  province?: string
  city?: string
  county?: string
  cooperation?: string
  tier?: string
  activity?: string
  potential?: string
  storeType?: string
  pool?: string
  recordStatus?: string
  businessStatus?: string
  phase?: string
  followup?: 'VISITED_NO_ORDER'
  protection?: string
  cursor?: string
  size: number
}
export interface StorePage {
  total: number
  items: StoreRow[]
  nextCursor: string | null
}
export interface StoreMapBounds {
  west: number
  south: number
  east: number
  north: number
}
export interface StoreMapPoint {
  id: string
  storeId: string | null
  name: string | null
  longitude: number
  latitude: number
  coordinateSystem: string
  count: number
  privateCount: number
  cooperatedCount: number
  bounds: StoreMapBounds
  areaCode: string | null
  areaLevel: 'PROVINCE' | 'PREFECTURE' | 'COUNTY' | null
}
export interface StoreMapResult {
  total: number
  located: number
  visible: number
  bounds: StoreMapBounds | null
  points: StoreMapPoint[]
  level: 'PROVINCE' | 'PREFECTURE' | 'COUNTY' | 'STORE'
}
export interface StoreLead {
  locationPending?: boolean
  existingStoreId?: string | null
  existingStoreView?: 'PUBLIC' | 'MINE' | null
  storefrontReviewAvailable?: boolean
  hasStorefrontPhoto?: boolean
  id: string
  name: string
  address: string
  areaCode: string
  longitude: number
  latitude: number
  status: string
  submittedAt: string
  submitterUserId: string
  reviewerUserId: string | null
  reviewedAt: string | null
  reviewReason: string | null
  resultStoreId: string | null
  publicPhone: string | null
  storeTypeCode: string | null
  coordinateSystem: string | null
  revision: number
}
export interface StoreMatch {
  creationSource?: StoreCreationSource | null
  id: string
  name: string
  address: string
  areaCode: string
  provinceName: string | null
  cityName: string | null
  countyName: string | null
  recordStatus: string
  businessStatus: string
  poolType: string
}
export interface SimilarPublicStore {
  name: string
  address: string
  storeId: string
  areaCode: string
  state: 'PUBLIC'
  creationSource?: StoreCreationSource | null
}
export interface SimilarMapStore {
  poi: StorePoi
  storeId?: string | null
  state: 'PUBLIC' | 'MINE' | 'NEW' | 'UNAVAILABLE'
  creationSource?: StoreCreationSource | null
}
export interface StoreAdmission {
  storeId: string
  name: string
}
export interface ReviewEntry {
  eventId: string
  type: string
  actor: string
  time: string
  reason: string | null
  admission: 'CREATED' | 'LINKED' | 'UNKNOWN' | null
  resultId: string | null
  currentApproval: boolean
  lead: StoreLead
}
export interface ReviewFilters {
  keyword?: string
  status?: string
  submitter?: string
  reviewer?: string
  from?: string
  through?: string
}
export interface StoreLeadReview {
  requestId?: string
  existingStoreId?: string
  distinctConfirmed?: boolean
}
export interface StoreLeadCommand {
  locationPending?: boolean
  amapPoiId?: string
  requestId: string
  name: string
  address: string
  areaCode: string
  longitude: number
  latitude: number
  publicPhone: string | null
  storeTypeCode: string
  coordinateSystem: string
}
export interface StorePoi {
  provider?: 'AMAP' | 'TIANDITU'
  ticket?: string | null
  id: string
  name: string
  address: string | null
  publicPhone: string | null
  typeCode: string | null
  areaCode: string
  longitude: number
  latitude: number
}
export interface StoreOwnership {
  id: string | null
  ownerEmployeeId: string | null
  acquireType: string
  phase: string | null
  startedAt: string
  endedAt: string | null
  endReason: string | null
  deadlineAt: string | null
}
export interface StoreEvent {
  id: string | null
  type: string
  actorUserId: string | null
  occurredAt: string
  beforeData: string | null
  afterData: string | null
  reason: string | null
}
export interface StoreVisit {
  salespersonName?: string | null
  captureRef?: string | null
  reviewSource?: string | null
  id: string | null
  storeId: string | null
  ownershipId: string | null
  salespersonId: string | null
  status: string
  visitedAt: string
  submittedAt: string | null
  qualifiedAt: string | null
  resultSummary: string | null
  reviewReason: string | null
  revision: number | null
  storeVisitNo: number | null
  employeeVisitNo: number | null
  ownershipVisitNo: number | null
  visitType: string | null
}
export interface CoverageSource {
  status: 'NOT_CONNECTED' | 'PARTIAL' | 'COMPLETE'
  knownPositive: number
  knownTotal: number
  unknownCount: number
  asOf: string | null
}
export interface StoreCoverage {
  visit?: CoverageSource
  wecom?: CoverageSource
  cooperation?: CoverageSource
  unknownCooperationCount?: number
  total: number
  publicCount: number
  privateCount: number
  cooperatedCount: number
  visitedCount: number
  connectedCount: number
  tierA: number
  tierB: number
  tierC: number
  unratedCount: number
  unknownVisitCount: number
  unknownWecomCount: number
}
const base = '/crm/stores'
function visitPath(visit: StoreVisit) {
  if (!visit.id || visit.revision == null) throw new Error('拜访记录不可操作')
  return encodeURIComponent(visit.id)
}
const options = { stayOnUnauthorized: true }

function submitLeadPhoto(path: string, command: StoreLeadCommand | { revision: number; proposal: StoreLeadCommand }, file: File) {
  const body = new FormData()
  body.append('command', JSON.stringify(command))
  body.append('file', file, file.name)
  return apiClient.post<StoreLead>(path + '/with-photo', body, {
    ...options, headers: { 'Content-Type': 'multipart/form-data' },
  })
}
export const crmStoreApi = {
  intakeContext: () => apiClient.get<StoreContext>(`${base}/intake/context`, options),
  similarStores: (name: string, areaCode: string, signal: AbortSignal) =>
    apiClient.get<SimilarPublicStore[]>(`${base}/intake/similar`, {
      ...options, params: { name, areaCode }, signal, errorFeedback: 'inline', cacheBypass: true,
    }),
  similarMap: (name: string, areaCode: string, signal: AbortSignal) =>
    apiClient.get<{ items: SimilarMapStore[]; coordinateSystem: string }>(`${base}/intake/similar-map`, {
      ...options, params: { name, areaCode }, signal, errorFeedback: 'inline', cacheBypass: true,
    }),
  intakeLookup: (keyword: string, areaCode: string) =>
    apiClient.get<StoreMatch[]>(`${base}/intake/lookup`, {
      ...options,
      params: { keyword, areaCode },
    }),
  storefrontPhoto: (id: string, review: boolean, signal: AbortSignal) =>
    apiClient.get<Blob>(`${base}/leads/${encodeURIComponent(id)}/storefront-photo`, {
      ...options, params: { review }, responseType: 'blob', signal, cacheBypass: true, errorFeedback: 'inline',
    }),
  reviewLookup: (keyword: string, areaCode: string) =>
    apiClient.get<StoreMatch[]>(`${base}/leads/lookup`, {
      ...options,
      params: { keyword, areaCode },
    }),
  intakeCandidates: (keyword: string, areaCode: string) =>
    apiClient.get<StorePoi[]>(`${base}/intake/poi-candidates`, {
      ...options,
      errorFeedback: 'inline',
      cacheBypass: true,
      params: { keyword, areaCode, allowBackup: true },
    }),
  admitMap: (ticket: string, requestId: string) =>
    apiClient.post<StoreAdmission>(`${base}/intake/map`, { requestId, ticket }, { ...options, errorFeedback: 'inline' }),
  admit: (poiId: string, requestId: string) =>
    apiClient.post<StoreAdmission>(`${base}/intake/amap`, { requestId, poiId }, options),
  resubmit: (lead: StoreLead, proposal: StoreLeadCommand, photo?: File) =>
    photo ? submitLeadPhoto(`${base}/leads/${encodeURIComponent(lead.id)}`, { revision: lead.revision, proposal }, photo) :
    apiClient.put<StoreLead>(
      `${base}/leads/${encodeURIComponent(lead.id)}`,
      { revision: lead.revision, proposal },
      options,
    ),
  businessStatus: (
    store: StoreRow,
    status: string,
    reason: string,
    management: boolean,
    requestId: string,
  ) =>
    apiClient.put<void>(
      `${base}/${encodeURIComponent(store.id)}/business-status`,
      { requestId, revision: store.revision, status, reason, management },
      options,
    ),
  visits: (id: string, view: StoreView, signal?: AbortSignal) =>
    apiClient.get<StoreVisit[]>(`${base}/${encodeURIComponent(id)}/visits`, {
      ...options, signal, cacheBypass: true,
      params: { view },
    }),
  invalidateVisit: (store: string, visit: StoreVisit, reason: string) =>
    apiClient.post<StoreVisit>(
      `${base}/${encodeURIComponent(store)}/visits/${visitPath(visit)}/invalidate`,
      { revision: visit.revision, reason }, options,
    ),
  reviewVisit: (store: string, visit: StoreVisit, decision: string, reason: string) =>
    apiClient.post<StoreVisit>(
      `${base}/${encodeURIComponent(store)}/visits/${visitPath(visit)}/review`,
      { revision: visit.revision, decision, reason },
      options,
    ),
  context: (view: StoreView) =>
    apiClient.get<StoreContext>(`${base}/context`, { ...options, params: { view } }),
  list: (params: StoreQuery) => apiClient.get<StorePage>(base, { ...options, params }),
  map: (params: StoreQuery & Partial<StoreMapBounds> & { zoom?: number }, signal?: AbortSignal, cacheBypass = false) =>
    apiClient.get<StoreMapResult>(`${base}/map`, { ...options, params, signal, cacheBypass }),
  mapStores: (params: StoreQuery & StoreMapBounds & { coordinateSystem: string }) =>
    apiClient.get<StorePage>(`${base}/map/stores`, { ...options, params }),
  profile: (id: string, view: StoreView, signal: AbortSignal) =>
    apiClient.get<StoreProfile>(`${base}/${encodeURIComponent(id)}/profile`, {
      ...options, signal, cacheBypass: true, params: { view },
    }),
  sources: (id: string, signal: AbortSignal, view: StoreView = 'ALL') =>
    apiClient.get<import('./crm-source-link').StoreSources>(`${base}/${encodeURIComponent(id)}/sources`, {
      ...options, signal, cacheBypass: true, params: { view }, errorFeedback: 'inline',
    }),
  detail: (id: string, view: StoreView, signal?: AbortSignal) =>
    apiClient.get<StoreRow>(`${base}/${encodeURIComponent(id)}`, { ...options, signal, cacheBypass: true, params: { view } }),
  claim: (id: string, revision: number, requestId: string) =>
    apiClient.post<void>(
      `${base}/${encodeURIComponent(id)}/claim`,
      { revision, requestId },
      options,
    ),
  offers: () => apiClient.get<TransferOffer[]>(`${base}/transfers`, options),
  offer: (row: StoreRow, targetCode: string | null) =>
    apiClient.post<void>(`${base}/${encodeURIComponent(row.id)}/transfer`,
      { revision: row.revision, targetCode, requestId: randomId() }, options),
  accept: (item: TransferOffer) =>
    apiClient.post<void>(`${base}/${encodeURIComponent(item.id)}/transfer/accept`,
      { revision: item.revision, requestId: randomId() }, options),
  handover: (row: StoreRow, reason: string) =>
    apiClient.post<void>(`${base}/${encodeURIComponent(row.id)}/handover`,
      { revision: row.revision, reason, requestId: randomId() }, { ...options, errorFeedback: 'inline' }),
  alias: (row: StoreRow, name: string) =>
    apiClient.post<void>(`${base}/${encodeURIComponent(row.id)}/alias`,
      { revision: row.revision, reason: name, requestId: randomId() }, options),
  release: (id: string, revision: number, reason: string) =>
    apiClient.post<void>(
      `${base}/${encodeURIComponent(id)}/release`,
      { revision, reason, requestId: randomId() },
      options,
    ),
  requestStorefrontReview: (lead: StoreLead, requestId: string) =>
    apiClient.post<StoreLead>(`${base}/leads/${encodeURIComponent(lead.id)}/storefront-review`,
      { revision: lead.revision, requestId }, { ...options, errorFeedback: 'inline' }),
  lead: (id: string) => apiClient.get<StoreLead>(`${base}/leads/${encodeURIComponent(id)}`, { ...options, cacheBypass: true, errorFeedback: 'inline' }),
  leads: (params: {
    review: boolean
    page: number
    size: number
    keyword?: string
    status?: string
  }) =>
    apiClient.get<{ total: number; items: StoreLead[]; page: number; size: number }>(
      `${base}/leads`,
      { ...options, params },
    ),
  submit: (command: StoreLeadCommand, photo?: File) =>
    photo ? submitLeadPhoto(`${base}/leads`, command, photo) : apiClient.post<StoreLead>(`${base}/leads`, command, options),
  review: (
    id: string,
    revision: number,
    approve: boolean,
    reason: string,
    review: StoreLeadReview = {},
  ) =>
    apiClient.post<StoreLead>(
      `${base}/leads/${encodeURIComponent(id)}/review`,
      { revision, approve, reason, ...review, requestId: review.requestId ?? randomId() },
      options,
    ),
  reviewHistory: (params: ReviewFilters & { page: number; size: number }) =>
    apiClient.get<{ total: number; items: ReviewEntry[]; submitters: string[]; reviewers: string[] }>(
      `${base}/leads/review-history`, { ...options, params, cacheBypass: true },
    ),
  leadEvents: (id: string, review: boolean) =>
    apiClient.get<StoreEvent[]>(`${base}/leads/${encodeURIComponent(id)}/events`, { ...options, params: { review }, cacheBypass: true }),
  revokeApproval: (row: ReviewEntry, reason: string) =>
    apiClient.post<void>(`${base}/leads/${encodeURIComponent(row.lead.id)}/approvals/${encodeURIComponent(row.eventId)}/revoke`,
      { revision: row.lead.revision, reason, requestId: randomId() }, options),
  deletionImpact: (id: string) =>
    apiClient.get<{ business: string[] }>(`${base}/${encodeURIComponent(id)}/deletion-impact`, { ...options, cacheBypass: true }),
  archive: (row: StoreRow, restore: boolean, reason: string) =>
    apiClient.post<void>(`${base}/${encodeURIComponent(row.id)}/${restore ? 'restore' : 'archive'}`,
      { revision: row.revision, reason, requestId: randomId() }, options),
  ownerships: (id: string, view: StoreView, signal?: AbortSignal) =>
    apiClient.get<StoreOwnership[]>(`${base}/${encodeURIComponent(id)}/ownerships`, {
      ...options, signal, cacheBypass: true,
      params: { view },
    }),
  events: (id: string, view: StoreView, signal?: AbortSignal) =>
    apiClient.get<StoreEvent[]>(`${base}/${encodeURIComponent(id)}/events`, {
      ...options, signal, cacheBypass: true,
      params: { view },
    }),
  maintenanceContext: (id: string) =>
    apiClient.get<StoreContext>(`${base}/${encodeURIComponent(id)}/maintenance-context`, options),
  poiCandidates: (id: string, keyword: string, areaCode: string) =>
    apiClient.get<StorePoi[]>(`${base}/${encodeURIComponent(id)}/poi-candidates`, {
      ...options,
      errorFeedback: 'inline',
      params: { keyword, areaCode },
    }),
  update: (
    row: StoreRow,
    reason: string,
    amapPoiId?: string,
    businessStatus?: { status: string; reason: string },
  ) =>
    apiClient.put<void>(
      `${base}/${encodeURIComponent(row.id)}`,
      {
        revision: row.revision,
        requestId: randomId(),
        name: row.name,
        address: row.address,
        publicPhone: row.publicPhone,
        storeTypeCode: row.storeTypeCode || null,
        location: {
          areaCode: row.areaCode,
          longitude: row.longitude,
          latitude: row.latitude,
          coordinateSystem: row.coordinateSystem,
        },
        amapPoiId,
        businessStatus,
        reason,
      },
      { ...options, errorFeedback: 'inline' },
    ),
  coverage: (params: StoreQuery) =>
    apiClient.get<StoreCoverage>(`${base}/coverage`, { ...options, params }),
}
