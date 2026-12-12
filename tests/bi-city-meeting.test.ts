import { beforeEach, describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { cityMeetingFixture } from './fixtures/bi-city-meeting-data'
import {
  cityMeetingRows,
  citySalesRows,
  customerRetention,
  rankCities,
} from '@/views/supply-chain/bi/city-meeting-model'
import { meetingTarget } from '@/views/supply-chain/bi/meeting-model'
import BiCityMeetingBoard from '@/views/supply-chain/bi/components/BiCityMeetingBoard.vue'

beforeEach(() => {
  HTMLElement.prototype.scrollTo = vi.fn()
})

describe('城市看板口径与主流程', () => {
  it('进入省级看板后能从下级部门入口切换城市', async () => {
    const source = cityMeetingFixture()
    source.regions = [
      { optionType: 'REGION', optionValue: 'HB', optionLabel: '河北省', usageCount: 0 },
      {
        optionType: 'REGION',
        optionValue: 'TS',
        optionLabel: '唐山市',
        usageCount: 1,
        parentOptionValue: 'HB',
      },
    ]
    source.current.citySalesRanking = [
      { ...source.current.citySalesRanking[0], dimensionCode: 'TS', salesAmount: 530.4 },
    ]
    source.analysis!.cityReceipts = []
    const wrapper = mount(BiCityMeetingBoard, {
      props: {
        snapshot: source,
        allSnapshot: source,
        regionCode: 'HB',
        month: '2026-10',
        maxMonth: '2026-10',
        scopeLabel: '全省',
      },
      global: { stubs: { EchartsChart: true } },
    })
    expect(wrapper.find('.child-departments').text()).toContain('530.40')
    expect(wrapper.find('.child-departments').text()).toContain('唐山市')
    await wrapper.find('.child-departments button').trigger('click')
    expect(wrapper.emitted('city')?.[0]).toEqual(['TS'])
    wrapper.unmount()
  })
  it('交易额与到账金额独立排名，回款不能回退到订单累计已收', () => {
    const source = cityMeetingFixture()
    const rows = cityMeetingRows(source)
    expect(rankCities(rows, 'sales')[0].name).toBe('杭州')
    expect(rankCities(rows, 'receipts')[0].name).toBe('宁波')
    expect(rows[0].receipts).toBe(268000)
    expect(rows[0].receiptRate).toBeCloseTo(78.8235)
    source.analysis = null
    expect(cityMeetingRows(source)[0].receipts).toBeNull()
  })
  it('保留没有本月订单但本月到账的城市，独立目标缺失不伪造零', () => {
    const source = cityMeetingFixture()
    source.analysis!.cityReceipts!.push({
      regionCode: 'OLD',
      regionName: '历史订单城市',
      receiptAmount: 990000,
      paymentCount: 1,
      customerCount: 1,
    })
    source.current.cityTargetCompletions = source.current.cityTargetCompletions.filter(
      (t) => t.metricCode !== 'RECEIPT_AMOUNT',
    )
    const rows = cityMeetingRows(source)
    const old = rankCities(rows, 'receipts')[0]
    expect(old.code).toBe('OLD')
    expect(old.sales).toBe(0)
    expect(old.receiptTarget).toBeNull()
    expect(meetingTarget(source.current, 'RECEIPT_AMOUNT').target).toBeNull()
  })
  it('城市名单以部门目标目录为准，零成交城市保留，非城市部门不混入排名', () => {
    const source = cityMeetingFixture()
    source.analysis!.cityMonthlyGoals = ['CITY-0', 'ZERO'].map((regionCode) => ({
      regionCode,
      regionName: regionCode === 'ZERO' ? '零成交城市' : '杭州',
      month: 9,
      salesTarget: 100000,
      receiptTarget: 100000,
      contactedStoreTarget: 200,
      yangzhangguiSalesTarget: 0,
      orderedStoreTarget: 100,
      configuredCount: 0,
    }))
    source.analysis!.cityReceipts!.push({
      regionCode: 'OUTSIDE_CITY',
      regionName: '非城市销售部门',
      receiptAmount: 990000,
      paymentCount: 1,
      customerCount: 1,
    })
    const rows = cityMeetingRows(source)
    expect(rows.map((r) => r.code)).toEqual(['CITY-0', 'ZERO'])
    expect(rows.find((r) => r.code === 'ZERO')).toMatchObject({
      sales: 0,
      receipts: 0,
      salesTarget: 100000,
    })
  })
  it('复购只使用确认的跨月口径，去重总数不加总城市', () => {
    const source = cityMeetingFixture('CITY-0')
    expect(customerRetention(source)).toEqual({ customers: 112, returning: 56, rate: 50 })
    source.analysis = null
    expect(customerRetention(source).returning).toBeNull()
    source.analysis = {
      ...cityMeetingFixture().analysis!,
      customerRetention: { orderingCustomerCount: 0, returningCustomerCount: 0 },
    }
    expect(customerRetention(source).rate).toBeNull()
  })
  it('回款来源未就绪时不显示已缓存的目标实际值', () => {
    const source = cityMeetingFixture()
    source.current.freshness.push({ sourceCode: 'ORDER_PAYMENT_RECORD', status: 'FAILED' } as never)
    expect(meetingTarget(source.current, 'RECEIPT_AMOUNT').actual).toBeNull()
    expect(cityMeetingRows(source)[0].receiptRate).toBeNull()
  })
  it('单城连续滚动，销售比较替代全国城市比较，年月与城市可切换', async () => {
    const city = cityMeetingFixture('CITY-0')
    city.current.salesRanking = [
      { ...city.current.citySalesRanking[0], dimensionCode: 'A', dimensionName: '销售A' },
    ]
    const wrapper = mount(BiCityMeetingBoard, {
      props: {
        snapshot: city,
        allSnapshot: cityMeetingFixture(),
        regionCode: 'CITY-0',
        month: '2026-09',
        maxMonth: '2026-09',
        scopeLabel: '当前授权范围',
        embedded: true,
      },
      global: { stubs: { EchartsChart: true, ElDialog: true, ElTreeSelect: true } },
    })
    expect(wrapper.findAll('.city-screen')).toHaveLength(0)
    expect(wrapper.text()).toContain('销售业绩对比')
    expect(wrapper.text()).not.toContain('全国城市')
    expect(wrapper.text()).not.toContain('下滑查看')
    expect(wrapper.get('[aria-label="选择部门"]').findAll('option')).toHaveLength(6)
    await wrapper.get('[aria-label="选择部门"]').setValue('CITY-2')
    expect(wrapper.emitted('city')!.at(-1)).toEqual(['CITY-2'])
    const periodSelect = wrapper.getComponent({ name: 'ElTreeSelect' })
    periodSelect.vm.$emit('update:modelValue', '2026')
    expect(wrapper.emitted('period')!.at(-1)).toEqual([2026, null])
    periodSelect.vm.$emit('update:modelValue', '2025-09')
    expect(wrapper.emitted('period')!.at(-1)).toEqual([2025, 9])
    periodSelect.vm.$emit('update:modelValue', 'ALL')
    expect(wrapper.emitted('period')!.at(-1)).toEqual([null, null])
    await wrapper
      .findAll('button')
      .find((b) => b.text() === '本期到账排名')!
      .trigger('click')
    expect(wrapper.get('.city-sales-comparison thead').text()).toContain('本期到账')
    expect(wrapper.get('.city-sales-comparison thead').text()).not.toContain('本期回款率')
    expect(wrapper.get('.city-sales-comparison').text()).not.toContain('20,000.00')
    await wrapper.setProps({ loading: true, snapshot: null })
    expect(wrapper.find('.city-sales-comparison').exists()).toBe(false)
    await wrapper.setProps({ loading: false, snapshot: city })
    expect(wrapper.get('.city-sales-comparison thead').text()).toContain('本期到账')
    wrapper.unmount()
  })
  it('销售回款按订单累计，到账独立排名并保留仅历史订单到账的销售', () => {
    const source = cityMeetingFixture('CITY-0')
    source.current.salesRanking = [
      {
        ...source.current.citySalesRanking[0],
        dimensionCode: 'A',
        dimensionName: '销售A',
        salesAmount: 100,
        paidAmount: 20,
      },
    ]
    source.current.salesTargetCompletions = []
    source.analysis!.salesReceipts = [
      {
        ownerStaffCode: 'A',
        ownerStaffName: '销售A',
        paidAmount: 50,
        paymentCount: 1,
        customerCount: 1,
      },
      {
        ownerStaffCode: 'B',
        ownerStaffName: '销售B',
        paidAmount: 80,
        paymentCount: 1,
        customerCount: 1,
      },
    ]
    const trade = citySalesRows(source, false, false)
    expect(trade[0]).toMatchObject({ code: 'A', amount: 100, paid: 20, target: null })
    expect(trade.find((r) => r.code === 'B')).toMatchObject({ amount: 0, paid: 0 })
    expect(citySalesRows(source, true, false)[0]).toMatchObject({
      code: 'B',
      amount: 80,
      target: null,
    })
    source.analysis = null
    expect(citySalesRows(source, true, false)[0].amount).toBeNull()
  })
  it('城市看板按同一组指标展示，两种销售排名均用个人绩效回款考核', async () => {
    const source = cityMeetingFixture('CITY-0')
    source.current.salesRanking = [
      { ...source.current.citySalesRanking[0], dimensionCode: 'A', dimensionName: '销售A' },
    ]
    source.current.salesTargetCompletions = [
      {
        dimensionType: 'SALES_OWNER',
        dimensionCode: 'A',
        dimensionName: '销售A',
        metricCode: 'RECEIPT_AMOUNT',
        metricName: '结清业绩',
        targetValue: 60000,
        actualValue: 24000,
        achievementRate: 0,
        configuredMonthCount: 1,
        periodMonthCount: 1,
      },
    ]
    expect(citySalesRows(source, false, false)[0]).toMatchObject({
      target: 60000, settledPerformance: 24000,
    })
    expect(citySalesRows(source, true, false)[0]).toMatchObject({ target: 60000, settledPerformance: 24000 })
    const wrapper = mount(BiCityMeetingBoard, {
      props: { snapshot: source, allSnapshot: source, regionCode: 'CITY-0', month: '2026-09', maxMonth: '2026-09', scopeLabel: '当前部门' },
      global: { stubs: { EchartsChart: true, ElDialog: true } },
    })
    expect(wrapper.findAll('.goal-grid h3').map((heading) => heading.text())).toEqual([
      '销售额', '绩效回款', '杨掌柜销售额', '合作门店数',
    ])
    const comparison = wrapper.get('.city-sales-comparison')
    for (const tab of comparison.findAll('.segmented button')) {
      await tab.trigger('click')
      expect(comparison.findAll('thead th')[2]!.text()).toBe('绩效回款（元）')
      const row = comparison.findAll('tbody tr').find((item) => item.text().includes('销售A'))!
      expect(row.get('.city-completion b').text()).toBe('40.0%')
    }
    wrapper.unmount()
    expect(citySalesRows(source, false, true)[0]).toMatchObject({
      target: null,
    })
    expect(citySalesRows(source, true, true)[0]).toMatchObject({
      target: null,
    })
    source.current.salesTargetCompletions = []
    expect(citySalesRows(source, false, true)[0].target).toBeNull()
  })
})

describe('销售榜离职人员过滤', () => {
  it('两榜分别判断零值，保留在职零业绩、历史到账、负值及未知状态人员', () => {
    const source = cityMeetingFixture('CITY-0')
    const staff = [
      ['TRADE', 'LEFT', 100, 0],
      ['CASH', 'LEFT', 0, 30],
      ['ZERO', 'LEFT', 0, 0],
      ['ACTIVE', 'ACTIVE', 0, 0],
      ['UNKNOWN', null, 0, 0],
      ['NEGATIVE', 'LEFT', -10, -5],
    ] as const
    source.analysis!.salesPeople = staff.map(([code, status]) => ({
      ownerStaffCode: code === 'UNKNOWN' ? 'NO_STATUS' : code,
      ownerStaffName: code,
      employmentStatus: status,
    }))
    source.current.salesRanking = staff
      .filter(([, , amount]) => amount !== 0)
      .map(([code, , amount]) => ({
        ...source.current.citySalesRanking[0],
        dimensionCode: code,
        dimensionName: code,
        salesAmount: amount,
      }))
    source.current.salesTargetCompletions = []
    source.analysis!.salesReceipts = staff
      .filter(([, , , amount]) => amount !== 0)
      .map(([code, , , amount]) => ({
        ownerStaffCode: code,
        ownerStaffName: code,
        paidAmount: amount,
        paymentCount: 1,
        customerCount: 1,
      }))
    expect(citySalesRows(source, false, false).map((r) => r.code)).toEqual([
      'TRADE',
      'ACTIVE',
      'NO_STATUS',
      'NEGATIVE',
    ])
    expect(citySalesRows(source, true, false).map((r) => r.code)).toEqual([
      'CASH',
      'ACTIVE',
      'NO_STATUS',
      'NEGATIVE',
    ])
    // 缺失到账来源不能误判为零并删掉离职人员。
    source.analysis!.salesReceipts = undefined as never
    expect(citySalesRows(source, true, false).find((r) => r.code === 'ZERO')?.amount).toBeNull()
  })
})

describe('城市销售上期对比与金额展示', () => {
  it('交易额与到账分别使用完整上期快照，来源失败保留未知值', () => {
    const source = cityMeetingFixture('CITY-0')
    const row = {
      ...source.current.citySalesRanking[0],
      dimensionCode: 'S',
      dimensionName: '销售',
      salesAmount: 12345.67,
    }
    source.current.salesRanking = [row]
    source.previous = { ...source.current, salesRanking: [{ ...row, salesAmount: 2345.67 }] }
    source.analysis!.salesReceipts = [
      {
        ownerStaffCode: 'S',
        ownerStaffName: '销售',
        paidAmount: 4567.89,
        paymentCount: 1,
        customerCount: 1,
      },
    ]
    source.previousAnalysis = {
      ...source.analysis!,
      salesReceipts: [{ ...source.analysis!.salesReceipts[0], paidAmount: 1000 }],
    }
    expect(citySalesRows(source, false, false)[0]).toMatchObject({
      amount: 12345.67,
      previous: 2345.67,
    })
    expect(citySalesRows(source, true, false)[0]).toMatchObject({ amount: 4567.89, previous: 1000 })
    source.previousAnalysis = null
    expect(citySalesRows(source, true, false)[0].previous).toBeNull()
  })
})
