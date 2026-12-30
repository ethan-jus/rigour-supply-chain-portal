export type MapPosition = [number, number]

interface SourcePosition {
  longitude?: number | null
  latitude?: number | null
  coordinateSystem?: string | null
}

export function hasMapCoordinates(
  point: SourcePosition,
): point is { longitude: number; latitude: number; coordinateSystem: 'GCJ02' | 'WGS84' } {
  const { longitude, latitude, coordinateSystem } = point
  return (
    (coordinateSystem === 'WGS84' || coordinateSystem === 'GCJ02') &&
    longitude != null &&
    latitude != null &&
    Number.isFinite(longitude) &&
    Number.isFinite(latitude) &&
    Math.abs(longitude) <= 180 &&
    Math.abs(latitude) <= 90
  )
}

// 与 Integration 的 Wgs84Gcj02Converter 保持相同范围、椭球参数及六位 HALF_UP 舍入。
const A = 6_378_245
const EE = 0.00669342162296594323
const { PI, sin, cos, sqrt } = Math
function scale(value: number) {
  const [base, exponent = '0'] = Math.abs(value).toString().split('e')
  const magnitude = Math.round(Number(`${base}e${Number(exponent) + 6}`))
  return magnitude === 0 ? 0 : (Math.sign(value) * magnitude) / 1_000_000
}

export function convertGps(lng: number, lat: number): MapPosition {
  if (lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271)
    return [scale(lng), scale(lat)]

  const x = lng - 105
  const y = lat - 35
  const rootX = sqrt(Math.abs(x))
  const common = ((20 * sin(6 * x * PI) + 20 * sin(2 * x * PI)) * 2) / 3
  let dy = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * rootX
  dy += common
  dy += ((20 * sin(y * PI) + 40 * sin((y / 3) * PI)) * 2) / 3
  dy += ((160 * sin((y / 12) * PI) + 320 * sin((y * PI) / 30)) * 2) / 3
  let dx = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * rootX
  dx += common
  dx += ((20 * sin(x * PI) + 40 * sin((x / 3) * PI)) * 2) / 3
  dx += ((150 * sin((x / 12) * PI) + 300 * sin((x / 30) * PI)) * 2) / 3
  const radians = (lat / 180) * PI
  const s = sin(radians)
  const magic = 1 - EE * s * s
  const root = sqrt(magic)
  return [
    scale(lng + (dx * 180) / ((A / root) * cos(radians) * PI)),
    scale(lat + (dy * 180) / (((A * (1 - EE)) / (magic * root)) * PI)),
  ]
}

const displayPositions = new Map<string, MapPosition>()

/** 仅转换用于显示的坐标，保留原始门店位置及坐标系。 */
export function mapPosition(point: SourcePosition): MapPosition | null {
  if (!hasMapCoordinates(point)) return null
  const { longitude, latitude, coordinateSystem } = point
  if (coordinateSystem === 'GCJ02') return [longitude, latitude]
  const key = `${longitude},${latitude}`
  const position = displayPositions.get(key) ?? convertGps(longitude, latitude)
  displayPositions.delete(key)
  displayPositions.set(key, position)
  if (displayPositions.size > 4096) displayPositions.delete(displayPositions.keys().next().value!)
  return [...position]
}
