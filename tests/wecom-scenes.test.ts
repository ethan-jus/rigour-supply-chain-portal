import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import Scene from '@/views/supply-chain/wecom/SceneOperations.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), allowed: true }))
vi.mock('@/api/core/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => api.allowed }) }))
const show = () => mount(Scene, { props: { scope: 'xa' }, global: { plugins: [createPinia(), ElementPlus] } })
const summary = { limit: 50, occupied: 7, backlog: 1, unknown: 1, retry: true, issues: [
  { id: 'one', phase: 'UNKNOWN', revision: 1, attempts: 0, delay: 3000 },
  { id: 'two', phase: 'DEAD', revision: 3, attempts: 6, delay: 10000, reason: 'DELETE_UNVERIFIED' },
] }
it('无运维权限不请求也不展示', () => {
  api.allowed = false
  const view = show()
  expect(view.text()).toBe('')
  expect(api.get).not.toHaveBeenCalled()
  view.unmount()
})
it('仅可重试明确归属且已暂停的回收任务', async () => {
  api.allowed = true
  api.get.mockResolvedValue(summary)
  const view = show()
  await flushPromises()
  expect(view.text()).toContain('应用占用 7 / 50')
  const buttons = view.findAll('button').filter(b => b.text() === '重试回收')
  expect(buttons).toHaveLength(1)
  await buttons[0].trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith('/integration/wecom/scenes/two/retry', { scopeId: 'xa', revision: 3 })
  view.unmount()
})
it('切换范围后拒收旧报告', async () => {
  api.allowed = true
  let finish!: (value: typeof summary) => void
  api.get.mockReturnValueOnce(new Promise(resolve => { finish = resolve })).mockResolvedValue({ ...summary, occupied: 4 })
  const view = show()
  await view.setProps({ scope: 'hz' })
  finish(summary)
  await flushPromises()
  expect(view.text()).toContain('应用占用 4 / 50')
  view.unmount()
})
