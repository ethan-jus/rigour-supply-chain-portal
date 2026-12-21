import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElInputNumber, ElSwitch } from 'element-plus'
import SalesFieldPolicy from '@/views/supply-chain/sales/SalesFieldPolicy.vue'
import { toast } from '@/utils/feedback'
vi.mock('@/utils/feedback', () => ({ toast: { success: vi.fn() } }))
const mocks = vi.hoisted(() => ({ list: vi.fn(), teams: vi.fn(), savePunchPhotos: vi.fn(), publish: vi.fn(), writable: true }))
vi.mock('@/api/core/sales-field-policy', () => ({ salesFieldPolicyApi: mocks }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => mocks.writable }) }))
const fixture = { id: 'v1', versionNo: 1, publishStatus: 'PUBLISHED', createdAt: '2026-11-17T10:00:00Z', effectiveFrom:'2026-11-17T10:00:00Z', policy: {
  policyCode: 'FIELD-DEFAULT', policyName: '默认外勤规则', timezoneId: 'Asia/Shanghai', businessDayCutoff: '04:00:00',
  standardWorkMinutes: 480, minimumWorkMinutes: 240, allowResume: true, workHoursEnabled: true, allowAdjustment: true,
  adjustmentDeadlineHours: 24, locationEnabled: true, locationSampleIntervalSeconds: 20, locationUploadIntervalSeconds: 60, minimumLocationAccuracyMeters: 100,
  offlineUploadDeadlineMinutes: 120, scopeType: 'EMPLOYEE', scopeId: 'employee-1', publish: true, expectedVersion: 1,
} }
let wrapper: VueWrapper
beforeEach(() => { vi.clearAllMocks(); mocks.writable = true; mocks.teams.mockResolvedValue([]); mocks.list.mockResolvedValue([fixture]); mocks.publish.mockResolvedValue({ versionNo: 2 }) })
afterEach(() => wrapper?.unmount())
async function start() { wrapper = mount(SalesFieldPolicy, { global: { plugins: [ElementPlus] } }); await flushPromises() }
async function edit(value: number | undefined, label = '移动采样间隔') {
  wrapper.findAllComponents(ElInputNumber).find(control => control.props('ariaLabel') === label)!.vm.$emit('update:modelValue', value)
  await flushPromises()
}
function publishButton() { return wrapper.findAll('button').find(button => button.text() === '发布新版本')! }
it('publishes both intervals while retaining the loaded scope and attendance settings', async () => {
  await start(); await edit(5); await edit(120, '轨迹上传间隔'); await wrapper.find('form').trigger('submit'); await flushPromises()
  expect(mocks.publish).toHaveBeenCalledExactlyOnceWith({...fixture.policy,locationSampleIntervalSeconds:5,locationUploadIntervalSeconds:120})
  expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('已发布 v2'))
})
it('blocks empty input and users without publication permission', async () => {
  await start(); await edit(undefined); expect(publishButton().attributes('disabled')).toBeDefined()
  await edit(5); mocks.writable = false
  wrapper.unmount(); await start(); await edit(5)
  expect(publishButton().attributes('disabled')).toBeDefined(); expect(mocks.publish).not.toHaveBeenCalled()
})
it('retains the proposed interval on a stale-version rejection and shows the error', async () => {
  mocks.publish.mockRejectedValue(new Error('外勤规则已更新，请刷新后重新确认'))
  await start(); await edit(5); await wrapper.find('form').trigger('submit'); await flushPromises()
  expect(wrapper.text()).toContain('外勤规则已更新')
  expect(wrapper.findAllComponents(ElInputNumber)[2].props('modelValue')).toBe(5)
  expect(toast.success).not.toHaveBeenCalledWith(expect.stringContaining('已发布 v2'))
})

it('all switches are editable and publish the same complete rule version',async()=>{
 await start()
 for(const control of wrapper.findAllComponents(ElSwitch))control.vm.$emit('update:modelValue',false)
 await flushPromises();await wrapper.find('form').trigger('submit');await flushPromises()
 expect(mocks.publish).toHaveBeenCalledWith({...fixture.policy,allowResume:false,workHoursEnabled:false,locationEnabled:false,allowAdjustment:false})
})
it('keeps multi-scope policies from being silently narrowed',async()=>{
 mocks.list.mockResolvedValue([fixture,{...fixture,policy:{...fixture.policy,scopeId:'employee-2'}}])
 await start();await edit(5);expect(publishButton().attributes('disabled')).toBeDefined()
})

it('lets a new environment configure and publish its first rule', async () => {
  mocks.list.mockResolvedValue([])
  mocks.publish.mockResolvedValue({ versionNo: 1 })
  await start(); await edit(75, '轨迹上传间隔')
  await wrapper.find('form').trigger('submit'); await flushPromises()
  expect(mocks.publish).toHaveBeenCalledWith(expect.objectContaining({
    policyCode: 'FIELD-DEFAULT', expectedVersion: 0, businessDayCutoff: '06:00:00',
    locationSampleIntervalSeconds: 5, locationUploadIntervalSeconds: 75, scopeType: 'ALL', scopeId: null,
  }))
  expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('已发布 v1，立即生效'))
})
it('does not offer initial publication without permission', async () => {
  mocks.list.mockResolvedValue([]); mocks.writable = false
  await start()
  expect(wrapper.find('form').exists()).toBe(false)
  expect(mocks.publish).not.toHaveBeenCalled()
})

it('saves the two immediate photo rules for the loaded policy independently of the workday publication', async () => {
  const rule = { checkInRequired: false, checkOutRequired: false, revision: 4 }
  mocks.list.mockResolvedValue([{ ...fixture, punchPhotos: rule }])
  mocks.savePunchPhotos.mockResolvedValue({ ...rule, checkInRequired: true, revision: 5 })
  await start()
  const checkIn = wrapper.findAllComponents(ElSwitch).find(x => x.attributes('aria-label') === '签到必拍（含恢复作业）' || x.props('ariaLabel') === '签到必拍（含恢复作业）')!
  checkIn.vm.$emit('update:modelValue', true)
  await flushPromises()
  const save = wrapper.findAll('button').find(b => b.text() === '保存拍照要求')!
  await save.trigger('click'); await flushPromises()
  expect(mocks.savePunchPhotos).toHaveBeenCalledExactlyOnceWith('FIELD-DEFAULT', { ...rule, checkInRequired: true })
  expect(mocks.publish).not.toHaveBeenCalled()
  expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('拍照要求已保存'))
  expect(save.attributes('disabled')).toBeDefined()
})
