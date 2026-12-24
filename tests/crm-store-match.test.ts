import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import { createPinia } from 'pinia'
import Preview from '@/views/supply-chain/crm/StoreMatchPreview.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), denied: '' }))
vi.mock('@/api/core/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { id: 'tester' }, hasPermission: (key: string) => api.denied !== key }),
}))
const area = (code: string) => ({
  code, name: code === '610100' ? '西安市' : '杭州市', parentCode: null, regionCode: null, level: 'PREFECTURE' as const,
})
const show = () => mount(Preview, {
  props: { areas: [area('330100'), area('610100')] }, global: { plugins: [createPinia(), ElementPlus] },
})
const sample = {
  rule: 'S4-1.1', watermark: '42', total: 21, items: [{
    id: 'example', version: 'abcdef', fromMs: 0, untilMs: 3600000, orders: 27, state: 'REVIEW', reason: 'SHORT_ALIAS',
    candidates: [{ storeId: '1', name: '星河台球厅', address: '测试路', reasons: ['ALIAS'] }],
  }],
}
beforeEach(() => { api.get.mockReset(); api.denied = '' })
it.each(['crm:match:read', 'crm:store:library-read'])('缺少 %s 不取数', denied => {
  api.denied = denied
  const view = show()
  expect(view.text()).toBe('')
  expect(api.get).not.toHaveBeenCalled()
  view.unmount()
})
it('优先西安，显示证据与北京时间，翻页重新请求且失败清屏', async () => {
  api.get.mockResolvedValueOnce(sample).mockRejectedValue(new Error())
  const view = show()
  await flushPromises()
  expect(api.get).toHaveBeenCalledWith('/crm/matches/candidates', {
    params: { city: '610100', state: 'ALL', page: 1, size: 20 }, stayOnUnauthorized: true, cacheBypass: true,
  })
  expect(view.text()).toContain('仅两字别名')
  expect(view.text()).toContain('星河台球厅')
  expect(view.text()).toContain('08:00:00')
  await view.get('[aria-label="第 2 页"]').trigger('click')
  await flushPromises()
  expect(api.get.mock.calls.at(-1)?.[1].params.page).toBe(2)
  expect(view.text()).toContain('读取失败')
  expect(view.text()).not.toContain('星河台球厅')
  view.unmount()
})
it('切至杭州时丢弃西安迟到响应，受限行只提示核实', async () => {
  let resolve!: (v: typeof sample) => void
  api.get.mockReturnValueOnce(new Promise(done => { resolve = done })).mockResolvedValue({
    ...sample, items: [{ ...sample.items[0], reason: 'RESTRICTED', version: null }],
  })
  const view = show()
  await view.setProps({ areas: [area('330100')] })
  resolve(sample)
  await flushPromises()
  expect(api.get.mock.calls.at(-1)?.[1].params.city).toBe('330100')
  expect(view.text()).toContain('需要核实')
  expect(view.text()).not.toMatch(/星河台球厅|仅两字别名|08:00:00|example|abcdef/)
  view.unmount()
})
