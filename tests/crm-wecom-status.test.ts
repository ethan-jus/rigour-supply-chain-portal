import { afterEach, expect, it, vi } from 'vitest'
import { defineComponent, reactive, ref } from 'vue'
import { createPinia } from 'pinia'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { apiClient } from '@/api/core/client'
import WecomIdentity from '@/views/supply-chain/crm/WecomIdentity.vue'
import { safeAvatar, useWecomStatus } from '@/views/supply-chain/crm/wecom-status'

vi.mock('@/api/core/client', () => ({ apiClient: { post: vi.fn(), get: vi.fn() } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
const auth = reactive({ user: { id: '1', tenantId: '7', permissions: ['crm:store:wecom-status'] } })
const avatarUrl = 'https://wx.qlogo.cn/x'
const profile = { nickname: '测试', displayId: 'wm••••345', avatarUrl, canCopy: false }
const person = { profile, id: '9', status: 'SELF', followRows: [], source: 'SNAPSHOT', observedAt: 1 }
const row = { key: '9', status: 'SELF', freshness: 'COMPLETE', identities: [person] }
const result = { serverTime: 5, expiresAt: 1005, items: [row] }
const post = vi.mocked(apiClient.post)
const get = vi.mocked(apiClient.get)
let page: VueWrapper
const harness = defineComponent({
  components: { WecomIdentity },
  setup() {
    const store = ref('8')
    const { states } = useWecomStatus(() => ({ view: 'MINE', storeId: store.value, keys: ['9'] }))
    return { states, store }
  },
  template: '<WecomIdentity :row="states.get(\'9\')" :store-id="store" view="MINE" />',
})
function show() {
  page = mount(harness, { global: { plugins: [createPinia()], stubs: {
    ElDrawer: { template: '<div><slot /></div>' }, ElButton: { template: '<button><slot /></button>' },
  } } })
}
afterEach(() => {
  page?.unmount()
  vi.useRealTimers()
  vi.resetAllMocks()
  auth.user.id = '1'
  auth.user.permissions = ['crm:store:wecom-status']
})
it('rejects unrelated image origins and drops the request on account change', async () => {
  expect(safeAvatar('https://wx.qlogo.cn.bad.test/a')).toBe('')
  expect(safeAvatar('https://evil@wx.qlogo.cn/a')).toBe('')
  let resolve!: (v: unknown) => void
  post.mockImplementationOnce(() => new Promise(r => { resolve = r }))
  show()
  const signal = post.mock.calls[0][2]?.signal
  auth.user.id = '2'
  expect(signal?.aborted).toBe(true)
  resolve(result)
  await flushPromises()
  expect(page.find('img').exists()).toBe(false)
  expect(page.text()).toBe('')
})
it('does not request or render identity without status permission', async () => {
  auth.user.permissions = []
  show()
  await flushPromises()
  expect(post).not.toHaveBeenCalled()
  expect(page.find('img').exists()).toBe(false)
})
it('renders masked lists with fallback and never copies a view-only identity', async () => {
  post.mockResolvedValue(result)
  get.mockResolvedValue(result)
  show()
  await flushPromises()
  expect(page.get('img').attributes('referrerpolicy')).toBe('no-referrer')
  await page.get('img').trigger('error')
  expect(page.get('.initial').text()).toBe('测')
  await page.get('button').trigger('click')
  await flushPromises()
  expect(page.get('code').text()).toBe(profile.displayId)
  expect(page.text()).not.toContain('复制 ID')
  expect(page.text()).not.toContain('添加渠道')
  window.dispatchEvent(new Event('offline'))
  await flushPromises()
  expect(page.text()).toBe('')
})
it('shows scoped channel and tags without rendering unknown raw channel codes', async () => {
  post.mockResolvedValue(result)
  get.mockResolvedValue({ ...result, items: [{ ...row, identities: [{ ...person, followRows: [
    { mine: true, addedAt: 1, addWay: 201, tags: ['客户类型 · 门店', '标签 ••••abcd'] },
    { mine: true, addedAt: 2, addWay: 987654 },
    { mine: true, addedAt: 3, addWay: null },
  ] }] }] })
  show()
  await flushPromises()
  await page.get('button').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('内部成员共享')
  expect(page.text()).toContain('客户类型 · 门店、标签 ••••abcd')
  expect(page.text()).toContain('其他渠道')
  expect(page.text()).not.toContain('987654')
  expect(page.text().match(/添加渠道/g)).toHaveLength(2)
})
it('copies only on click and purges the drawer and image on expiry', async () => {
  vi.useFakeTimers()
  const writeText = vi.fn()
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  post.mockResolvedValueOnce(result).mockRejectedValueOnce(new Error())
  get.mockResolvedValue({ ...result, items: [{ ...row, identities: [
    { ...person, profile: { ...profile, canCopy: true, externalUserId: 'wm012345' } },
  ] }] })
  show()
  await flushPromises()
  expect(page.text()).not.toContain('wm012345')
  await page.get('button').trigger('click')
  await flushPromises()
  expect(writeText).not.toHaveBeenCalled()
  await page.get('.identity-body button').trigger('click')
  expect(writeText).toHaveBeenCalledWith('wm012345')
  await vi.advanceTimersByTimeAsync(1001)
  expect(page.text()).toBe('')
  expect(page.find('img').exists()).toBe(false)
})
