export interface Caption {
  name: string
  leader: string
  cities: string[]
}

export const presetPeriods = {
  month: '本月',
  quarter: '本季度',
  year: '本年',
  all: '累计',
} as const

export const periods = {
  ...presetPeriods,
  custom: '自定义',
} as const

export type PresetPeriod = keyof typeof presetPeriods
export type Period = keyof typeof periods

export interface WindowDates {
  from: string
  to: string
}

export type Selection = { period: Exclude<Period, 'custom'> } | ({ period: 'custom' } & WindowDates)

export interface DisplayData extends WindowDates {
  state: 'READY'
  syncedAt: string
  partial: boolean
  heights: (number | null)[][]
  captions: Caption[]
  observedAt: string | null
  orderCoverage: 'READY' | 'PARTIAL' | 'UNLINKED'
  matchedSales: number
  totalSales: number
  peopleCoverage: 'READY' | 'WAITING' | 'PARTIAL'
  leaders?: number[][]
  axisMax?: number[]
  axisStep?: number[]
}

export type Result =
  | DisplayData
  | { state: 'PAIRING'; code: string }
  | { state: 'WAITING' | 'CONFIGURE' | 'REVOKED' | 'INVALID' }

export type Reader = (selection: Selection, signal: AbortSignal) => Promise<Result>

const NICE_MULTIPLIERS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10] as const

const chinaTime = (date: Date) => new Date(date.getTime() + 8 * 3600000).toISOString()
export const today = () => chinaTime(new Date()).slice(0, 10)
export const syncTime = (iso: string) => chinaTime(new Date(iso)).slice(5, 16).replace('T', ' ')

export function rangeFor(s: Selection, day: string, first: string): WindowDates {
  if (s.period === 'custom') return { from: s.from, to: s.to }
  const m = Number(day.slice(5, 7))
  const quarter = String(1 + 3 * Math.floor((m - 1) / 3)).padStart(2, '0')
  const starts = {
    month: day.slice(0, 7) + '-01',
    quarter: day.slice(0, 5) + quarter + '-01',
    year: day.slice(0, 4) + '-01-01',
    all: first,
  }
  return { from: starts[s.period], to: day }
}

export function formatRange(d: WindowDates) {
  const start = d.from.replaceAll('-', '.')
  const end = d.to.slice(d.from.slice(0, 4) === d.to.slice(0, 4) ? 5 : 0).replaceAll('-', '.')
  return d.from === d.to ? start : start + ' — ' + end
}

/**
 * 格式化纵轴纯数字刻度（不含单位字样），自动处理浮点尾数与千分位分隔。
 */
export function formatAxisValue(val: number): string {
  if (!Number.isFinite(val) || Math.abs(val) < 1e-9) return '0'
  const rounded = Math.round(val * 1e6) / 1e6
  if (Math.abs(rounded) >= 1000) {
    return rounded.toLocaleString('en-US', { maximumFractionDigits: 4 })
  }
  return String(rounded)
}

/**
 * 按当前维度最大绝对值计算 3~4 档整洁刻度上限与步长（与后端 RegionalDisplayService 保持一致）。
 */
export function computeNiceAxis(
  maxAbs: number,
  integerStep: boolean,
): { max: number; step: number } {
  if (!Number.isFinite(maxAbs) || maxAbs <= 0) return { max: 0, step: 0 }
  const safeMax = Math.max(maxAbs, 1e-6)
  if (integerStep && maxAbs <= 4) {
    return { max: Math.max(3, Math.ceil(maxAbs)), step: 1 }
  }
  let bestMax = 0
  let bestStep = 0
  let bestScore = Number.POSITIVE_INFINITY

  for (const div of [4, 3]) {
    const rough = (safeMax * 1.05) / div
    const mag = 10 ** Math.floor(Math.log10(rough))
    for (const m of NICE_MULTIPLIERS) {
      const step = Math.round(m * mag * 1e8) / 1e8
      if (step <= 0) continue
      if (integerStep && (step < 1 || !Number.isInteger(step))) continue
      const ticks = Math.max(3, Math.ceil(maxAbs / step - 1e-12))
      if (ticks > 4) continue
      const candidateMax = Math.round(step * ticks * 1e8) / 1e8
      if (candidateMax < maxAbs - 1e-12) continue
      const fill = maxAbs / candidateMax
      const preferClean = m === 1 || m === 2 || m === 2.5 || m === 5 || m === 10 ? 0 : 0.035
      const score = Math.abs(fill - 0.88) + preferClean
      if (score < bestScore) {
        bestScore = score
        bestMax = candidateMax
        bestStep = step
      }
    }
  }

  if (bestMax <= 0) {
    const step = integerStep
      ? Math.max(1, Math.ceil(maxAbs / 3))
      : Math.ceil((maxAbs / 3) * 1e4) / 1e4
    return { max: Math.round(step * 3 * 1e8) / 1e8, step }
  }
  return { max: bestMax, step: bestStep }
}

function validAxisBounds(axisMax: unknown, axisStep: unknown): boolean {
  if (axisMax === undefined && axisStep === undefined) return true
  if (
    !Array.isArray(axisMax) ||
    !Array.isArray(axisStep) ||
    axisMax.length !== 4 ||
    axisStep.length !== 4
  ) {
    return false
  }
  return axisMax.every((max, i) => {
    const step = axisStep[i]
    if (typeof max !== 'number' || typeof step !== 'number') return false
    if (!Number.isFinite(max) || !Number.isFinite(step) || max < 0 || step < 0) return false
    if (max === 0) return step === 0
    return step > 0 && step <= max
  })
}

export const readDisplay: Reader = async (selection, signal) => {
  const query = new URLSearchParams({ ...selection, metric: 'people-v3' })
  const res = await fetch('/api/v1/analytics/regional-display?' + query, {
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  })
  if (res.status === 401 || res.status === 403) return { state: 'REVOKED' }
  if (!res.ok) throw new Error('读取失败')
  const body = await res.json()
  const data: Result = body.data
  if (
    body.code !== 'OK' ||
    !data ||
    !['PAIRING', 'READY', 'WAITING', 'CONFIGURE', 'INVALID', 'REVOKED'].includes(data.state)
  )
    throw new Error('无效响应')
  if (
    data.state === 'READY' &&
    (!Number.isFinite(Date.parse(data.syncedAt)) ||
      data.captions?.length !== 5 ||
      !data.captions.every(
        (c) =>
          typeof c.name === 'string' && typeof c.leader === 'string' && Array.isArray(c.cities),
      ) ||
      !['READY', 'WAITING', 'PARTIAL'].includes(data.peopleCoverage) ||
      !Number.isInteger(data.matchedSales) ||
      !Number.isInteger(data.totalSales) ||
      data.matchedSales < 0 ||
      data.matchedSales > data.totalSales ||
      (data.peopleCoverage === 'WAITING') !== (data.observedAt == null) ||
      !['READY', 'PARTIAL', 'UNLINKED'].includes(data.orderCoverage) ||
      (data.observedAt != null && !Number.isFinite(Date.parse(data.observedAt))) ||
      data.heights?.length !== 4 ||
      !data.heights.every(
        (row) =>
          row.length === 5 &&
          row.every((n) => n === null || (Number.isInteger(n) && Math.abs(n) <= 100)),
      ) ||
      (data.leaders !== undefined &&
        (!Array.isArray(data.leaders) ||
          data.leaders.length !== 4 ||
          !data.leaders.every(
            (row, i) =>
              Array.isArray(row) &&
              row.every((j) => Number.isInteger(j) && (data.heights[i][j] ?? 0) > 0),
          ))) ||
      !validAxisBounds(data.axisMax, data.axisStep))
  ) {
    throw new Error('大屏数据不完整')
  }
  return data
}
