import type { EChartsCoreOption } from 'echarts/core'
import type { SupplyDashboardOverview, SupplyDashboardOperatingAnalysis } from '@/api/core/bi'
import { businessDate, businessDateRange, businessMonthRange } from '@/utils/business-date'
import { finite, meetingMetric, moneyYuan, percentage, rate, type MeetingSnapshot } from './meeting-model'

export const ALL_TIME_START_YEAR = 2020

export function overviewPeriods(year: number | null, month: number | null, now = new Date()) {
  const today = businessDate(now)
  if (year == null) {
    return {
      current: businessDateRange(`${ALL_TIME_START_YEAR}-01-01`, today),
      previous: null as { from: string; to: string } | null,
      end: today,
      partial: false,
      allTime: true,
    }
  }
  const key = `${year}-${String(month || 1).padStart(2, '0')}`
  const [from, end] = month ? businessMonthRange(key) : [`${year}-01-01`, `${year}-12-31`]
  if (from! > today) throw new Error('所选期间尚未开始')
  const to = end! < today ? end! : today
  const previousKey = month
    ? new Date(Date.parse(from!) - 86400000).toISOString().slice(0, 7)
    : `${year - 1}`
  const [oldFrom, oldEnd] = month
    ? businessMonthRange(previousKey)
    : [`${previousKey}-01-01`, `${previousKey}-12-31`]
  const aligned = month ? `${previousKey}-${to.slice(8)}` : `${previousKey}${to.slice(4)}`
  // Clamp Feb 29 when comparing a leap year with a non-leap year.
  const oldMonthEnd = businessMonthRange(aligned.slice(0, 7))[1]
  const oldTo = to === end ? oldEnd! : aligned > oldMonthEnd ? oldMonthEnd : aligned
  return {
    current: businessDateRange(from!, to),
    previous: businessDateRange(oldFrom!, oldTo),
    end: end!,
    partial: to < end!,
    allTime: false,
  }
}

export function overviewTrendNote(snapshot: Pick<MeetingSnapshot, 'current' | 'previous'> | null, annual: boolean) {
  if (!snapshot) return ''
  const cutoff = businessDate(snapshot.current.to)
  const priorCutoff = snapshot.previous ? businessDate(snapshot.previous.to) : ''
  const end = annual ? `${cutoff.slice(0, 4)}-12-31` : businessMonthRange(cutoff.slice(0, 7))[1]
  if (cutoff < end) {
    return `本期截至 ${cutoff}` + (priorCutoff ? `，同期截至 ${priorCutoff}` : '')
  }
  if (annual || !priorCutoff || priorCutoff.slice(8) === cutoff.slice(8)) return ''
  const days = Math.min(Number(cutoff.slice(8)), Number(priorCutoff.slice(8)))
  return `两个月的合计均按整月统计，图中仅对比 1–${days} 日的同期数据。`
}

type TrendInterval = 'day' | 'month'

export function periodBuckets(
  data: SupplyDashboardOverview | null,
  interval: TrendInterval,
  receipt: boolean,
) {
  const cutoff = data ? businessDate(data.to) : ''
  const position = (date: string) => Number(interval === 'month' ? date.slice(5, 7) : date.slice(8))
  const elapsed = data ? position(cutoff) : 0
  const size = interval === 'month' ? 12 : elapsed
  const values: (number | null)[] = Array(size).fill(null)
  if (!data || meetingMetric(data, receipt ? 'receipt_amount' : 'sales_amount') == null)
    return values
  const start = businessDate(data.from)
  values.fill(0, 0, elapsed)
  for (const point of receipt ? data.collectionTrend : data.salesTrend) {
    const day = point.period.slice(0, 10)
    if (day > cutoff || day < start || finite(point.value) == null) continue
    const index = position(day) - 1
    if (index >= 0 && index < elapsed) values[index] = (values[index] || 0) + point.value
  }
  return values
}

export type OverviewChartTheme = 'dark' | 'light'

export function overviewLine(
  current: SupplyDashboardOverview | null,
  previous: SupplyDashboardOverview | null,
  interval: TrendInterval | 'year',
  receipt: boolean,
  yuan = false,
  theme: OverviewChartTheme = 'dark',
): EChartsCoreOption {
  const light = theme === 'light'
  const annual = interval === 'month'
  const daily = interval === 'day'
  const allTime = interval === 'year'
  const { values, labels } = (() => {
    if (interval !== 'year') {
      const values = periodBuckets(current, interval, receipt)
      return { values, labels: values.map((_, i) => `${i + 1}${annual ? '月' : '日'}`) }
    }

    const endYear = current ? Number(businessDate(current.to).slice(0, 4)) : new Date().getFullYear()
    const map = new Map<number, number>()
    let minYear = endYear
    if (current && meetingMetric(current, receipt ? 'receipt_amount' : 'sales_amount') != null) {
      for (const point of receipt ? current.collectionTrend : current.salesTrend) {
        const y = Number(point.period.slice(0, 4))
        if (!Number.isFinite(y) || finite(point.value) == null) continue
        if (y < minYear) minYear = y
        map.set(y, (map.get(y) || 0) + point.value)
      }
    }
    const startYear = Math.min(minYear, endYear)
    const years: number[] = []
    for (let y = startYear; y <= endYear; y++) years.push(y)
    return {
      labels: years.map((y) => `${y}年`),
      values: years.map((y) => map.get(y) ?? 0),
    }
  })()
  const prior = previous && interval !== 'year' ? periodBuckets(previous, interval, receipt) : null
  const peak = Math.max(0, ...values.map((value) => value ?? 0))
  const peakIndex = peak > 0 ? values.indexOf(peak) : -1
  const color = light ? (receipt ? '#059669' : '#2563eb') : receipt ? '#55efb4' : '#3288ff'
  const compareColor = light ? '#64748b' : '#c2d4e8'
  const background = light ? '#ffffff' : '#071f2c'
  const axisText = light ? '#64748b' : '#a8bcd6'
  const axisLineColor = light ? '#cbd5e1' : '#34506d'
  const splitLineColor = light ? '#e2e8f0' : '#20344b'
  const labelText = light ? '#0f172a' : '#eaf3ff'
  const series = (rawValues: (number | null)[], compare: boolean) => {
    const isBar = !annual && !compare
    return {
      name: compare ? (annual ? '上年同期' : '上月同期') : '本期',
      type: isBar ? 'bar' : 'line',
      ...(isBar
        ? {
            barMaxWidth: 52,
            ...(daily ? { barWidth: '58%' } : { barMinWidth: 26 }),
            itemStyle: {
              borderRadius: daily ? [3, 3, 0, 0] : [6, 6, 0, 0],
              color: {
                type: 'linear' as const,
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  { offset: 0, color: light ? (receipt ? '#10b981' : '#3b82f6') : color },
                  { offset: 1, color },
                ],
              },
            },
          }
        : {
            smooth: false,
            symbol: 'circle',
            symbolSize: daily ? 5 : compare ? 6 : 8,
            connectNulls: false,
            itemStyle: {
              color: compare ? compareColor : color,
              ...(!compare || daily ? { borderColor: background, borderWidth: daily ? 1 : 2 } : {}),
            },
            lineStyle: {
              color: compare ? compareColor : color,
              width: compare ? 2 : 2.5,
              ...(daily ? { shadowColor: background, shadowBlur: 2 } : {}),
              type: compare ? 'dashed' : 'solid',
            },
            ...(compare
              ? {}
              : {
                  areaStyle: light
                    ? {
                        color: {
                          type: 'linear' as const,
                          x: 0,
                          y: 0,
                          x2: 0,
                          y2: 1,
                          colorStops: [
                            { offset: 0, color: receipt ? 'rgba(5, 150, 105, 0.18)' : 'rgba(37, 99, 235, 0.18)' },
                            { offset: 1, color: receipt ? 'rgba(5, 150, 105, 0.01)' : 'rgba(37, 99, 235, 0.01)' },
                          ],
                        },
                      }
                    : { color, opacity: 0.08 },
                }),
          }),
      data: labels.map((_, index) => {
        const value = rawValues[index]
        return value == null
          ? null
          : {
              value: value / (yuan ? 1 : 10000),
              label: {
                ...(!allTime ? { show: !compare && index === peakIndex } : {}),
                align: allTime || labels.length === 1
                  ? 'center'
                  : index === 0 ? 'left' : index === labels.length - 1 ? 'right' : 'center',
              },
            }
      }),
      label: {
        show: !compare,
        position: 'top',
        distance: 8,
        color: labelText,
        fontSize: 13,
        fontWeight: 600,
        formatter: (p: { value: number | null }) =>
          p.value == null
            ? ''
            : yuan
              ? p.value.toLocaleString('zh-CN', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })
              : `${p.value.toFixed(2)}万`,
      },
      labelLayout: { hideOverlap: true },
    }
  }
  return {
    animation: false,
    textStyle: { fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif' },
    tooltip: {
      trigger: 'axis',
      confine: true,
      renderMode: 'richText',
      backgroundColor: light ? '#0f172a' : '#102b3b',
      borderColor: light ? '#1e293b' : '#345468',
      borderWidth: 1,
      textStyle: { color: '#f8fafc', fontSize: 12 },
      ...(!allTime && current
        ? {
            axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(100,116,139,0.08)' } },
            formatter: (items: { dataIndex: number; seriesIndex: number; marker: string }[]) =>
              items.map(({ dataIndex, seriesIndex, marker }) => {
                const source = seriesIndex === 0 ? current : previous
                const amount = (seriesIndex === 0 ? values : prior)?.[dataIndex]
                if (!source || amount === undefined) return `${marker} 上月无对应日期`
                const prefix = businessDate(source.from).slice(0, daily ? 7 : 4)
                const date = `${prefix}-${String(dataIndex + 1).padStart(2, '0')}`
                return `${marker} ${date}    ${amount == null ? '—' : moneyYuan(amount) + ' 元'}`
              }).join('\n'),
          }
        : {}),
      valueFormatter: (v: unknown) =>
        v == null
          ? '尚未发生'
          : `${Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${yuan ? '元' : '万元'}`,
    },
    legend: {
      top: 0,
      right: 8,
      itemWidth: 14,
      itemHeight: 8,
      textStyle: { color: axisText, fontSize: 12 },
    },
    grid: { left: 12, right: 20, top: 56, bottom: 10, containLabel: true },
    xAxis: {
      type: 'category',
      data: labels,
      boundaryGap: !annual,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: axisLineColor } },
      axisLabel: {
        color: axisText, fontSize: 12, lineHeight: 22,
        interval: allTime ? 0 : 'auto', showMinLabel: true, showMaxLabel: true,
      },
    },
    yAxis: {
      type: 'value',
      name: yuan ? '元' : '万元',
      nameTextStyle: { color: axisText, fontSize: 12 },
      axisLabel: { color: axisText, fontSize: 12 },
      splitLine: { lineStyle: { color: splitLineColor, type: light ? 'dashed' : 'solid' } },
      scale: false,
    },
    series: [series(values, false), ...(prior ? [series(prior, true)] : [])],
  } as EChartsCoreOption
}

export const dashboardIndicators = [
  { metric: 'SALES_AMOUNT', key: 'sales', label: '销售额', unit: '元', note: '按下单日期汇总有效订单的销售额' },
  { metric: 'RECEIPT_AMOUNT', key: 'receipt', label: '绩效回款', unit: '元', note: '按订单结清时的回款日期计入，各回款人按实际贡献分摊' },
  { metric: 'YANGZHANGGUI_SALES_AMOUNT', key: 'yangzhangguiSales', label: '杨掌柜销售额', unit: '元', note: '本期杨掌柜品牌商品的销售额' },
  { metric: 'ORDERED_STORE_COUNT', key: 'orderedStore', label: '合作门店数', unit: '家', note: '本期有有效订单的去重门店数' },
] as const

export function aggregateGoals(
  analysis: Pick<SupplyDashboardOperatingAnalysis, 'cityMonthlyGoals'> | null | undefined,
  month: number | null,
) {
  const rows = analysis?.cityMonthlyGoals?.filter((row) => month == null || row.month === month)
  if (!rows?.length) return null
  const cities = new Map<string, { code: string; name: string; sales: number; receipt: number }>()
  const totals = {
    sales: 0,
    receipt: 0,
    orderedStore: 0,
    yangzhangguiSales: 0,
    configuredCount: 0,
  }
  for (const row of rows) {
    totals.sales += row.salesTarget
    totals.receipt += row.receiptTarget
    totals.orderedStore += row.orderedStoreTarget
    totals.yangzhangguiSales += row.yangzhangguiSalesTarget
    totals.configuredCount += row.configuredCount
    const city = cities.get(row.regionCode) || {
      code: row.regionCode,
      name: row.regionName,
      sales: 0,
      receipt: 0,
    }
    city.sales += row.salesTarget
    city.receipt += row.receiptTarget
    cities.set(row.regionCode, city)
  }
  return { ...totals, cities, cityCount: cities.size }
}

// Completion colour changes continuously at 25 / 50 / 75 / 100 percent.
// Each arc/bar uses a subtle same-hue gradient, not a full rainbow at low completion.
export function completionGradient(completion: number | null, theme: OverviewChartTheme = 'dark') {
  const value = Math.max(0, Math.min(100, completion ?? 0))
  const stops =
    theme === 'light'
      ? [
          { at: 0, rgb: [220, 38, 38] },
          { at: 25, rgb: [220, 38, 38] },
          { at: 50, rgb: [217, 119, 6] },
          { at: 75, rgb: [37, 99, 235] },
          { at: 100, rgb: [5, 150, 105] },
        ]
      : [
          { at: 0, rgb: [255, 91, 105] },
          { at: 25, rgb: [255, 91, 105] },
          { at: 50, rgb: [255, 168, 75] },
          { at: 75, rgb: [246, 214, 90] },
          { at: 100, rgb: [67, 224, 154] },
        ]
  const upper = stops.findIndex((stop) => stop.at >= value)
  const from = stops[Math.max(0, upper - 1)]!
  const to = stops[upper]!
  const fraction = to.at === from.at ? 0 : (value - from.at) / (to.at - from.at)
  const rgb = from.rgb.map((part, i) => Math.round(part + (to.rgb[i]! - part) * fraction))
  const end = `rgb(${rgb.join(', ')})`
  const start =
    theme === 'light'
      ? `rgb(${rgb.map((part) => Math.min(255, Math.round(part + (255 - part) * 0.25))).join(', ')})`
      : `rgb(${rgb.map((part) => Math.round(part * 0.72)).join(', ')})`
  return {
    end,
    css: `linear-gradient(90deg, ${start}, ${end})`,
    chart: {
      type: 'linear' as const,
      x: 0,
      y: 1,
      x2: 1,
      y2: 0,
      colorStops: [
        { offset: 0, color: start },
        { offset: 1, color: end },
      ],
    },
  }
}

export function targetGauge(
  actual: number | null,
  target: number | null,
  width = 10,
  theme: OverviewChartTheme = 'dark',
): EChartsCoreOption {
  const light = theme === 'light'
  const completion = rate(actual, target)
  return {
    animation: false,
    series: [
      {
        type: 'gauge',
        startAngle: 220,
        endAngle: -40,
        center: ['50%', '57%'],
        radius: '92%',
        min: 0,
        max: 100,
        pointer: { show: false },
        progress: {
          show: true,
          roundCap: true,
          width,
          itemStyle: { color: completionGradient(completion, theme).chart },
        },
        axisLine: { roundCap: true, lineStyle: { width, color: [[1, light ? '#e2e8f0' : '#29465a']] } },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: false },
        title: { show: false },
        detail: {
          offsetCenter: [0, '4%'],
          fontSize: light ? 22 : 27,
          fontWeight: 700,
          color: light ? '#0f172a' : '#eaf3ff',
          formatter: () => percentage(completion),
        },
        data: [{ value: Math.max(0, Math.min(100, completion ?? 0)) }],
        silent: true,
      },
    ],
  }
}

// Cohort collection uses cumulative receipts for selected orders, never period cash inflow.
export function collectionDonut(
  data: SupplyDashboardOverview | null,
  theme: OverviewChartTheme = 'dark',
): EChartsCoreOption {
  const light = theme === 'light'
  const paid = meetingMetric(data, 'paid_amount')
  const sales = meetingMetric(data, 'sales_amount')
  const completion = rate(paid, sales)
  const filled = Math.max(0, Math.min(100, completion ?? 0))
  return {
    animation: false,
    graphic: [
      {
        type: 'text',
        left: 'center',
        top: '40%',
        style: {
          text: percentage(completion),
          fill: light ? '#0f172a' : '#eaf3ff',
          fontSize: light ? 28 : 34,
          fontWeight: 700,
        },
      },
      {
        type: 'text',
        left: 'center',
        top: '62%',
        style: {
          text: completion == null ? '暂无可计算数据' : '订单已回款',
          fill: light ? '#64748b' : '#9eb4cc',
          fontSize: 12,
        },
      },
    ],
    series: [
      {
        type: 'pie',
        radius: ['72%', '88%'],
        center: ['50%', '51%'],
        startAngle: 90,
        silent: true,
        label: { show: false },
        data: [
          {
            value: filled,
            name: '已回款',
            itemStyle: { color: completionGradient(completion, theme).chart, borderRadius: 6 },
          },
          { value: 100 - filled, name: '未回款', itemStyle: { color: light ? '#e2e8f0' : '#29465a' } },
        ],
      },
    ],
  }
}
