import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import BiSalesMeetingBoard from '@/views/supply-chain/bi/components/BiSalesMeetingBoard.vue'
import {
  personalGoal,
  salesDashboardRows,
  salesCustomerStats,
  salesProductTotals,
} from '@/views/supply-chain/bi/sales-dashboard-model'
import { salesDashboardFixture } from './fixtures/bi-sales-dashboard-data'
vi.mock('element-plus/es/components/image/style/css', () => ({}))
Element.prototype.scrollIntoView = vi.fn()
const props = () => ({
  snapshot: salesDashboardFixture(),
  detail: salesDashboardFixture(),
  selectedCode: '',
  regionCode: '',
  cities: [],
  period: { from: '2026-08-01', to: '2026-08-31' },
  maxDate: '2026-09-24',
  scopeLabel: '测试范围',
})
const render = (extra = {}) =>
  mount(BiSalesMeetingBoard, {
    props: { ...props(), ...extra },
    global: {
      stubs: { EchartsChart: true },
    },
  })
describe('销售经营看板', () => {
  it('绩效达成率按绩效回款除以回款指标计算，两种排名和个人页共用同一结果', async () => {
    const snapshot = salesDashboardFixture()
    const person = snapshot.sales!.people.find((p) => p.code === 'S1')!
    Object.assign(person, { sales: 2000, receipts: 700, settledPerformance: 1000, pendingAmount: 300 })
    snapshot.sales!.goals = [{ code: 'S1', month: 8, metric: 'RECEIPT_AMOUNT', target: 4000 }]
    const w = render({ snapshot })
    for (const tab of w.findAll('.sales-tabs button')) {
      await tab.trigger('click')
      const headers = w.findAll('.sales-rank-table th').map((header) => header.text())
      expect(headers[2]).toBe('绩效回款(元)')
      const row = w.findAll('.sales-rank-table tbody tr').find((tr) => tr.text().includes(person.name))!
      expect(row.text()).toContain('1,000.00')
      expect(row.text()).toContain('25.0%')
    }
    await w.setProps({ selectedCode: 'S1', detail: snapshot })
    expect(w.find('#sales-performance').text()).toContain('累计待回款0.03万元')
    expect(w.find('.sales-goals').text()).toContain('1,000.00')
  })
  it('姓名搜索的人员范围不随交易额和到账排名切换而改变', () => {
    const snapshot = salesDashboardFixture()
    snapshot.sales!.people[0] = {
      ...snapshot.sales!.people[0]!,
      name: '王凤',
      employmentStatus: 'LEFT',
      sales: 0,
      receipts: 120,
    }
    expect(salesDashboardRows(snapshot, false, 8, '王凤').map((p) => p.code)).toEqual(['S1'])
    expect(salesDashboardRows(snapshot, true, 8, '王凤').map((p) => p.code)).toEqual(['S1'])
  })
  it('搜索姓名同时改变指标范围，清空恢复汇总，个人详情不受影响', async () => {
    const w = render()
    const all = w.get('.sales-kpis').text()
    await w.get('[aria-label="搜索销售"]').setValue('张明')
    expect(w.emitted('filter')?.at(-1)).toEqual([['S1']])
    expect(w.get('.sales-kpis').text()).not.toContain('3.60万元')
    const summary = {
      sales: 234,
      receipts: 120,
      customers: 3,
      newCustomers: 1,
      returningCustomers: 2,
      annualReturningCustomers: 2,
    }
    await w.setProps({
      filteredSummary: { current: summary, previous: { ...summary, sales: 117 } },
    })
    expect(w.get('.sales-kpis').text()).toContain('0.02万元')
    expect(w.get('.sales-kpis').text()).toContain('0.01万元')
    expect(w.get('.sales-kpis').text()).toContain('66.7%')
    expect(w.get('.sales-kpis').text()).toContain('+100.0%')
    await w.setProps({ selectedCode: 'S1' })
    expect(w.get('.sales-kpis').text()).toContain('3.60万元')
    await w.setProps({ selectedCode: '' })
    await w.get('[aria-label="搜索销售"]').setValue('')
    expect(w.emitted('filter')?.at(-1)).toEqual([null])
    expect(w.get('.sales-kpis').text()).toBe(all)
    w.unmount()
  })
  it('独立排序和离职零金额过滤，保留在职零金额', () => {
    const data = salesDashboardFixture()
    expect(salesDashboardRows(data, false, 8).map((p) => p.code)).toEqual([
      'S1',
      'S2',
      'S3',
      'S4',
      'S6',
    ])
    expect(salesDashboardRows(data, true, 8).map((p) => p.code)).toEqual(['S2', 'S1', 'S3', 'S6'])
    const first = salesDashboardRows(data, false, 8)[0]!
    expect(first.collectionRate).toBe(75)
    expect(first.previous).toBe(30000)
    expect(first.delta).toBe(6000)
  })
  it('人事月目标直接显示，五项年目标按接口完整月份累计', () => {
    const data = salesDashboardFixture().sales!
    data.goals.push({ code: 'S1', month: 8, metric: 'SALES_AMOUNT', target: 50000 })
    expect(personalGoal(data, 'S1', 'SALES_AMOUNT', 8).value).toBe(50000)
    expect(personalGoal(data, 'S1', 'SALES_AMOUNT', null).value).toBeNull()
    for (let month = 1; month <= 12; month++)
      for (const [metric, target] of Object.entries({
        SALES_AMOUNT: 40000,
        RECEIPT_AMOUNT: 20000,
        CONTACTED_STORE_COUNT: 200,
        ORDERED_STORE_COUNT: 100,
        YANGZHANGGUI_SALES_AMOUNT: 0,
      })) {
        if (!data.goals.some((g) => g.code === 'S1' && g.month === month && g.metric === metric))
          data.goals.push({ code: 'S1', month, metric, target })
      }
    expect(personalGoal(data, 'S1', 'SALES_AMOUNT', null).value).toBe(490000)
    expect(personalGoal(data, 'S1', 'RECEIPT_AMOUNT', null).value).toBe(240000)
    expect(personalGoal(data, 'S1', 'CONTACTED_STORE_COUNT', 8).value).toBe(20)
    expect(personalGoal(data, 'S1', 'CONTACTED_STORE_COUNT', null).value).toBe(2220)
    expect(personalGoal(data, 'S1', 'ORDERED_STORE_COUNT', null).value).toBe(1110)
    expect(personalGoal(data, 'S1', 'YANGZHANGGUI_SALES_AMOUNT', null).value).toBe(0)
  })
  it('来源失败不把数据当零；年度客户独立去重', () => {
    const data = salesDashboardFixture()
    data.current.freshness.find((f) => f.sourceCode === 'ORDER_PAYMENT_RECORD')!.status = 'FAILED'
    expect(salesDashboardRows(data, true, 8).every((p) => p.amount == null)).toBe(true)
    expect(salesCustomerStats(data, true).returning).toBe(12)
  })
  it('完整元金额、上期对比、点击人员下钻', async () => {
    const w = render()
    expect(w.text()).toContain('36,000.00')
    expect(w.text()).toContain('上月同期(元)')
    expect(w.get('.sales-rank-table').text()).not.toContain('万元')
    await w
      .findAll('button')
      .find((b) => b.text() === '张明')!
      .trigger('click')
    expect(w.emitted('select')?.[0]).toEqual(['S1'])
    w.unmount()
  })
  it('个人页按指定顺序显示四项指标，商品筛选保持个人考核范围', async () => {
    const w = render({ selectedCode: 'S1' })
    expect(w.get('.sales-goals h2').text()).toBe('本月指标达成')
    expect(w.findAll('.sales-goal-grid h3').map((heading) => heading.text())).toEqual([
      '销售额', '绩效回款', '杨掌柜销售额', '合作门店数',
    ])
    const before = w.find('.sales-goal-grid').text()
    await w.get('[aria-label="商品品类"]').setValue('cloth')
    expect(w.find('.sales-products').text()).not.toContain('专业球杆')
    expect(w.find('.sales-goal-grid').text()).toBe(before)
    w.unmount()
  })
  it('商品数量保留小数，区分真实零数量和接口缺失', () => {
    const detail = salesDashboardFixture()
    detail.sales!.products[1]!.quantity = 0
    detail.sales!.products[2]!.quantity = null
    const w = render({ selectedCode: 'S1', detail })
    const rows = w.findAll('.sales-products tbody tr')
    expect(rows.map((r) => r.findAll('td')[1]!.text())).toEqual(['12.5', '0', '—'])
    expect(w.get('.sales-products tfoot td').text()).toBe('—')
    w.unmount()
  })
  it('商品合计覆盖筛选全部结果，翻页不变，品类商品型号筛选同步更新', async () => {
    const detail = salesDashboardFixture()
    const first = detail.sales!.products[0]!
    detail.sales!.products = Array.from({ length: 6 }, (_, i) => ({
      ...first,
      sku: `A${i}`,
      quantity: i + 1,
      sales: 100 + i,
      receipts: 20 + i,
      received: 50 + i,
    }))
    detail.sales!.products.push({
      ...first,
      categoryId: 'other',
      productId: 'P2',
      sku: 'B1',
      quantity: 99,
      sales: 999,
      receipts: 999,
      received: 999,
    })
    const w = render({ selectedCode: 'S1', detail })
    await w.get('[aria-label="商品品类"]').setValue('cloth')
    const cells = () =>
      w
        .get('.sales-products tfoot tr')
        .findAll('th, td')
        .map((c) => c.text())
    expect(cells()).toEqual(['筛选合计共 6 项', '21', '615.00', '135.00', '315.00', '51.2%'])
    await w.get('[aria-label="商品下一页"]').trigger('click')
    expect(w.findAll('.sales-products tbody tr')).toHaveLength(1)
    expect(cells()[2]).toBe('615.00')
    await w.get('[aria-label="商品"]').setValue('P1')
    await w.get('[aria-label="型号"]').setValue('A2')
    expect(cells()).toEqual(['筛选合计共 1 项', '3', '102.00', '22.00', '52.00', '51.0%'])
    w.unmount()
  })
  it('合计保留分摊精度，空结果为零，缺失数量不伪装成零', () => {
    const p = salesDashboardFixture().sales!.products[0]!
    expect(
      salesProductTotals([
        { ...p, sales: 0.104 },
        { ...p, sales: 0.104 },
      ]).sales,
    ).toBe(0.208)
    expect(salesProductTotals([])).toMatchObject({
      quantity: 0,
      sales: 0,
      receipts: 0,
      received: 0,
    })
    expect(salesProductTotals([{ ...p, quantity: null }]).quantity).toBeNull()
  })
  it('分摊到账先合计再展示，三行尾差不会改变实际到账总额', () => {
    const detail = salesDashboardFixture()
    const product = detail.sales!.products[0]!
    detail.sales!.products = [0.333333, 0.333333, 0.333334].map((receipts, i) => ({
      ...product,
      sku: `split-${i}`,
      receipts,
    }))
    const w = render({ selectedCode: 'S1', detail })
    expect(
      w.findAll('.sales-products tbody tr').map((row) => row.findAll('td')[3]!.text()),
    ).toEqual(['0.33', '0.33', '0.33'])
    expect(w.get('.sales-products tfoot tr').findAll('th, td')[3]!.text()).toBe('1.00')
    w.unmount()
  })
  it('商品显示对应主图，无图保持占位且不影响金额', () => {
    const detail = salesDashboardFixture()
    detail.sales!.products[0]!.imageUrl = 'https://img.test/P1.png'
    const w = render({ selectedCode: 'S1', detail })
    const image = w.getComponent({ name: 'ElImage' })
    expect(image.props('src')).toBe('https://img.test/P1.png')
    expect(w.findAll('.sales-products tbody .sales-product-image-empty')).toHaveLength(2)
    expect(w.get('.sales-products tfoot').text()).toContain('36,000.00')
    w.unmount()
  })
  it('个人月度趋势逐日显示交易和到账，保留同期与月度明细入口', async () => {
    const w = render({ selectedCode: 'S1' })
    const trend = w.get('.sales-trend')
    const option = () => trend.getComponent({ name: 'EchartsChart' }).props('option')
    expect(option().xAxis.data).toEqual(Array.from({ length: 31 }, (_, i) => `${i + 1}日`))
    expect(trend.get('h2').text()).toBe('每日交易额趋势')
    expect(option().series[0].type).toBe('bar')
    expect(option().series[0].data[6].value).toBe(0)
    expect(option().series[0].data[7].value).toBe(8000)
    expect(option().series[1]).toMatchObject({ name: '上月同期', type: 'line' })
    expect(option().series[1].data[0].value).toBe(5000)
    await trend.get('.sales-tabs button:last-child').trigger('click')
    expect(trend.get('h2').text()).toBe('每日到账趋势')
    expect(option().series[0].data[0].value).toBe(4000)
    await trend.get('.sales-link').trigger('click')
    expect(w.find('.sales-month-detail').exists()).toBe(true)
    w.unmount()
  })
  it('年初选全年仍按月展示，未发生月份留空', () => {
    const detail = salesDashboardFixture()
    Object.assign(detail.current, { from: '2026-01-01', to: '2026-01-16' })
    Object.assign(detail.previous!, { from: '2025-01-01', to: '2025-01-16' })
    detail.current.salesTrend = detail.current.salesTrend.map(p => ({
      ...p, period: p.period.replace('-08-', '-01-'),
    }))
    const w = render({
      selectedCode: 'S1', detail, annualMode: true, period: { from: '2026-01-01', to: '2026-01-16' },
    })
    const trend = w.get('.sales-trend')
    const chart = trend.getComponent({ name: 'EchartsChart' }).props('option')
    expect(trend.get('h2').text()).toBe('每月交易额趋势')
    expect(chart.xAxis.data).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 1}月`))
    expect(chart.series[0].data[0].value).toBe(24000)
    expect(chart.series[0].data[1]).toBeNull()
    expect(chart.series[1].name).toBe('上年同期')
    expect(trend.text()).toContain('同期截至 2025-01-16')
    w.unmount()
  })
  it('日视图隐藏趋势、目标和完成率，保留订单回款率', async () => {
    const w = render({ dayMode: true, period: { from: '2026-08-12', to: '2026-08-12' } })
    expect(w.find('.sales-ranking').text()).not.toContain('绩效达成率')
    expect(w.find('.sales-ranking').text()).toContain('前一天')
    expect(w.find('.sales-ranking').text()).toContain('本期回款率')
    await w.setProps({ selectedCode: 'S1' })
    expect(w.find('.sales-performance-grid').exists()).toBe(false)
    expect(w.find('.sales-collections').text()).toContain('本期回款率')
    w.unmount()
  })
  it('接口缺少指标时显示暂无人事指标，同时保留真实完成数', () => {
    const detail = salesDashboardFixture()
    detail.sales!.goals = []
    const w = render({ selectedCode: 'S1', detail })
    expect(w.find('.sales-goal-grid').text()).toContain('暂无人事指标')
    expect(w.find('.sales-goal-grid').text()).not.toContain('指标 100家')
    expect(w.find('.sales-goal-grid').text()).toContain('36,000.00')
    w.unmount()
  })
})
