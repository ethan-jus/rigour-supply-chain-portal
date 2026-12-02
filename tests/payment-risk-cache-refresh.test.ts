import { fixtureGrades } from './fixtures/payment-risk-grades'
import { expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { createPinia } from 'pinia'
import PaymentRiskView from '@/views/supply-chain/bi/PaymentRiskView.vue'
import { getPaymentRisk } from '@/api/core/payment-risk'

vi.mock('@/views/supply-chain/bi/risk-directory', () => ({
  loadRiskDirectory: () => Promise.resolve(fixtureGrades),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@/api/core/bi', () => ({
  getSupplyDashboardFilterOptions: vi.fn().mockResolvedValue({ salesOwners: [] }),
  getDepartmentDashboardFilters: vi.fn().mockResolvedValue({
    departments: [],
    customerRegions: [],
    defaultDepartmentCode: null,
  }),
}))
vi.mock('@/api/core/payment-risk', () => ({
  getPaymentRisk: vi.fn(),
  getCollectionResults: vi.fn().mockResolvedValue([]),
}))

it('默认打开商品账龄，可切换合同到期，手动刷新强制回源', async () => {
  vi.mocked(getPaymentRisk).mockResolvedValue({
    generatedAt: '2026-11-10T00:00:00Z',
    dataUpdatedAt: null,
    categories: [],
    orders: [],
  })
  const wrapper = mount(PaymentRiskView, {
    global: {
      plugins: [ElementPlus, createPinia()],
      stubs: { EchartsChart: true, ReceivablesView: true },
    },
  })
  try {
    await flushPromises()
    expect(wrapper.find('.payment-risk-board').exists()).toBe(true)
    expect(getPaymentRisk).toHaveBeenCalledTimes(1)
    expect(getPaymentRisk).toHaveBeenLastCalledWith(
      expect.any(Object),
      false,
      expect.any(AbortSignal),
    )

    await wrapper.get('input[value="collections"]').setValue(true)
    await flushPromises()
    expect(wrapper.text()).toContain('催收名单')
    await wrapper.get('input[value="contract"]').setValue(true)
    await flushPromises()
    expect(wrapper.findComponent({ name: 'ReceivablesView' }).exists()).toBe(true)
    expect(wrapper.find('.payment-risk-board').exists()).toBe(false)
    expect(getPaymentRisk).toHaveBeenCalledTimes(1)

    await wrapper.findAll('input[type="radio"]')[0]!.setValue(true)
    await flushPromises()
    expect(wrapper.find('.payment-risk-board').exists()).toBe(true)
    expect(getPaymentRisk).toHaveBeenCalledTimes(2)
    expect(getPaymentRisk).toHaveBeenLastCalledWith(
      expect.any(Object),
      false,
      expect.any(AbortSignal),
    )
    await wrapper.get('button[aria-label="刷新数据"]').trigger('click')
    await flushPromises()
    expect(getPaymentRisk).toHaveBeenLastCalledWith(
      expect.any(Object),
      true,
      expect.any(AbortSignal),
    )
  } finally {
    wrapper.unmount()
  }
})

it('在两个页签共享已查询的部门、业务员、多个风险等级和精确下单日期，单独保留认定与录入区间', async () => {
  const { default: Board } = await import('@/views/supply-chain/bi/components/PaymentRiskBoard.vue')
  const { default: Results } =
    await import('@/views/supply-chain/bi/components/CollectionResults.vue')
  const { getCollectionResults } = await import('@/api/core/payment-risk')
  const { emptyRiskFilters } = await import('@/views/supply-chain/bi/payment-risk-model')
  const wrapper = mount(PaymentRiskView, {
    global: {
      plugins: [ElementPlus, createPinia()],
      stubs: { EchartsChart: true, ReceivablesView: true },
    },
  })
  try {
    await flushPromises()
    wrapper
      .getComponent(Board)
      .vm.$emit('filters', {
        ...emptyRiskFilters(),
        owner: 'STAFF-A',
        region: 'BRANCH-A',
        risk: ['LOW', 'HIGH'],
      })
    wrapper.getComponent(Board).vm.$emit('load', ['2026-02', '2026-03'])
    await wrapper.get('input[value="collections"]').setValue(true)
    await flushPromises()
    expect(wrapper.getComponent(Results).props('initial')).toMatchObject({
      levels: ['LOW', 'HIGH'],
      orderFrom: '2026-02-01',
      orderTo: '2026-03-31',
    })
    expect(getCollectionResults).toHaveBeenLastCalledWith(
      expect.objectContaining({ regionCode: 'BRANCH-A', ownerStaffCode: 'STAFF-A' }),
      expect.any(AbortSignal),
    )
    wrapper
      .getComponent(Results)
      .vm.$emit('applied', {
        regionCode: '',
        customerRegionCode: '',
        ownerStaffCode: 'STAFF-B',
        levels: ['MEDIUM'],
        orderFrom: '2026-03-08',
        orderTo: '2026-03-15',
        recognizedOn: '2026-07-28',
        receiptFrom: '2026-08-02',
        through: '2026-08-07',
      })
    await wrapper.get('input[value="current"]').setValue(true)
    await flushPromises()
    expect(wrapper.getComponent(Board).props('initialFilters')).toMatchObject({
      owner: 'STAFF-B',
      risk: ['MEDIUM'],
    })
    expect(getPaymentRisk).toHaveBeenLastCalledWith(
      expect.objectContaining({ from: '2026-03-07T16:00:00.000Z', to: '2026-03-15T15:59:59.999Z' }),
      false,
      expect.any(AbortSignal),
    )
    await wrapper.get('input[value="collections"]').setValue(true)
    await flushPromises()
    expect(getCollectionResults).toHaveBeenLastCalledWith(
      expect.objectContaining({
        recognizedOn: '2026-07-28',
        receiptFrom: '2026-08-02',
        through: '2026-08-07',
      }),
      expect.any(AbortSignal),
    )
  } finally {
    wrapper.unmount()
  }
})
