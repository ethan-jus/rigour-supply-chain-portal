import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import StoreLinkedOrders from '@/views/supply-chain/crm/StoreLinkedOrders.vue'
const list = vi.hoisted(() => vi.fn())
vi.mock('@/api/core/order-register', () => ({ getOrderRegisterOrders: list }))
vi.mock('@/utils/business-dictionary', () => ({
  loadBusinessDictionaries: vi.fn(),
  businessDictionaryLabel: (_module: string, _name: string, code: string) => code === 'CANCELLED' ? '已取消' : '已完成',
}))
const id = '2477251496037863552'
const view = () => mount(StoreLinkedOrders, { props: { storeId: id }, global: { stubs: { RouterLink: RouterLinkStub, ElPagination: true } } })
function example(storeId = id) {
  return {
    total: 2,
    items: [
      { id: '1', orderNo: 'SO001', payableAmount: 235, paidAmount: 50, unpaidAmount: 185, orderStatusCode: 'CANCELLED', orderDate: '2026-12-13T02:00:00Z' },
      { id: '2', orderNo: 'SO002', orderStatusCode: 'COMPLETED', orderDate: '2026-12-02T02:00:00Z' },
    ],
    stores: { '1': { storeId }, '2': { storeId } },
  }
}
it('按完整门店编号查本店全部状态订单并可跳转到订单台账', async () => {
  list.mockResolvedValueOnce(example())
  const wrapper = view()
  await flushPromises()
  expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ begin: 0, storeId: id, sortBy: 'orderDate', sortDirection: 'desc' })
  expect(wrapper.text()).toContain('2026')
  expect(wrapper.text()).toContain('12-13')
  expect(wrapper.text()).toMatch(/SO001.*已取消.*235.00.*50.00.*185.00.*SO002.*已完成/)
  expect(wrapper.text()).toContain('共 2 笔订单')
  expect(wrapper.findAllComponents(RouterLinkStub)[1].props('to')).toEqual({
    path: '/supply-chain/order/sales-orders', query: { storeId: id, orderNo: 'SO001' },
  })
  expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({
    path: '/supply-chain/order/sales-orders', query: { storeId: id },
  })
  wrapper.unmount()
})
it('不止展示最近二十笔，翻页按原门店加载下一组，失败时可重试', async () => {
  list.mockResolvedValueOnce({ ...example(), total: 21 }).mockRejectedValueOnce(new Error('网络超时'))
    .mockResolvedValueOnce({ ...example(), items: [example().items[1]], total: 21 })
  const wrapper = view()
  await flushPromises()
  wrapper.getComponent({ name: 'ElPagination' }).vm.$emit('current-change', 2)
  await flushPromises()
  expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ storeId: id, begin: 20, step: 20 })
  expect(wrapper.text()).not.toContain('SO001')
  await wrapper.get('.retry').trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('SO002')
  expect(list.mock.calls.at(-1)?.[0]).toMatchObject({ storeId: id, begin: 20 })
  wrapper.unmount()
  expect(list.mock.calls.at(-1)?.[1].signal.aborted).toBe(true)
})
it('切店忽略迟到结果，遇到其他门店或权限失败不展示日期和汇总数', async () => {
  let resolve!: (v: ReturnType<typeof example>) => void
  list.mockImplementationOnce(() => new Promise(r => { resolve = r })).mockResolvedValueOnce(example())
  const wrapper = view()
  await wrapper.setProps({ storeId: '88' })
  resolve(example())
  await flushPromises()
  expect(wrapper.text()).toContain('门店关联已变化')
  expect(wrapper.text()).not.toContain('2026')
  list.mockRejectedValueOnce(new Error('403'))
  await wrapper.setProps({ storeId: '89' })
  await flushPromises()
  expect(wrapper.text()).toContain('订单暂未读取')
  expect(wrapper.text()).not.toContain('共 2 笔订单')
  wrapper.unmount()
})
