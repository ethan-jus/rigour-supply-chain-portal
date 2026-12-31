import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import OrderRegisterDetailDrawer from '@/views/supply-chain/order/components/OrderRegisterDetailDrawer.vue'

const api = vi.hoisted(() => ({ order: vi.fn(), payments: vi.fn(), events: vi.fn() }))
vi.mock('@/api/core/order-sales', () => ({ getRegisterOrderDetail: api.order }))
vi.mock('@/api/core/order-history-sync', () => ({ orderLifecycleEvents: api.events }))
vi.mock('@/api/core/order-register', () => ({ getOrderRegisterPayments: api.payments }))
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: (code: string) => ['order:read', 'order:register-payments:read'].includes(code) }),
}))
vi.mock('@/utils/order-register-status', async original => ({
  ...await original<typeof import('@/utils/order-register-status')>(),
  loadOrderDictionaries: vi.fn(),
}))
const order = (id: string) => ({ id, orderNo: 'SO-' + id, storeId: '50', storeName: '当前门店', lines: [] })
function showOrder() {
  return mount(OrderRegisterDetailDrawer, {
    props: { modelValue: true, storeId: '50', orderId: '10' },
    global: {
      plugins: [ElementPlus],
      stubs: {
        teleport: true, RouterLink: true, PaymentDetailDrawer: true, SalesLogisticsPanel: true,
        OrderInvoicePanel: true, ReceivablePlanTab: true,
      },
    },
  })
}
beforeEach(() => {
  vi.clearAllMocks()
  api.order.mockImplementation(async (_, id) => order(id))
  api.payments.mockResolvedValue({ items: [] })
  api.events.mockResolvedValue([])
})

it('快速切换订单时，迟到的旧单不能替换现单或触发旧单的回款查询', async () => {
  let finish!: (value: unknown) => void
  api.order.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const page = showOrder()
  await page.setProps({ orderId: '20' })
  await flushPromises()
  finish(order('10'))
  await flushPromises()
  expect(page.get('.order-no-text').text()).toBe('SO-20')
  expect(api.events).toHaveBeenCalledExactlyOnceWith('20')
  expect(api.payments).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ orderNo: 'SO-20' }))
  page.unmount()
})

it.each([{ storeId: '51' }, { id: '30' }])('校验门店与订单编号，不展开错配记录 %o', async mismatch => {
  api.order.mockResolvedValueOnce({ ...order('10'), ...mismatch })
  const page = showOrder()
  await flushPromises()
  expect(page.find('.order-no-text').exists()).toBe(false)
  expect(page.find('.order-register-detail__alert').exists()).toBe(true)
  expect(api.events).not.toHaveBeenCalled()
  expect(api.payments).not.toHaveBeenCalled()
  page.unmount()
})
