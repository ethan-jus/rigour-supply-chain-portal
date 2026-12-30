import { mount, RouterLinkStub } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import OrderStoreName from '@/views/supply-chain/order/components/OrderStoreName.vue'

const auth = vi.hoisted(() => ({ permitted: true }))
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: (p: string) => auth.permitted && p === 'crm:store:library-read' }),
}))

it('已归店以新门店为主，保留完整编号，无门店权限不跳转，未归店仍显示原订货客户', async () => {
  const props = { original: '旧档001', store: { storeId: '9007199254740995', storeName: '新店002' } }
  const global = { stubs: { RouterLink: RouterLinkStub } }
  const wrapper = mount(OrderStoreName, { props, global })
  expect(wrapper.text()).toContain('新店002')
  expect(wrapper.text()).toContain('9007199254740995')
  expect(wrapper.getComponent(RouterLinkStub).props('to')).toEqual({
    path: '/supply-chain/crm/stores/library', query: { storeId: '9007199254740995' },
  })
  auth.permitted = false
  const restricted = mount(OrderStoreName, { props, global })
  expect(restricted.findComponent(RouterLinkStub).exists()).toBe(false)
  await wrapper.setProps({ store: undefined })
  expect(wrapper.text()).toBe('旧档001')
  wrapper.unmount()
  restricted.unmount()
})
