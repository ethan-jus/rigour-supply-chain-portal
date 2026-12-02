import { fixtureGrades } from './fixtures/payment-risk-grades'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElDatePicker, ElSelect } from 'element-plus'
import { createPinia } from 'pinia'
import { afterEach, expect, it, vi } from 'vitest'
import { getCollectionResults, type CollectionOrder } from '@/api/core/payment-risk'
import { defaultCollectionFilter } from '@/views/supply-chain/bi/collection-report'
import CollectionResults from '@/views/supply-chain/bi/components/CollectionResults.vue'
import CollectionFilters from '@/views/supply-chain/bi/components/CollectionFilters.vue'

vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: vi.fn() }),
}))
vi.mock('@/api/core/bi', () => ({
  getSupplyDashboardFilterOptions: () =>
    Promise.resolve({
      salesOwners: [
        { optionValue: 'A', optionLabel: '甲员工' },
        { optionValue: 'B', optionLabel: '乙员工' },
      ],
    }),
}))
vi.mock('@/api/core/payment-risk', () => ({ getCollectionResults: vi.fn() }))
afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

it.each([
  ['2027-02-03T00:00:00Z', '2027-01-31', '2027-01-01'],
  ['2027-01-01T00:00:00Z', '2026-12-31', '2026-01-01'],
  ['2028-03-01T00:00:00Z', '2028-02-29', '2028-01-01'],
])('按上海业务日动态选择已结束的上月末 %s', (now, day, start) => {
  expect(defaultCollectionFilter(new Date(now))).toMatchObject({
    recognizedOn: day,
    orderTo: day,
    orderFrom: start,
  })
})

it('可任选历史认定日，组合业务员和风险等级；读取同一名单的汇总、回款与冲销，收起或关明细保留条件', async () => {
  vi.setSystemTime(new Date('2027-03-04T05:00:00Z'))
  const receipt = '2027-02-16T16:07:00Z'
  const high: CollectionOrder = {
    orderId: '1',
    orderNo: 'H-01',
    orderDay: '2026-12-10',
    customerName: '甲客户',
    regionName: '一部',
    ownerName: '甲员工',
    riskLevel: 'HIGH',
    openingAmount: 200,
    netAmount: 35.5,
    activityCount: 1,
    lastReceiptEnteredAt: receipt,
  }
  const zero: CollectionOrder = {
    ...high,
    orderId: '2',
    orderNo: 'H-02',
    openingAmount: 50,
    netAmount: 0,
    activityCount: 2,
  }
  const none: CollectionOrder = {
    ...high,
    orderId: '3',
    orderNo: 'H-03',
    openingAmount: 80,
    netAmount: 0,
    activityCount: 0,
    lastReceiptEnteredAt: null,
  }
  const severe: CollectionOrder = {
    ...high,
    orderId: '4',
    orderNo: 'S-01',
    riskLevel: 'SEVERE',
    openingAmount: 70,
    netAmount: -10,
    activityCount: 1,
    lastReceiptEnteredAt: null,
  }
  vi.mocked(getCollectionResults).mockImplementation(async (q) =>
    q.ownerStaffCode === 'A'
      ? [high, zero, none, severe]
      : [high, zero, none, severe, { ...high, orderId: '5', orderNo: 'B-01', ownerName: '乙员工' }],
  )
  const wrapper = mount(CollectionResults, {
    props: {
      grades: fixtureGrades,
      owners: [
        { optionType: 'OWNER', optionValue: 'A', optionLabel: '甲员工', usageCount: 1 },
        { optionType: 'OWNER', optionValue: 'B', optionLabel: '乙员工', usageCount: 1 },
      ],
    },
    global: { plugins: [ElementPlus, createPinia()], stubs: { EchartsChart: true } },
  })
  try {
    await flushPromises()
    const filters = wrapper.getComponent(CollectionFilters)
    const dates = filters.findAllComponents(ElDatePicker)
    dates[0]!.vm.$emit('update:modelValue', ['2026-12-01', '2027-02-12'])
    dates[1]!.vm.$emit('update:modelValue', '2027-02-14')
    dates[2]!.vm.$emit('update:modelValue', ['2027-02-15', '2027-02-27'])
    const selects = filters.findAllComponents(ElSelect)
    expect(selects[1]!.text()).toContain('全部风险等级')
    selects[0]!.vm.$emit('update:modelValue', 'A')
    selects[1]!.vm.$emit('update:modelValue', ['HIGH'])
    await flushPromises()
    expect(getCollectionResults).toHaveBeenCalledTimes(1)
    await filters.get('form').trigger('submit')
    await flushPromises()
    expect(getCollectionResults).toHaveBeenLastCalledWith(
      expect.objectContaining({
        recognizedOn: '2027-02-14',
        through: '2027-02-27',
        orderFrom: '2026-12-01',
        orderTo: '2027-02-12',
        ownerStaffCode: 'A',
      }),
      expect.any(AbortSignal),
    )
    expect(wrapper.get('.conditions').text()).toContain('甲员工')
    expect(wrapper.get('.conditions').text()).toContain('高风险')
    expect(wrapper.get('.metrics').text()).toContain('330.00')
    expect(wrapper.get('.metrics').text()).toContain('35.50')
    expect(wrapper.get('.metrics').text()).toContain('10.76%')
    expect(wrapper.get('.date-note').text()).toContain('2027-02-15 至 2027-02-27')
    const sources = wrapper.get('.source-table')
    expect(sources.text()).toContain('2027-02-17')
    expect(sources.text()).toContain('H-02')
    expect(sources.text()).not.toMatch(/H-03|S-01|B-01/)
    await sources.get('button').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('2027-02-17 00:07:00')
    const close = [...document.body.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === '关闭',
    )
    close!.click()
    await flushPromises()
    expect(getCollectionResults).toHaveBeenCalledTimes(2)
    selects[1]!.vm.$emit('update:modelValue', ['SEVERE'])
    await filters.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('.source-table').text()).toContain('仅冲销')
    expect(wrapper.get('.metrics').text()).toContain('-10.00')
    dates[2]!.vm.$emit('update:modelValue', ['2027-02-13', '2027-02-27'])
    await filters.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('回款录入区间须在认定次日至今天之间')
    expect(getCollectionResults).toHaveBeenCalledTimes(3)
  } finally {
    wrapper.unmount()
  }
})
