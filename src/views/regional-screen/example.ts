import { computeNiceAxis, rangeFor, today, type Reader } from './screen'

// 仅开发预览使用的演示数据（正式生产构建通过 import.meta.env.DEV 自动剔除），不包含真实经营数据。
const mockRaw = {
  month: [
    [380, 1120, 1760, 810, 1390],
    [410, 890, 600, 230, 710],
    [68, 158, 214, 128, 265],
    [48, 122, 140, 224, 184],
  ],
  quarter: [
    [1180, 2190, 2120, 1790, 2810],
    [680, 1290, 1560, 750, 1080],
    [210, 720, 520, 325, 570],
    [270, 495, 340, 460, 575],
  ],
  year: [
    [2860, 5480, 3890, 3290, 4820],
    [1850, 2240, 2490, 1760, 2800],
    [1150, 1980, 2740, 1890, 2300],
    [680, 2280, 1820, 1430, 1780],
  ],
  all: [
    [1420, 4680, 8820, 2210, 5650],
    [1180, 2740, 4720, 2640, 3210],
    [1320, 3150, 5720, 2630, 4690],
    [1280, 2860, 4930, 4190, 4630],
  ],
} as const

function scaleRow(raw: readonly number[], integerStep: boolean) {
  const maxAbs = Math.max(0, ...raw.map((n) => Math.abs(n)))
  if (maxAbs === 0) return { heights: raw.map(() => 0), max: 0, step: 0 }
  const { max, step } = computeNiceAxis(maxAbs, integerStep)
  const heights = raw.map((val) => {
    if (val === 0) return 0
    const h = Math.round((val * 100) / max)
    if (h === 0) return val > 0 ? 1 : -1
    return Math.max(-100, Math.min(100, h))
  })
  return { heights, max, step }
}

export const exampleDisplay: Reader = async (s) => {
  const range = rangeFor(s, today(), '2024-01-01')
  const rawRows: readonly (readonly number[])[] =
    s.period === 'custom'
      ? (() => {
          const days = Math.max(
            1,
            Math.round((Date.parse(range.to) - Date.parse(range.from)) / 86400000) + 1,
          )
          const factor = Math.max(0.35, Math.min(4.5, days / 30))
          const seed = (Date.parse(range.from) / 86400000) * 13 + Date.parse(range.to) / 86400000
          return mockRaw.month.map((row, i) =>
            row.map((base, j) => {
              const wave = 0.72 + 0.48 * Math.abs(Math.sin(seed * 0.294 + i * 23 + j * 7))
              return Math.round(base * factor * wave)
            }),
          )
        })()
      : mockRaw[s.period]

  const scaled = rawRows.map((row, i) => scaleRow(row, i < 2))
  return {
    state: 'READY',
    peopleCoverage: 'READY',
    matchedSales: 80,
    totalSales: 80,
    orderCoverage: 'READY',
    ...range,
    captions: ['一', '二', '三', '四', '五'].map((n, i) => ({
      name: '经营' + n + '区',
      leader: ['林一', '苏二', '方三', '吴四', '陈五'][i],
      cities: [['西安', '兰州'], ['北京'], ['武汉'], ['杭州'], ['深圳']][i],
    })),
    observedAt: new Date().toISOString(),
    leaders: rawRows.map((row) => {
      const max = Math.max(...row)
      return s.period === 'all' || max <= 0 ? [] : row.flatMap((v, i) => (v === max ? [i] : []))
    }),
    heights: scaled.map((item) => item.heights),
    axisMax: scaled.map((item) => item.max),
    axisStep: scaled.map((item) => item.step),
    syncedAt: new Date().toISOString(),
    partial: false,
  }
}
