import { afterEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { AxiosError } from 'axios'
import { apiClient } from '@/api/core/client'
import FeedbackHost from '@/components/FeedbackHost.vue'
import ConsoleTabPane from '@/components/console/ConsoleTabPane.vue'
import { publishRequestFailure, notices, clearNotices } from '@/utils/feedback-state'
import { ApiError, getErrorMessage } from '@/api/core/error'
import { toast, feedbackDialog } from '@/utils/feedback'
import { inlineFailure } from '@/utils/feedback-state'
import { isPageRenderFailure } from '@/utils/page-error'

afterEach(() => {
  vi.useRealTimers()
  clearNotices()
  document.body.innerHTML = ''
})

it('即使调用方捕获错误，接口失败也显示可关闭的错误提示', async () => {
  const wrapper = mount(FeedbackHost)
  await apiClient
    .post(
      '/test-role',
      {},
      {
        adapter: async (config) => {
          throw new AxiosError('Bad Request', 'ERR_BAD_REQUEST', config, undefined, {
            config,
            status: 400,
            statusText: 'Bad Request',
            headers: {},
            data: {
              code: 'VALIDATION_FAILED',
              message: '角色编码已存在',
              requestId: 'trace-test',
            },
          })
        },
      },
    )
    .catch(() => undefined)
  await flushPromises()
  expect(document.body.textContent).toContain('角色编码已存在')
  expect(document.body.textContent).not.toMatch(/trace-test|问题追踪编号|VALIDATION_FAILED/)
  expect(document.querySelector('.feedback-toast details')).toBeNull()
  const close = document.querySelector<HTMLButtonElement>('[aria-label="关闭错误提示"]')!
  close.click()
  await flushPromises()
  expect(document.body.querySelector('[role="alert"]')).toBeNull()
  wrapper.unmount()
})

it('合并重复故障，取消请求不提醒，表单校验展示字段原因', () => {
  publishRequestFailure({ code: 'ERR_CANCELED' })
  expect(notices.value).toHaveLength(0)
  publishRequestFailure({
    code: 'VALIDATION_FAILED',
    message: '参数校验失败',
    details: [{ message: '请选择所属页面' }],
  })
  publishRequestFailure({
    code: 'VALIDATION_FAILED',
    message: '参数校验失败',
    details: [{ message: '请选择所属页面' }],
  })
  expect(notices.value).toHaveLength(1)
  expect(notices.value[0]).toMatchObject({ message: '请选择所属页面', revision: 1 })
})

it('警告先到时升级为一条错误，不显示未知错误码或 HTTP 状态', () => {
  toast.warning('数据版本已更新')
  toast.error('数据版本已更新')
  expect(notices.value).toMatchObject([{ tone: 'error', message: '数据版本已更新' }])
  expect(getErrorMessage('INTERNAL_DOMAIN_CODE')).toBe('操作未完成，请稍后重试')
  expect(getErrorMessage('INTERNAL_DOMAIN_CODE', 'INTERNAL_DOMAIN_CODE')).toBe(
    '操作未完成，请稍后重试',
  )
  expect(getErrorMessage('BAD_REQUEST', 'CRM_STORE_NOT_FOUND')).toBe('操作未完成，请稍后重试')
  expect(new ApiError(JSON.parse('{"code":"BAD_REQUEST","message":123}'), 400).message).toBe('操作未完成，请稍后重试')
  expect(new ApiError({}, 418).message).not.toMatch(/HTTP|418/)
})

it('异步按钮接口失败保留页面，不再变成 [object Object] 整页错误', async () => {
  const page = defineComponent({
    setup: () => () =>
      h(
        'button',
        {
          onClick: async () => {
            throw { code: 'CONFLICT', message: '菜单已被修改，请刷新' }
          },
        },
        '保存排序',
      ),
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: page }],
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(ConsoleTabPane, {
    props: { active: true, route: router.currentRoute.value },
    global: { plugins: [router] },
  })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(wrapper.get('button').text()).toBe('保存排序')
  expect(wrapper.text()).not.toContain('页面加载失败')
  expect(notices.value[0].message).toBe('菜单已被修改，请刷新')
  wrapper.unmount()
})

it('只让页面初始化和渲染错误进入兜底，兼容生产错误编号', () => {
  expect(isPageRenderFailure('render function')).toBe(true)
  expect(isPageRenderFailure('https://vuejs.org/error-reference/#runtime-1')).toBe(true)
  expect(isPageRenderFailure('component event handler')).toBe(false)
  expect(isPageRenderFailure('https://vuejs.org/error-reference/#runtime-6')).toBe(false)
})

it('接口、业务回调和表单不重复显示同一失败，编号只保留在请求对象上', () => {
  const e = new ApiError(
    {
      code: 'VALIDATION_FAILED',
      message: '参数有误',
      requestId: 'trace-1',
      details: [{ message: '请输入账号' }],
    },
    400,
  )
  publishRequestFailure(e)
  toast.error(e, '开户失败')
  toast.warning('请输入账号')
  expect(inlineFailure(e, '开户失败')).toBe('')
  expect(e.requestId).toBe('trace-1')
  expect(notices.value).toMatchObject([{ message: '请输入账号', revision: 0 }])
  expect(notices.value[0]).not.toHaveProperty('requestId')
  const inline = new ApiError({ message: '请填写角色' }, 400, '', undefined, true)
  publishRequestFailure(inline)
  expect(inlineFailure(inline, '保存失败')).toBe('请填写角色')
  for (const reason of ['cancel', 'close', { name: 'AbortError' }, { code: 'ERR_CANCELED' }])
    toast.error(reason, '已取消')
  expect(notices.value).toHaveLength(1)
})

it('同类消息合并，最多三条，普通提醒优先让位给错误', () => {
  toast.success('保存成功')
  toast.success('保存成功')
  expect(notices.value).toHaveLength(1)
  toast.error('操作失败')
  toast.warning('检查表单')
  toast.info('稍后再试')
  expect(notices.value.map((n) => n.tone)).toEqual(['error', 'warning', 'info'])
  toast.closeAll()
  expect(notices.value).toHaveLength(0)
})

it('悬停暂停计时，移开后按剩余时间消失，正文始终按文本渲染', async () => {
  vi.useFakeTimers()
  const host = mount(FeedbackHost)
  toast.success('<b>新建完成</b>')
  await flushPromises()
  const item = document.querySelector<HTMLElement>('.feedback-toast')!
  expect(item.getAttribute('role')).toBe('status')
  expect(item.querySelector('b')).toBeNull()
  await vi.advanceTimersByTimeAsync(1800)
  item.dispatchEvent(new MouseEvent('mouseenter'))
  await vi.advanceTimersByTimeAsync(4000)
  expect(notices.value).toHaveLength(1)
  item.dispatchEvent(new MouseEvent('mouseleave'))
  await vi.advanceTimersByTimeAsync(601)
  expect(notices.value).toHaveLength(0)
  host.unmount()
})

it('危险操作保留取消，遮罩不可误确认，输入校验继续生效', async () => {
  const { ElMessageBox } = await import('element-plus')
  const spy = vi.spyOn(ElMessageBox, 'prompt').mockRejectedValueOnce('cancel')
  const inputValidator = (value: string) => !!value || '请填写原因'
  await expect(
    feedbackDialog.prompt('操作不可撤销', '删除记录', {
      confirmButtonText: '删除',
      inputValidator,
    }),
  ).rejects.toBe('cancel')
  expect(spy).toHaveBeenCalledWith(
    '操作不可撤销',
    '删除记录',
    expect.objectContaining({
      confirmButtonType: 'danger',
      autofocus: false,
      closeOnClickModal: false,
      closeOnPressEscape: true,
      dangerouslyUseHTMLString: false,
      inputValidator,
    }),
  )
  spy.mockRestore()
})
