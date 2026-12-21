import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import ConsoleExports from '@/components/console/ConsoleExports.vue'
import { showExports } from '@/utils/export-center'

const { list, cancel, download, save, error } = vi.hoisted(() => ({
  list: vi.fn(),
  cancel: vi.fn(),
  download: vi.fn(),
  save: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/core/export-tasks', () => ({
  myExports: list,
  cancelExport: cancel,
  downloadExport: download,
}))
vi.mock('@/utils/feedback', () => ({ toast: { error } }))
vi.mock('@/utils/file-download', () => ({ downloadBlob: save }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { id: 'a', tenantId: 't', permissions: [] } }),
}))

it('按需显示任务，在下载前核对大小，取消后停止轮询', async () => {
  let running = true
  list.mockImplementation(async (source: string) =>
    source === 'sales'
      ? [
          {
            id: '123456789',
            name: '拜访记录.xlsx',
            state: 'READY',
            created: '2026-12-17T00:00:00Z',
            bytes: 10,
            done: 3000,
            total: 3000,
          },
        ]
      : [
          {
            id: '2',
            name: '回款记录.csv',
            state: running ? 'RUNNING' : 'CANCELLED',
            created: '2026-12-16T00:00:00Z',
            bytes: 0,
            done: 2,
            total: 200,
          },
        ],
  )
  cancel.mockImplementation(async () => {
    running = false
  })
  const wrapper = mount(ConsoleExports, {
    global: {
      stubs: {
        ElButton: { template: '<button><slot/></button>' },
        ElDrawer: { props: ['modelValue'], template: '<div v-if="modelValue"><slot/></div>' },
        ElEmpty: true,
        ElProgress: true,
      },
    },
  })
  try {
    expect(list).not.toHaveBeenCalled()
    await wrapper.get('button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('拜访记录.xlsx')
    expect(wrapper.text()).toContain('2 / 200')
    const rows = wrapper.findAll('article')
    download
      .mockResolvedValueOnce(new Blob(['123']))
      .mockResolvedValueOnce(new Blob(['1234567890']))
    await rows[0]!.get('button').trigger('click')
    await flushPromises()
    expect(error).toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
    await rows[0]!.get('button').trigger('click')
    await flushPromises()
    expect(save).toHaveBeenCalledWith(expect.any(Blob), '拜访记录-12345678.xlsx')
    await rows[1]!.get('button').trigger('click')
    await flushPromises()
    expect(cancel).toHaveBeenCalledWith('orders', '2')
    expect(wrapper.text()).toContain('已取消')
  } finally {
    wrapper.unmount()
  }
  expect(showExports.value).toBe(false)
})
