import { readonly, ref } from 'vue'
import { ApiError, errorMessage } from '@/api/core/error'

const durations = { success: 2400, info: 3200, warning: 4800, error: 7000 }
export type Tone = keyof typeof durations
export interface Notice {
  id: number
  tone: Tone
  message: string
  requestId: string
  duration: number
  revision: number
}

const active = ref<Notice[]>([])
export const notices = readonly(active)
const published = new WeakSet<object>()
let sequence = 0

export function dismissNotice(id: number) {
  active.value = active.value.filter((n) => n.id !== id)
}

export function showNotice(
  tone: Tone,
  message: string,
  requestId = '',
  duration = durations[tone],
) {
  const text = typeof message === 'string' ? message.trim() : ''
  if (!text) return
  // 部分非关键请求在页面上按警告处理，已有相同接口错误时只保留带追踪编号的一条。
  if (tone === 'warning' && active.value.some((n) => n.tone === 'error' && n.message === text))
    return
  const current = active.value.find((n) => n.tone === tone && n.message === text)
  // 接口拦截器和业务 catch 可能先后报告同一次失败。保留追踪编号，不重复堆叠。
  if (current) {
    if (requestId && requestId !== current.requestId) current.requestId = requestId
    current.revision++
    current.duration = Math.max(current.duration, duration)
    return { close: () => dismissNotice(current.id) }
  }
  const id = ++sequence
  if (active.value.length >= 3) {
    const index = active.value.findIndex((n) => n.tone === 'success' || n.tone === 'info')
    if (index < 0 && (tone === 'success' || tone === 'info')) return
    active.value.splice(Math.max(0, index), 1)
  }
  active.value.push({ id, tone, message: text, requestId, duration, revision: 0 })
  return { close: () => dismissNotice(id) }
}

export function clearNotices() {
  active.value = []
}

// 已由请求层展示的错误不再向表单底部追加相同红条，未上报的校验错误仍留在表单中。
export function inlineFailure(reason: unknown, fallback: string) {
  return reason && typeof reason === 'object' && published.has(reason)
    ? ''
    : errorMessage(reason, fallback)
}

export function publishRequestFailure(reason: unknown, fallback?: string) {
  // inline 请求由页面决定如何提示，拦截器与未捕获异常处理不再主动弹出。
  if (fallback === undefined && reason instanceof ApiError && reason.silent) return
  if (reason === 'cancel' || reason === 'close') return
  if (reason && typeof reason === 'object') {
    if (published.has(reason)) return
    published.add(reason)
  }
  const failure =
    reason && typeof reason === 'object'
      ? (reason as { code?: string; requestId?: string; name?: string })
      : {}
  if (
    failure.name === 'AbortError' ||
    ['REQUEST_CANCELLED', 'ERR_CANCELED'].includes(failure.code || '')
  )
    return
  const message = errorMessage(reason, fallback || '操作未完成，请重试。若仍失败，请联系管理员。')
  return showNotice('error', message, failure.requestId)
}
