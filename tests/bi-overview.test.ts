import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import BiOverviewBoard from '@/views/supply-chain/bi/components/BiOverviewBoard.vue'
import {
  aggregateGoals,
  collectionDonut,
  targetGauge,
  overviewLine,
  overviewPeriods,
  periodBuckets,
} from '@/views/supply-chain/bi/overview-model'
import { meetingFixture } from './fixtures/bi-meeting-data'
import type { SupplyDashboardOperatingAnalysis } from '@/api/core/bi'

const loadRanking = vi.hoisted(() => vi.fn())
vi.mock('@/api/core/bi', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/api/core/bi')>(),
  getOperatingOverviewRanking: loadRanking,
}))

beforeEach(() => loadRanking.mockReset().mockResolvedValue([]))
afterEach(() => vi.unstubAllGlobals())

describe('连续经营总览：年/月、真实聚合和目标口径', () => {
  it('经营总览的月度和年度指标按指定顺序展示，切换排名不改变绩效达成率', async () => {
    const snapshot = meetingFixture()
    const department = snapshot.current.citySalesRanking[0]!
    const receipt = snapshot.current.cityTargetCompletions.find((item) =>
      item.metricCode === 'RECEIPT_AMOUNT' && item.dimensionCode === department.dimensionCode)!
    snapshot.current.cityTargetCompletions = [{ ...receipt, actualValue: 1000 }]
    const template = snapshot.current.metrics[0]!
    snapshot.current.metrics.push(
      { ...template, metricCode: 'receipt_confirmed_amount', value: 600 },
      { ...template, metricCode: 'receipt_pending_amount', value: 100 },
      { ...template, metricCode: 'settled_performance_amount', value: 1000 },
    )
    const scope = { regionCode: department.dimensionCode, regionName: department.dimensionName }
    snapshot.current.operatingDetails = {
      customerRetention: null,
      cityReceipts: [{ ...scope, receiptAmount: 700 }],
      cityMonthlyGoals: [{ ...scope, month: 9, receiptTarget: 4000, salesTarget: 8000,
        orderedStoreTarget: 10, contactedStoreTarget: 0, yangzhangguiSalesTarget: 0, configuredCount: 1 }],
    }
    const wrapper = mount(BiOverviewBoard, {
      props: {
        snapshot, year: 2026, selectedMonth: 9, scopeLabel: '测试范围', loading: false, error: '',
      },
      global: { stubs: { EchartsChart: true, ElDialog: true } },
    })
    expect(wrapper.get('.metric-note').text()).toContain('已确认 600.00 元')
    expect(wrapper.get('.metric-note').text()).toContain('待确认 100.00 元')
    for (const month of [9, null]) {
      await wrapper.setProps({ selectedMonth: month })
      expect(wrapper.get('.overview-goals h2').text()).toBe(month ? '本月指标达成' : '年度指标达成')
      expect(wrapper.findAll('.goal-grid h3').map((heading) => heading.text())).toEqual([
        '销售额', '绩效回款', '杨掌柜销售额', '合作门店数',
      ])
      expect(wrapper.findAll('.overview-kpis h2').map(el => el.text()).slice(0, 3)).toEqual(['本期交易额', '本期到账', '绩效回款'])
      expect(wrapper.findAll('.overview-kpis article')[2]!.text()).toContain('0.10万元')
      expect(wrapper.get('#overview-cities').text()).toContain('绩效达成率')
      expect(wrapper.get('.goal-grid [aria-label^="绩效回款"]').attributes('aria-label')).toContain('25.0%')
      for (const tab of wrapper.findAll('#overview-cities .segmented button')) {
        await tab.trigger('click')
        expect(wrapper.get('.city-completion b').text()).toBe('25.0%')
      }
    }
    wrapper.unmount()
  })
  it('进入商品区才读取当前排名，切换品类单独查询，切回复用结果', async () => {
    let enterViewport!: () => void
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback: IntersectionObserverCallback) {
        enterViewport = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
      }
      observe() {}
      disconnect() {}
    })
    loadRanking.mockImplementation(async (_query, kind) => [{
      dimensionCode: '1',
      dimensionName: kind === 'PRODUCT' ? '台呢' : '桌球用品',
      salesAmount: 100,
    }])
    const snapshot = meetingFixture()
    snapshot.current.operatingDetails = { customerRetention: null, cityReceipts: [], cityMonthlyGoals: [] }
    snapshot.cacheBypass = true
    const wrapper = mount(BiOverviewBoard, {
      props: { snapshot, year: 2026, selectedMonth: 8, scopeLabel: '当前授权范围', loading: false, error: '' },
      global: { stubs: { EchartsChart: true, ElDialog: true } },
    })
    await flushPromises()
    expect(loadRanking).not.toHaveBeenCalled()
    enterViewport()
    await flushPromises()
    expect(loadRanking).toHaveBeenCalledExactlyOnceWith(snapshot.query, 'PRODUCT',
      expect.objectContaining({ cacheBypass: true, signal: expect.any(AbortSignal) }))
    expect(wrapper.get('.product-table').text()).toContain('台呢')

    const rankTab = (label: string) => wrapper.findAll('#overview-customers button').find((button) => button.text() === label)!
    await rankTab('品类').trigger('click')
    await flushPromises()
    expect(loadRanking.mock.calls.map(([, kind]) => kind)).toEqual(['PRODUCT', 'CATEGORY'])
    expect(wrapper.get('.product-table').text()).toContain('桌球用品')
    await rankTab('商品').trigger('click')
    await flushPromises()
    expect(loadRanking).toHaveBeenCalledTimes(2)
    expect(wrapper.get('.product-table').text()).toContain('台呢')
    wrapper.unmount()
  })

  it('历史全年查询完整12个月，当年对齐上年截止日期', () => {
    const now = new Date('2026-09-23T06:00:00Z')
    expect(overviewPeriods(2025, null, now).current).toEqual({
      from: '2025-01-01T00:00:00+08:00',
      to: '2025-12-31T23:59:59.999999+08:00',
    })
    expect(overviewPeriods(2026, null, now).previous?.to).toBe('2025-09-23T23:59:59.999999+08:00')
  })
  it('闰年同比与短月环比不会查询不存在的日期', () => {
    expect(overviewPeriods(2024, null, new Date('2024-02-29T08:00:00Z')).previous?.to).toBe(
      '2023-02-28T23:59:59.999999+08:00',
    )
    expect(overviewPeriods(2026, 3, new Date('2026-03-30T08:00:00Z')).previous?.to).toBe(
      '2026-02-28T23:59:59.999999+08:00',
    )
    expect(() => overviewPeriods(2027, 1, new Date('2026-09-23T08:00:00Z'))).toThrow('尚未开始')
  })
  it('逐日保留月末和原分段边界，同日记录相加，忽略区间外数据', () => {
    const data = meetingFixture().current
    data.from = '2026-08-01T00:00:00+08:00'
    data.to = '2026-08-31T23:59:59+08:00'
    const days = [1, 7, 8, 14, 15, 21, 22, 28, 29, 30, 31, 31]
    data.salesTrend = days.map((day) => ({
      metricCode: 'sales_amount',
      period: `2026-08-${String(day).padStart(2, '0')}`,
      value: day,
      secondaryValue: 0,
    }))
    data.salesTrend.push({ ...data.salesTrend[0]!, period: '2026-09-01' })
    const daily = periodBuckets(data, 'day', false)
    expect(daily).toHaveLength(31)
    expect(daily.filter(Boolean)).toEqual([...days.slice(0, -2), 62])
  })
  it('按日只画到截止日，无交易显示零，缺少指标时保持未知', () => {
    const data = meetingFixture().current
    data.to = '2026-09-09T23:59:59+08:00'
    data.salesTrend = []
    expect(periodBuckets(data, 'day', false)).toEqual(Array(9).fill(0))
    data.metrics = []
    expect(periodBuckets(data, 'day', false)).toEqual(Array(9).fill(null))
  })
  it('年度分别按月汇总交易与到账，未到的月份留空', () => {
    const data = meetingFixture().current
    data.from = '2026-01-01T00:00:00+08:00'
    data.to = '2026-02-09T23:59:59+08:00'
    data.salesTrend = ['01-01', '01-31', '02-01', '02-10'].map((day) => ({
      metricCode: 'sales_amount', period: `2026-${day}`, value: 100, secondaryValue: 0,
    }))
    data.collectionTrend = [
      { metricCode: 'receipt_amount', period: '2026-02-08', value: 280, secondaryValue: 0 },
    ]
    expect(periodBuckets(data, 'month', false)).toEqual([200, 100, ...Array(10).fill(null)])
    expect(periodBuckets(data, 'month', true)).toEqual([0, 280, ...Array(10).fill(null)])
  })
  it.each([[2024, 2, 29, 31], [2026, 3, 31, 28], [2026, 1, 31, 31]])(
    '%i 年 %i 月按相同日号对比到账，短月不补零、长月不溢出',
    (year, month, days, priorDays) => {
      const periods = overviewPeriods(year, month, new Date('2026-09-01T00:00:00Z'))
      const { current, previous } = meetingFixture()
      for (const [data, range] of [[current, periods.current], [previous!, periods.previous!]] as const) {
        Object.assign(data, range)
        data.collectionTrend = [
          { metricCode: 'receipt_amount', period: range.to.slice(0, 10), value: 280, secondaryValue: 0 },
        ]
      }
      const chart = overviewLine(current, previous, 'day', true, true, 'light')
      expect(chart.xAxis).toMatchObject({ data: Array.from({ length: days }, (_, i) => `${i + 1}日`) })
      const [now, prior] = chart.series as { data: ({ value: number } | null)[] }[]
      expect(now!.data.at(-1)?.value).toBe(280)
      expect(prior!.data).toHaveLength(days)
      if (priorDays < days) {
        expect(prior!.data[priorDays - 1]?.value).toBe(280)
        expect(prior!.data.slice(priorDays)).toEqual(Array(days - priorDays).fill(null))
      } else {
        expect(prior!.data.at(-1)?.value).toBe(priorDays === days ? 280 : 0)
      }
    },
  )
  it('切换指标和统计周期时同步更新标题、横轴和金额', async () => {
    const snapshot = meetingFixture()
    const wrapper = mount(BiOverviewBoard, {
      props: { snapshot, year: 2026, selectedMonth: 9, scopeLabel: '测试范围', loading: false, error: '' },
      global: { stubs: { EchartsChart: true, ElDialog: true, ElTreeSelect: true } },
    })
    const trend = wrapper.get('.overview-trend')
    const option = () => trend.getComponent({ name: 'EchartsChart' }).props('option')
    expect(trend.get('h2').text()).toBe('每日交易额趋势')
    expect(option().xAxis.data.at(-1)).toBe('21日')
    expect(option().series[0].data[0].value).toBe(snapshot.current.salesTrend[0]!.value / 10000)
    await trend.get('.segmented button:last-child').trigger('click')
    expect(trend.get('h2').text()).toBe('每日到账趋势')
    expect(option().series[0].data[0].value).toBe(snapshot.current.collectionTrend[0]!.value / 10000)
    await wrapper.setProps({ selectedMonth: null })
    expect(trend.get('h2').text()).toBe('每月到账趋势')
    expect(option().xAxis.data).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 1}月`))
    await wrapper.setProps({ year: null })
    expect(option().xAxis.data).toEqual(['2026年'])
    expect(option().series).toHaveLength(1)
    wrapper.unmount()
  })
  it('目标逐城市逐月份累加，不平均百分比或重复乘城市数', () => {
    const rows = ['BJ', 'HZ'].flatMap((regionCode) =>
      Array.from({ length: 12 }, (_, i) => ({
        regionCode,
        regionName: regionCode,
        month: i + 1,
        salesTarget: i === 1 && regionCode === 'BJ' ? 250000 : 100000,
        receiptTarget: 100000,
        contactedStoreTarget: 200,
        yangzhangguiSalesTarget: 0,
        orderedStoreTarget: 100,
        configuredCount: i === 1 && regionCode === 'BJ' ? 1 : 0,
      })),
    )
    const analysis = { cityMonthlyGoals: rows } as SupplyDashboardOperatingAnalysis
    expect(aggregateGoals(analysis, 2)).toMatchObject({
      sales: 350000,
      receipt: 200000,
      cityCount: 2,
      orderedStore: 200,
    })
    expect(aggregateGoals(analysis, null)).toMatchObject({
      sales: 2550000,
      receipt: 2400000,
      orderedStore: 2400,
    })
    expect(aggregateGoals(null, 9)).toBeNull()
  })
  it('目标弧按实际/目标绘制，超额保留真实百分比，缺失不冒充零', () => {
    const gauge = (actual: number | null, target: number | null) =>
      (
        targetGauge(actual, target).series as {
          data: { value: number }[]
          detail: { formatter: () => string }
        }[]
      )[0]!
    expect(gauge(57600, 100000).data[0]!.value).toBeCloseTo(57.6)
    expect(gauge(120000, 100000).data[0]!.value).toBe(100)
    expect(gauge(120000, 100000).detail.formatter()).toBe('120.0%')
    expect(gauge(null, 100000).detail.formatter()).toBe('—')
    expect(gauge(0, 0).detail.formatter()).toBe('—')
  })
  it('订单回款环图按订单累计回款计算，包含后续回款且与本期到账无关', () => {
    const data = meetingFixture().current
    const set = (code: string, value: number) => {
      data.metrics.find((m) => m.metricCode === code)!.value = value
    }
    set('sales_amount', 100)
    set('paid_amount', 20)
    set('receipt_amount', 50)
    const donut = () => collectionDonut(data)
    const slices = () =>
      (donut().series as { data: { value: number }[] }[])[0]!.data.map((d) => d.value)
    expect(slices()[0]).toBeCloseTo(20)
    expect(slices()[1]).toBeCloseTo(80)
    set('paid_amount', 70)
    expect(slices()).toEqual([70, 30])
    set('sales_amount', 0)
    expect((donut().graphic as { style: { text: string } }[])[0]!.style.text).toBe('—')
    expect(slices()).toEqual([0, 100])
    expect((collectionDonut(null).graphic as { style: { text: string } }[])[0]!.style.text).toBe(
      '—',
    )
  })
  it('部门对比默认前八名，原表展开全榜，切换指标后保持展开', async () => {
    const snapshot = meetingFixture()
    const ranking = Array.from({ length: 17 }, (_, i) => ({
      ...snapshot.current.citySalesRanking[0]!,
      dimensionCode: String(i), dimensionName: `部门${i + 1}`, salesAmount: 17 - i,
    }))
    snapshot.current.citySalesRanking = ranking
    snapshot.current.operatingDetails = {
      customerRetention: null,
      cityMonthlyGoals: ranking.map(row => ({
        regionCode: row.dimensionCode, regionName: row.dimensionName, month: 8,
        salesTarget: 0, receiptTarget: 0, contactedStoreTarget: 0,
        yangzhangguiSalesTarget: 0, orderedStoreTarget: 0, configuredCount: 0,
      })),
      cityReceipts: ranking.map((row, i) => ({
        regionCode: row.dimensionCode, regionName: row.dimensionName, receiptAmount: i + 1,
      })),
    }
    const wrapper = mount(BiOverviewBoard, {
      props: { snapshot, year: 2026, selectedMonth: 8, scopeLabel: '当前授权范围', loading: false, error: '' },
      global: { stubs: { EchartsChart: true, ElDialog: true } },
    })
    const names = () => wrapper.findAll('#department-comparison-table .city-link').map(el => el.text())
    const toggle = wrapper.get('[aria-controls="department-comparison-table"]')
    const ordered = ranking.map(row => row.dimensionName)
    expect(names()).toEqual(ordered.slice(0, 8))
    expect(toggle.text()).toBe('展开全部 17 个部门')
    await toggle.trigger('click')
    expect(names()).toEqual(ordered)
    expect(wrapper.get('#department-comparison-table tbody tr:last-child .rank').text()).toBe('17')
    await wrapper.findAll('button').find(b => b.text() === '本期到账排名')!.trigger('click')
    expect(names()).toEqual(ordered.reverse())
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await toggle.trigger('click')
    expect(names()).toEqual(ordered.slice(0, 8))
    wrapper.unmount()
  })
  it('城市交易榜使用同批订单回款20/100，到账榜独立显示50且不带回款率列', async () => {
    const snapshot = meetingFixture()
    snapshot.current.citySalesRanking = [
      {
        rankType: 'CITY',
        dimensionCode: 'CITY1',
        dimensionName: '测试城市',
        regionCode: 'CITY1',
        regionName: '测试城市',
        salesAmount: 100,
        paidAmount: 20,
        unpaidAmount: 80,
        orderCount: 1,
        customerCount: 1,
        rate: 0.2,
      },
    ]
    snapshot.current.operatingDetails = {
      customerRetention: null,
      cityMonthlyGoals: [
        {
          regionCode: 'CITY1',
          regionName: '测试城市',
          month: 8,
          salesTarget: 100000,
          receiptTarget: 100000,
          contactedStoreTarget: 200,
          yangzhangguiSalesTarget: 0,
          orderedStoreTarget: 100,
          configuredCount: 0,
        },
      ],
      cityReceipts: [{ regionCode: 'CITY1', regionName: '测试城市', receiptAmount: 50 }],
    }
    const wrapper = mount(BiOverviewBoard, {
      props: {
        snapshot,
        year: 2026,
        selectedMonth: 8,
        scopeLabel: '当前授权范围',
        loading: false,
        error: '',
      },
      global: { stubs: { EchartsChart: true, ElDialog: true } },
    })
    const table = () => wrapper.get('.overview-cities table')
    expect(wrapper.find('[aria-controls="department-comparison-table"]').exists()).toBe(false)
    expect(table().text()).toContain('本期回款额')
    expect(table().text()).toContain('本期回款率')
    expect(table().find('tbody tr').text()).toContain('20.0%')
    const payments = wrapper.findAll('button').find((b) => b.text() === '本期到账排名')!
    await payments.trigger('click')
    expect(table().text()).toContain('本期到账')
    expect(table().text()).not.toContain('本期回款率')
    expect(table().find('tbody tr').text()).toContain('50.00')
    wrapper.unmount()
  })
  it('年/月和到账排名可切换，全年复购使用全年去重字段', async () => {
    const snapshot = meetingFixture()
    snapshot.analysis = {
      customerRetention: {
        orderingCustomerCount: 10,
        returningCustomerCount: 2,
        newCustomerCount: 4,
        annualReturningCustomerCount: 6,
      },
      cityReceipts: [],
      cityMonthlyGoals: [],
    } as unknown as SupplyDashboardOperatingAnalysis
    const wrapper = mount(BiOverviewBoard, {
      props: {
        snapshot,
        year: 2026,
        selectedMonth: null,
        scopeLabel: '当前授权范围',
        loading: false,
        error: '',
      },
      global: { stubs: { EchartsChart: true, ElDialog: true, ElTreeSelect: true } },
    })
    expect(wrapper.text()).toContain('60.0%')
    expect(wrapper.get('.metric-note').attributes('title')).toContain('含历史订单本期到账')
    expect(wrapper.get('.metric-note').text()).toContain('已确认 — 元')
    expect(wrapper.get('.metric-note').text()).toContain('待确认 — 元')
    const periodSelect = wrapper.getComponent({ name: 'ElTreeSelect' })
    periodSelect.vm.$emit('update:modelValue', '2026-08')
    expect(wrapper.emitted('period')?.at(-1)).toEqual([2026, 8])
    periodSelect.vm.$emit('update:modelValue', '2026')
    expect(wrapper.emitted('period')?.at(-1)).toEqual([2026, null])
    periodSelect.vm.$emit('update:modelValue', 'ALL')
    expect(wrapper.emitted('period')?.at(-1)).toEqual([null, null])
    const receipts = wrapper.findAll('button').find((b) => b.text() === '本期到账排名')!
    await receipts.trigger('click')
    expect(receipts.classes()).toContain('active')
    expect(wrapper.find('.meeting-pages').exists()).toBe(false)
    wrapper.unmount()
  })
})
