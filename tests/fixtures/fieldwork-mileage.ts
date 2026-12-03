import type { DailyReport, ReportEmployee, ReportVisit } from '@/api/core/sales-fieldwork-report'
import type { FieldTrack, TrackPoint } from '@/api/core/sales-fieldwork'
const at = (hour: number) => `2026-12-02T${String(hour).padStart(2, '0')}:00:00Z`
const names = ['验收第一家门店', '验收第二家门店', '验收第一家门店', '验收第四次拜访门店']
const visits: ReportVisit[] = names.map((store, i) => ({
  id: `visit-${i}`, profileId: 'qa-person', date: '2026-12-02', employee: 'QA', name: '模拟验收员',
  store, customer: null, status: i === 3 ? 'CHECKED_IN' : 'CHECKED_OUT', arrived: at(i + 1), departed: i === 3 ? null : at(i + 1).replace(':00:00', ':20:00'),
  result: null, outcome: null, intention: null, planId: null, sequence: i + 1,
  assessment: i === 3 ? 'IN_PROGRESS' : i === 2 ? 'VALID' : 'VISITED', reason: null,
  objective: null, ruleVersion: null, minimumMinutes: 10, photos: 1, files: 0, verifiedFiles: 0, verifiedMillis: 0,
}))
export const employee: ReportEmployee = {
  salesProfileId: 'qa-person', employeeCode: 'QA', employeeName: '模拟验收员', departmentName: '北京市',
  workDayId: 'qa-day', status: 'ACTIVE', workMinutes: 300, distanceMeters: 5800, gapCount: 1,
  visitCount: 3, pendingReviewCount: 0, summaryPending: false, city: '北京市', punchCount: 1,
  storeCount: 3, storeDistanceMeters: 444, effectiveVisits: 1, planned: 0, completedPlans: 0,
  files: 0, verifiedFiles: 0, verifiedMillis: 0, newContacts: 0, contactStatus: 'READY', contactsThrough: null,
  contactTimes: [], periods: [{ start: at(0), end: null }], punches: [{ type: 'CHECK_IN', at: at(0), received: at(0) }], visits, issues: [],
}
export const report: DailyReport = {
  date: '2026-12-02', asOf: at(6), total: 2, departments: [], cities: [], people: [],
  items: [employee, { ...employee, salesProfileId: 'unknown', employeeName: '缺少数据样例', distanceMeters: null, storeDistanceMeters: null, summaryPending: true }],
  summary: { people: 2, punched: 2, signedInPeople: 2, visitingPeople: 2, punches: 2, stores: 3, visits: 6,
    planned: 0, completedPlans: 0, workMinutes: 600, active: 2, missingCheckout: 0, files: 0,
    verifiedFiles: 0, verifiedMillis: 0, distanceMeters: 5800, withDistance: 1, contacts: 0, withContacts: 2, pendingPeople: 0 },
}
const point = (longitude: number, latitude: number, time: string): TrackPoint => ({
  longitude, latitude, accuracyMeters: 8, clientOccurredAt: time, serverReceivedAt: at(6), qualityStatus: 'ACCEPTED',
})
const a = point(116.4, 39.9, at(1)), b = point(116.401, 39.901, at(1).replace(':00:00', ':05:00'))
const c = point(116.404, 39.904, at(2)), d = point(116.405, 39.905, at(2).replace(':00:00', ':05:00'))
export const track: FieldTrack = {
  workDayId: 'qa-day', businessDate: '2026-12-02', status: 'ACTIVE', distanceAvailable: true,
  totalDistanceMeters: 5800, trackedDurationMinutes: 300, points: [a, b, c, d],
  legs: [{ distanceMeters: 2900, points: [a, b] }, { distanceMeters: 2900, points: [c, d] }],
  gaps: [{ from: b.clientOccurredAt, to: c.clientOccurredAt, reason: 'TIME_GAP' }], references: [{ points: [b, c] }],
  punches: [{ eventType: 'CHECK_IN', clientOccurredAt: at(0), serverReceivedAt: at(0), longitude: 116.399, latitude: 39.899 }],
  visits: visits.map((v, i) => ({ visitId: v.id, storeId: i === 2 ? 'store-0' : `store-${i}`, sequence: i + 1, storeName: v.store!,
    longitude: 116.4 + i * 0.001, latitude: 39.9 + i * 0.001, checkedInAt: v.arrived, checkedOutAt: v.departed,
    dwellMinutes: 20, reviewStatus: 'VISITED', visitType: i === 2 ? 'REVISIT' : 'FIRST_VISIT' })),
  segments: visits.map((v, i) => ({ fromSequence: i, toSequence: i + 1, toVisitId: v.id, distanceMeters: 2000,
    distanceSource: 'OBSERVED_ESTIMATE', straightDistanceMeters: i === 0 ? null : i === 3 ? 222 : 111 })),
}
