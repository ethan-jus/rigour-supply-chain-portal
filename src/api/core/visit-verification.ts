import { apiClient } from './client'
export interface VisitAppeal { id:string; status:string; reason:string; originalState:string; originalReason:string|null; submittedAt:string; decision:string|null; reviewNote:string|null; reviewedAt:string|null; recordingReviewRequired?:boolean }
export interface VisitVerification { visitId:string; state:string; reason:string|null; revision:number; canAppeal:boolean; appeals:VisitAppeal[] }
export interface VisitAppealRow { storeId:string; storeName:string; visitId:string; captureRef:string|null; employeeCode:string; visitedAt:string; appeal:VisitAppeal }
export interface VisitAppealQueue { items:VisitAppealRow[]; total:number; page:number; pageSize:number }
const options={cacheBypass:true,errorFeedback:'inline' as const}
export function readAppeals(status:string,page:number,pageSize:number,signal?:AbortSignal) { return apiClient.get<VisitAppealQueue>('/crm/visit-appeals',{...options,signal,params:{status,page,pageSize}}) }
export function startVoiceReview(capture:string) { return apiClient.post(`/crm/visit-appeals/voice-reviews/${encodeURIComponent(capture)}`,{},options) }
export function readVerification(store:string,visit:string) { return apiClient.get<VisitVerification>(`/crm/stores/${store}/visits/${visit}/verification`,options) }
export function decideAppeal(store:string,visit:string,revision:number,decision:string,reason:string,reviewedRecordingVersion?:string) { return apiClient.post(`/crm/stores/${store}/visits/${visit}/review`,{revision,decision,reason,...(reviewedRecordingVersion ? {reviewedRecordingVersion} : {})},options) }
export function appealDecision(value:string|null) {
  return ({EFFECTIVE:'核验通过',INVALID:'申诉驳回',RISK_CLEARED:'已排除录音风险',RISK_UPHELD:'维持录音风险标记'} as Record<string,string>)[value ?? ''] || '待处理'
}
export function verificationReason(value:string|null) {
 if (value === 'RECORDING_SILENCE') return '录音需试听复核'
 const labels:Record<string,string>={OFFLINE_LOCATION_REVIEW:'离线拜访，需核对现场照片、录音及到离店时间',AUTO_EVIDENCE_COMPLETE:'客观条件已满足',RECORDING_PENDING:'录音上传核验中',WORK_DAY_CUTOFF: '作业日已截止，拜访未结束', VISIT_TIME_INVALID:'到离店时间异常',RESULT_MISSING:'待提交结果',CONTACT_NOT_CONFIRMED:'未确认客户沟通',DWELL_TOO_SHORT:'停留时长不足',STOREFRONT_PHOTO_MISSING:'缺少有效门头照',RECORDING_UNVERIFIED:'录音尚未通过技术校验',NO_SPEECH_LIMIT_EXCEEDED:'无人声占比超过拜访规则上限',VOICE_ANALYSIS_PENDING:'等待完整人声分析',RECORDING_TOO_SHORT:'录音时长不足',TRANSCRIPTION_PENDING:'录音转写中',TRANSCRIPTION_ERROR:'录音转写处理异常',TRANSCRIPTION_MISSING:'缺少可转写录音',CONTENT_UNAVAILABLE:'未取得可靠的内容核验结果',AI_REVIEW_REQUIRED:'内容核验存在疑点',AI_LOW_CONFIDENCE:'内容核验置信度不足',SUBMISSION_AFTER_DEADLINE:'归属到期后提交'}
 return (value||'').split(',').map(x=>labels[x]||x).join('；')
}
