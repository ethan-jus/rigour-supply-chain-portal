import type { AdminArea, StoreRow } from '@/api/core/crm-store'
import { ApiError } from '@/api/core/error'
import { mapPosition } from './map-coordinates'

export function storePoiQuotaReason(error: unknown) {
  if (!(error instanceof ApiError) || error.status !== 503) return
  for (const { field, reason } of error.details) {
    if (field === 'amap' && (reason === 'AMAP_DAILY_LIMIT' || reason === 'AMAP_RATE_LIMIT'))
      return reason
  }
}

/** Only known, safe reasons receive specific guidance; arbitrary 5xx messages remain hidden. */
export function storePoiErrorMessage(error: unknown): string {
  const reason = storePoiQuotaReason(error)
  if (reason === 'AMAP_DAILY_LIMIT') return '高德今日查询额度已用完，明日可再查。'
  if (reason === 'AMAP_RATE_LIMIT') return '高德查询过于频繁，请稍后重试。'
  if (
    error instanceof ApiError &&
    error.details.some(
      (detail) => detail.field === 'amap' && detail.reason === 'AMAP_IP_NOT_ALLOWED',
    )
  ) {
    return '高德拒绝当前服务器 IP（10005），请将 Integration 集成服务出口公网 IP 加入 Web 服务 Key 的 IP 白名单。'
  }
  return error instanceof Error ? error.message : '操作失败，请稍后重试'
}

export { GEO_REGIONS } from './admin-divisions'
const municipalities = new Set(['110000', '120000', '310000', '500000'])

/** Precompute labels once; the nationwide catalog must not be traversed during option rendering. */
export function storeLeadAreaOptions(areas: AdminArea[], includeParents = false) {
  const index = new Map(areas.map((area) => [area.code, area]))
  const parents = new Set(areas.map((area) => area.parentCode))
  return areas
    .filter(
      (area) =>
        includeParents ||
        area.level === 'COUNTY' ||
        (area.level === 'PREFECTURE' && !parents.has(area.code)),
    )
    .map((area) => {
      const names: string[] = []
      const seen = new Set<string>()
      let node: AdminArea | undefined = area
      while (node && !seen.has(node.code)) {
        seen.add(node.code)
        names.unshift(node.name)
        node = index.get(node.parentCode ?? '')
      }
      return { value: area.code, label: names.join(' / ') }
    })
}

/** Only the authority-filtered catalog may enter these selectors. Parent labels do not grant scope. */
export function storeAreaOptions(
  areas: AdminArea[],
  region: string,
  province: string,
  city: string,
) {
  const index = new Map(areas.map((a) => [a.code, a]))
  const provinceOf = (a: AdminArea) => {
    const visited = new Set<string>()
    let node: AdminArea | undefined = a
    while (node && node.level !== 'PROVINCE' && !visited.has(node.code)) {
      visited.add(node.code)
      node = index.get(node.parentCode ?? '')
    }
    return node?.level === 'PROVINCE' ? node : undefined
  }
  const provinces = areas.filter(
    (a) => a.level === 'PROVINCE' && (!region || a.regionCode === region),
  )
  const provinceSet = new Set(provinces.map((a) => a.code))
  const permitted = (a: AdminArea) => {
    const p = provinceOf(a)
    return !!p && provinceSet.has(p.code) && (!province || p.code === province)
  }
  return {
    regions: [
      ...new Set(
        areas
          .filter((a) => a.level === 'PROVINCE')
          .map((a) => a.regionCode)
          .filter((c): c is string => !!c),
      ),
    ],
    provinces,
    cities: areas.filter(
      (a) => (a.level === 'PREFECTURE' || municipalities.has(a.code)) && permitted(a),
    ),
    counties: areas.filter(
      (a) => a.level === 'COUNTY' && permitted(a) && (!city || a.parentCode === city),
    ),
  }
}

/** The company coordinates drive the marker; POI availability is not required. */
export function storeMapUrl(
  store: Pick<StoreRow, 'name' | 'longitude' | 'latitude' | 'coordinateSystem'>,
): string | null {
  const position = mapPosition(store)
  if (!position) return null
  const params = new URLSearchParams({
    position: position.join(','),
    name: store.name,
    coordinate: 'gaode',
    callnative: '0',
    src: 'rigour-crm',
  })
  return `https://uri.amap.com/marker?${params.toString()}`
}

export function remainingTime(time: string | null, now = Date.now()): string {
  if (!time || !Number.isFinite(Date.parse(time))) return '—'
  const minutes = Math.ceil((Date.parse(time) - now) / 60000)
  if (minutes <= 0) return '已到期，待核验'
  if (minutes < 60) return `${minutes}分钟`
  const hours = Math.ceil(minutes / 60)
  return hours <= 48 ? `${hours}小时` : `${Math.ceil(hours / 24)}天`
}

// Fallback labels only keep existing records legible while the dictionary is loading.
export const STORE_BUSINESS_STATUS_LABELS: Record<string, string> = {
  UNKNOWN: '待核实',
  OPEN: '营业中',
  TEMP_CLOSED: '暂时停业',
  CLOSED: '已停业',
}
export const storeWorkBlocked = (store: Pick<StoreRow, 'businessStatus'>) =>
  ['TEMP_CLOSED', 'CLOSED'].includes(store.businessStatus)
