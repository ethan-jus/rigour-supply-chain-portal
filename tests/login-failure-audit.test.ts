import { expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElSelect } from 'element-plus'
import AuditView from '@/views/supply-chain/settings/AuditView.vue'
import { supplySettingsApi } from '@/api/core/supply-settings'

vi.mock('@/api/core/supply-settings', () => ({ supplySettingsApi: { audits: vi.fn() } }))

it('操作日志按账号查询登录失败并显示来源、原因和剩余次数', async () => {
  const summary = 'App · 校验失败 · 密码错误，还可尝试 3 次。'
  const audits = vi.mocked(supplySettingsApi.audits)
  audits.mockResolvedValue({
    items: [{ id: '1', actor: '', targetId: 'seller', action: 'LOGIN_FAILED', result: 'FAILURE', occurredAt: '2026-12-15T09:00:00Z', summary }],
    total: 1, page: 1, pageSize: 20,
  })
  const wrapper = mount(AuditView, { global: { plugins: [ElementPlus], stubs: { SupplyPageTitle: true } } })
  await flushPromises()
  wrapper.getComponent(ElSelect).vm.$emit('update:modelValue', 'LOGIN_FAILED')
  await wrapper.get('input').setValue('seller')
  await wrapper.get('button.el-button--primary').trigger('click')
  await flushPromises()
  expect(audits).toHaveBeenLastCalledWith({ action: 'LOGIN_FAILED', keyword: 'seller', page: 1, pageSize: 20 })
  expect(wrapper.text()).toContain(summary)
  expect(wrapper.text()).toContain('未登录')
  wrapper.unmount()
})
