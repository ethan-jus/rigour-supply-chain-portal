import type { EChartsCoreOption } from 'echarts/core'
import type { SupplyDashboardOverview, SupplyDashboardOperatingAnalysis } from '@/api/core/bi'
import { businessDate, businessDateRange, businessMonthRange } from '@/utils/business-date'
import { finite, meetingMetric, percentage, rate } from './meeting-model'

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

export function periodBuckets(
  data: SupplyDashboardOverview | null,
  annual: boolean,
  receipt: boolean,
) {
  const size = annual ? 12 : 4
  const values: (number | null)[] = Array.from({ length: size }, () => null)
  if (!data || meetingMetric(data, receipt ? 'receipt_amount' : 'sales_amount') == null)
    return values
  const cutoff = businessDate(data.to)
  const elapsed = annual
    ? Number(cutoff.slice(5, 7))
    : Math.min(4, Math.ceil(Number(cutoff.slice(8)) / 7))
  for (let i = 0; i < elapsed; i++) values[i] = 0
  for (const point of receipt ? data.collectionTrend : data.salesTrend) {
    const day = point.period.slice(0, 10)
    if (day > cutoff || day < businessDate(data.from) || finite(point.value) == null) continue
    const index = annual
      ? Number(day.slice(5, 7)) - 1
      : Math.min(3, Math.floor((Number(day.slice(8)) - 1) / 7))
    if (index >= 0 && index < elapsed) values[index] = (values[index] || 0) + point.value
  }
  return values
}

export type OverviewChartTheme = 'dark' | 'light'

export function overviewLine(
  current: SupplyDashboardOverview | null,
  previous: SupplyDashboardOverview | null,
  annual: boolean,
  receipt: boolean,
  yuan = false,
  theme: OverviewChartTheme = 'dark',
  allTime = false,
): EChartsCoreOption {
  const light = theme === 'light'
  const monthEnd = current
    ? businessMonthRange(businessDate(current.from).slice(0, 7))[1].slice(8)
    : '月底'
  const yearlyBuckets = (() => {
    if (!allTime) return null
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
  const labels = yearlyBuckets
    ? yearlyBuckets.labels
    : annual
      ? Array.from({ length: 12 }, (_, i) => `${i + 1}月`)
      : ['1–7日', '8–14日', '15–21日', `22–${monthEnd}日`]
  const color = light ? (receipt ? '#059669' : '#2563eb') : receipt ? '#55efb4' : '#3288ff'
  const compareColor = light ? '#94a3b8' : '#8ea7c5'
  const axisText = light ? '#64748b' : '#a8bcd6'
  const axisLineColor = light ? '#cbd5e1' : '#34506d'
  const splitLineColor = light ? '#e2e8f0' : '#20344b'
  const labelText = light ? '#0f172a' : '#eaf3ff'
  const series = (data: SupplyDashboardOverview | null, compare: boolean) => {
    const isMonthlyBar = light && (!annual || allTime) && !compare
    const rawValues = yearlyBuckets && !compare ? yearlyBuckets.values : periodBuckets(data, annual, receipt)
    return {
      name: compare ? (annual ? '上年同期' : '上月同期') : '本期',
      type: isMonthlyBar ? 'bar' : 'line',
      ...(isMonthlyBar
        ? {
            barMaxWidth: 52,
            barMinWidth: 26,
            itemStyle: {
              borderRadius: [6, 6, 0, 0],
              color: {
                type: 'linear' as const,
                x: 0,
                y: 0,
                x2: 0,
                y2: 1,
                colorStops: [
                  { offset: 0, color: receipt ? '#10b981' : '#3b82f6' },
                  { offset: 1, color: receipt ? '#059669' : '#2563eb' },
                ],
              },
            },
          }
        : {
            smooth: light ? 0.25 : false,
            symbol: 'circle',
            symbolSize: compare ? 6 : 8,
            connectNulls: false,
            itemStyle: {
              color: compare ? compareColor : color,
              ...(light && !compare ? { borderColor: '#ffffff', borderWidth: 2 } : {}),
            },
            lineStyle: {
              color: compare ? compareColor : color,
              width: compare ? 2 : 2.5,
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
      data: rawValues.map((value, index, values) =>
        value == null
          ? null
          : {
              value: value / (yuan ? 1 : 10000),
              label: {
                align: isMonthlyBar ? 'center' : index === 0 ? 'left' : index === values.length - 1 ? 'right' : 'center',
              },
            },
      ),
      label: {
        show: !compare,
        position: 'top',
        distance: 8,
        color: labelText,
        fontSize: annual && !allTime ? 11 : 13,
        fontWeight: light ? 600 : 400,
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
      ...(light
        ? {
            backgroundColor: '#0f172a',
            borderColor: '#1e293b',
            borderWidth: 1,
            textStyle: { color: '#f8fafc', fontSize: 12 },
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
      boundaryGap: light && (!annual || allTime),
      axisTick: { show: false },
      axisLine: { lineStyle: { color: axisLineColor } },
      axisLabel: { color: axisText, fontSize: 12, lineHeight: 22, interval: 0 },
    },
    yAxis: {
      type: 'value',
      name: yuan ? '元' : '万元',
      nameTextStyle: { color: axisText, fontSize: 12 },
      axisLabel: { color: axisText, fontSize: 12 },
      splitLine: { lineStyle: { color: splitLineColor, type: light ? 'dashed' : 'solid' } },
      scale: false,
    },
    series: [series(current, false), ...(previous ? [series(previous, true)] : [])],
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
