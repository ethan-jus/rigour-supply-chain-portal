import type { SupplyDashboardTargetCompletionItem } from '@/api/core/bi'
import type { Figure } from './cockpit-model'
import { exactAmount, heatmap, percent, ratio } from './cockpit-charts'

const metricNames: Record<string, string> = {
  CONTACTED_STORE_COUNT: '建联门店数',
  ORDERED_STORE_COUNT: '有效门店数',
  YANGZHANGGUI_SALES_AMOUNT: '杨掌柜品牌销售额',
  SALES_AMOUNT: '销售总额',
  PAID_AMOUNT: '本期回款额（按订单日期）',
  RECEIPT_AMOUNT: '本期结清业绩（按结清回款日期）',
  CONTACTED_CUSTOMER: '留资客户',
  NEW_CUSTOMER: '新增合作客户',
  REPEAT_CUSTOMER: '复购客户',
  COOPERATED_CUSTOMER: '合作客户',
}

export function targetCompletionFigure(
  source: SupplyDashboardTargetCompletionItem[],
  city: boolean,
  span: Figure['span'],
): Figure {
  const metrics = [...new Set(source.map((row) => row.metricCode.toUpperCase()))]
  const people = new Map<
    string,
    {
      name: string
      metrics: Map<
        string,
        {
          actual: number | null
          target: number
          partial: boolean
          coverage?: string
        }
      >
    }
  >()
  for (const row of source) {
    const person = people.get(row.dimensionCode) || { name: row.dimensionName, metrics: new Map() }
    const code = row.metricCode.toUpperCase()
    const values = person.metrics.get(code) || { actual: null, target: 0, partial: false }
    if (row.actualValue != null && Number.isFinite(row.actualValue))
      values.actual = (values.actual ?? 0) + row.actualValue
    if (Number.isFinite(row.targetValue) && row.targetValue > 0) values.target += row.targetValue
    if (row.configuredMonthCount != null && row.periodMonthCount != null) {
      values.partial ||= row.configuredMonthCount < row.periodMonthCount
      values.coverage = `${row.configuredMonthCount}/${row.periodMonthCount}个月`
    }
    person.metrics.set(code, values)
    people.set(row.dimensionCode, person)
  }
  const names = metrics.map(
    (code) =>
      metricNames[code] ||
      source.find((row) => row.metricCode.toUpperCase() === code)?.metricName ||
      code,
  )
  const plot = [...people].map(([key, person]) => ({
    key,
    name: person.name,
    values: metrics.map((code) => {
      const value = person.metrics.get(code)
      return value?.actual != null ? ratio(value.actual, value.target) : null
    }),
  }))
  const configured = plot.some((row) => row.values.some((value) => value != null))
  const partial = [...people.values()].some((person) =>
    [...person.metrics.values()].some((value) => value.partial),
  )
  const option = heatmap(plot, names, {
    missingLabel: '未配置',
    cellKey: (row, x) => JSON.stringify([row.key, metrics[x]]),
  })
  const cell = (raw: unknown) => {
    const point = (raw as { data: { value: number[] } }).data.value
    const person = people.get(plot[point[1]]?.key)
    return { point, person, value: person?.metrics.get(metrics[point[0]]) }
  }
  option.tooltip = {
    trigger: 'item',
    confine: true,
    renderMode: 'richText',
    formatter: (raw: unknown) => {
      const { point, person, value } = cell(raw)
      const rate = value?.actual == null ? null : ratio(value.actual, value.target)
      const coverage = value?.coverage
        ? `\n目标覆盖 ${value.coverage}${value.partial ? '，部分月份未配置' : ''}`
        : ''
      return `${person?.name || ''}\n${names[point[0]]} ${value?.target === 0 ? '不考核' : value?.actual == null ? '数据待接入' : percent(rate)}${coverage}`
    },
  }
  const series = option.series as { label: { formatter: (raw: unknown) => string } }[]
  series[0].label.formatter = (raw) => {
    const { point, value } = cell(raw)
    return value?.target === 0 ? '不考核' : `${percent(point[2])}${value?.partial ? '*' : ''}`
  }
  return {
    id: 'targets',
    title: city ? '城市目标达成与缺口' : '销售目标达成与缺口',
    span: configured ? 12 : span,
    compact: !configured,
    height: Math.max(210, Math.min(plot.length, 8) * 30 + 85),
    option,
    rows: [...people].flatMap(([code, person]) =>
      metrics.flatMap((metric, i) => {
        const value = person.metrics.get(metric)
        if (!value) return []
        const format = metric.endsWith('_AMOUNT')
          ? exactAmount
          : (number: number | null) =>
              number == null ? '—' : number.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
        return [
          {
            key: JSON.stringify([code, metric]),
            groupKey: code,
            name: person.name,
            kind: 'target' as const,
            code,
            regionCode: city ? code : undefined,
            ownerStaffCode: city ? undefined : code,
            cells: {
              指标: names[i],
              实际: format(value.actual),
              目标: value.target > 0 ? format(value.target) : '0（不考核）',
              达成率: percent(value.actual == null ? null : ratio(value.actual, value.target)),
              目标覆盖: value.coverage
                ? `${value.coverage}${value.partial ? ' · 部分月份未配置' : ''}`
                : '未提供月份覆盖',
              统计口径:
                metric === 'CONTACTED_STORE_COUNT'
                  ? '当月新增企业微信建联去重门店，实际数据待接入'
                  : metric === 'ORDERED_STORE_COUNT'
                    ? '期间有有效下单的去重门店，包含新老客户'
                    : metric === 'YANGZHANGGUI_SALES_AMOUNT'
                      ? '期间杨掌柜品牌商品销售额，包含在销售总额内'
                      : metric === 'CONTACTED_CUSTOMER'
                        ? '当前有效留资客户存量，仅单月比较'
                        : metric === 'COOPERATED_CUSTOMER'
                          ? '已配置月份内去重下单客户'
                          : metric === 'PAID_AMOUNT'
                            ? '已配置月份内订单的累计回款'
                            : metric === 'RECEIPT_AMOUNT'
                              ? '按到账日期统计，包含历史订单在已配置月份内到账'
                              : '已配置月份内订单销售额',
              缺口:
                value.target > 0
                  ? value.actual == null
                    ? '—'
                    : format(Math.max(0, value.target - value.actual))
                  : '不考核',
            },
          },
        ]
      }),
    ),
    empty: '当前期间尚无目标配置',
    emptyAction: 'target',
    note: configured
      ? `达成率按已配置月份计算${partial ? '；* 部分月份未配置' : ''}；建联为当月新增企微门店，有效为期间去重下单门店`
      : undefined,
  }
}
