import { apiClient } from './client'
import type { FieldworkCase } from './sales-fieldwork-review'
export interface DeviceEvent {
  eventId: string; eventType: string; occurredAt: string | null; receivedAt: string
  installationReference: string | null; firstSeenAt: string | null; evidenceStatus: string
  reviewState: string | null; expectedNumber: string | null; sharedToday: boolean
}
export interface DeviceEvidence {
  workDayId: string | null; installationComparison: string; events: DeviceEvent[]; usualNumber: string | null
  logins: {occurredAt: string; deviceNumber: string | null}[]; loginHistoryAvailable: boolean
}
export interface RelatedPunch {
  profileId: string; punchId: string; employeeName: string | null; deviceNumber: string | null; action: string
  occurredAt: string | null; receivedAt: string; photoAvailable: boolean; longitude: number | null; latitude: number | null
}
export interface DeviceComparison {subject: RelatedPunch; related: RelatedPunch | null; relatedRestricted: boolean}

const riskNames: Record<string,string> = {
  DEVICE_OTHER_OWNER: '使用他人常用设备', DEVICE_SHARED: '当日多账号共用', DEVICE_UNUSUAL: '非常用设备',
}
export function deviceRisk(kind: string | null) { return kind ? riskNames[kind] : undefined }
export function deviceEventLabel(action: string) {
  return ({CHECK_IN:'签到',CHECK_OUT:'签退',RESUME:'复工'} as Record<string,string>)[action] || action
}
export function deviceReviewLabel(state: string | null) {
  return deviceRisk(state) || ({USUAL:'常用设备',OBSERVING:'观察中',PENDING:'待核查',LEGACY:'旧版参考标识'} as Record<string,string>)[state || ''] || '未采集'
}
export interface HistoryCapture {visitId:string;salesProfileId:string;workDayId:string;businessDate:string;crmStoreId:number|null;crmVisitId:number|null;storeName:string|null;checkedInAt:string;checkedOutAt:string|null;captureStatus:string;resultNote:string|null;contactOutcome:string|null;intentionLevel:string|null}
export interface VisitHistory {storeLinked:boolean;current:HistoryCapture;ownVisits7:number;ownDays7:number;ownVisits30:number;ownDays30:number;visibleVisits30:number;visibleDays30:number;items:HistoryCapture[];total:number;page:number;pageSize:number;ownPriorVisits?:number|null;visiblePriorVisits?:number|null}
export function deviceEvidence(profile:string,date:string,signal?:AbortSignal) {
  return apiClient.get(`/sales/management/profiles/${profile}/device-history`,{params:{date},signal,cacheBypass:true,errorFeedback:'inline'}) as Promise<DeviceEvidence>
}
export function compareDevices(profile:string,punch:string,signal?:AbortSignal) {
  return apiClient.get(`/sales/management/profiles/${profile}/punches/${punch}/device-comparison`,{signal,cacheBypass:true,errorFeedback:'inline'}) as Promise<DeviceComparison>
}
export function confirmUsualDevice(profile:string,punch:string,reason:string,previousNumber:string|null) {
  return apiClient.post(`/sales/management/profiles/${profile}/punches/${punch}/usual-device`,{reason,previousNumber},{errorFeedback:'inline'})
}
export function visitHistory(visit:string,page:number,signal?:AbortSignal,throughVisit?:boolean,fromFieldwork?:boolean) {return apiClient.get(`/sales/management/visits/${visit}/history`,{params:{page,pageSize:10,throughVisit,fromFieldwork},signal,cacheBypass:true,errorFeedback:'inline'}) as Promise<VisitHistory>}
export function startFieldReview(profile:string,day:string,kind:'DEVICE'|'LOCATION',note:string,requestId:string) {return apiClient.post(`/sales/management/profiles/${profile}/work-days/${day}/cases`,{kind,note,requestId},{errorFeedback:'inline'}) as Promise<FieldworkCase>}
