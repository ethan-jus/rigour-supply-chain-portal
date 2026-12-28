import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ElDialog, ElInput, ElButton, ElPopconfirm } from 'element-plus'
import RegionalDevices from '@/views/supply-chain/bi/components/RegionalDevices.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), hasPermission: vi.fn() }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: mocks.hasPermission }) }))
vi.mock('@/api/core/client', () => ({ apiClient: mocks }))

describe('大屏管理', () => {
  it('hides the entry without refresh permission and makes no requests', () => {
    mocks.hasPermission.mockReturnValue(false)
    const view = mount(RegionalDevices, {
      global: { components: { ElDialog, ElInput, ElButton, ElPopconfirm } },
    })
    expect(view.find('button').exists()).toBe(false)
    expect(mocks.get).not.toHaveBeenCalled()
    view.unmount()
  })
  it('binds only a complete code, then lets a manager disable the same device', async () => {
    const code = 'ABCD0123456789ABCDEF'
    const resource = '/analytics/supply/dashboard/regional-devices'
    mocks.hasPermission.mockReturnValue(true)
    mocks.get
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ code, name: '展厅', lastSeen: null }])
      .mockResolvedValue([])
    mocks.post.mockResolvedValue(true)
    const view = mount(RegionalDevices, {
      global: {
        components: { ElInput, ElButton },
        stubs: {
          ElDialog: { props: ['modelValue'], template: '<div v-if="modelValue"><slot /></div>' },
          ElPopconfirm: {
            emits: ['confirm'],
            template: '<div @click="$emit(\'confirm\')"><slot name="reference"/></div>',
          },
        },
      },
    })
    await view.get('[aria-label="大屏设备"]').trigger('click')
    await flushPromises()
    const inputs = view.findAll('input')
    await inputs[0].setValue('展厅')
    await inputs[1].setValue('abcd')
    await view.get('form').trigger('submit')
    expect(mocks.post).not.toHaveBeenCalled()
    await inputs[1].setValue('abcd 0123 4567 89ab cdef')
    await view.get('form').trigger('submit')
    await flushPromises()
    expect(mocks.post).toHaveBeenCalledWith(
      resource + '/bind',
      { code, name: '展厅' },
      expect.anything(),
    )
    expect(view.text()).toContain('CDEF')
    await view.get('section button').trigger('click')
    await flushPromises()
    expect(mocks.post).toHaveBeenCalledWith(resource + '/disable', { code }, expect.anything())
    expect(view.text()).toContain('暂未绑定大屏')
    view.unmount()
  })
})
