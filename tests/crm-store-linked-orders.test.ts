import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import StoreLinkedOrders from '@/views/supply-chain/crm/StoreLinkedOrders.vue'
const list = vi.hoisted(() => vi.fn())
vi.mock('@/api/core/order-register', () => ({ getOrderRegisterOrders: list }))
const id = '2477251496037863552'
const view = () => mount(StoreLinkedOrders, { props: { storeId: id }, global: { stubs: { RouterLink: RouterLinkStub } } })
function example(storeId = id) {
  return {
    total: 2,
    items: [
      { id: '1', orderStatusCode: 'CANCELLED', orderDate: '2026-12-13T02:00:00Z' },
      { id: '2', orderStatusCode: 'COMPLETED', orderDate: '2026-12-02T02:00:00Z' },
    ],
    stores: { '1': { storeId }, '2': { storeId } },
  }
}
it('同店有效订单按台账过滤，取消不作为最近成交，保留完整编号和全单入口', async () => {
  list.mockResolvedValueOnce(example())
  const wrapper = view()
  await flushPromises()
  expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ begin: 0, customerName: id, sortBy: 'orderDate', sortDirection: 'desc' })
  expect(wrapper.text()).toContain('2026')
  expect(wrapper.text()).not.toContain('12-13')
  expect(wrapper.text()).toContain('查看本店订单（2）')
  expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({
    path: '/supply-chain/order/sales-orders', query: { storeId: id },
  })
  wrapper.unmount()
})
it('切店忽略迟到结果，遇到其他门店或权限失败不展示日期和汇总数', async () => {
  let resolve!: (v: ReturnType<typeof example>) => void
  list.mockImplementationOnce(() => new Promise(r => { resolve = r })).mockResolvedValueOnce(example())
  const wrapper = view()
  await wrapper.setProps({ storeId: '88' })
  resolve(example())
  await flushPromises()
  expect(wrapper.text()).toContain('请在订单列表核对')
  expect(wrapper.text()).not.toContain('2026')
  list.mockRejectedValueOnce(new Error('403'))
  await wrapper.setProps({ storeId: '89' })
  await flushPromises()
  expect(wrapper.text()).toContain('订单暂未读取')
  expect(wrapper.text()).not.toContain('（2）')
  wrapper.unmount()
})
