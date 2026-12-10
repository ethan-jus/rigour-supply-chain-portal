import { fieldDistance } from '@/api/core/sales-fieldwork'
import type { ReportEmployee } from '@/api/core/sales-fieldwork-report'
import { workNames } from '@/api/core/sales-fieldwork-report'

export const attendanceNames = { ...workNames, ACTIVE: '已签到' } as Record<string, string>

const avatarColors = [
  ['#eaf0fb', '#446ba1'],
  ['#e6f2ef', '#42726c'],
  ['#efeaf6', '#795f91'],
  ['#f8edde', '#8c6a3f'],
  ['#f9e8ee', '#93536e'],
  ['#e3f1f7', '#3d718c'],
] as const

export function teamAvatarColor(index: number) {
  const pair = avatarColors[index]
  if (pair) return { backgroundColor: pair[0], color: pair[1] }
  const hue = (index * 137.508) % 360
  return { backgroundColor: `hsl(${hue}, 44%, 92%)`, color: `hsl(${hue}, 32%, 35%)` }
}

export function formatStay(seconds?: number) {
  if (seconds == null) return '—'
  if (seconds > 0 && seconds < 60) return '不足1分钟'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + '分钟'
  const remainder = minutes % 60
  return Math.floor(minutes / 60) + '小时' + (remainder ? remainder + '分钟' : '')
}

export function teamMemberRow(person: ReportEmployee) {
  const punches = person.punches
    .map((p) => ({
      type: p.type,
      at: p.at || p.received,
      text: p.type === 'CHECK_IN' ? '签到' : '签退',
    }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const events = [
    ...punches,
    ...person.visits.map((v) => ({
      at: v.departed || v.arrived,
      text: (v.departed ? '离店 · ' : '到店 · ') + (v.store || v.customer || '门店待关联'),
    })),
  ]
  return {
    person,
    firstIn: punches.find((p) => p.type === 'CHECK_IN')?.at,
    lastOut: punches.at(-1)?.type === 'CHECK_OUT' ? punches.at(-1)?.at : null,
    visiting: person.visits.some((v) => !v.departed),
    latest: events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0],
  }
}

export function trackMileage(person: ReportEmployee) {
  return person.summaryPending ? '计算中' : person.distanceMeters == null ? (person.workDayId ? '暂无可计里程' : '—') : fieldDistance(person.distanceMeters, true)
}

export function storeMileage(person: ReportEmployee) {
  return person.storeDistanceMeters == null ? '坐标不足' : fieldDistance(person.storeDistanceMeters, true)
}
