import { getActivePinia } from 'pinia'
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { apiClient } from '@/api/core/client'
import type { ContactView } from '@/api/core/crm-store-contacts'

export interface Follow {
  mine: boolean
  employeeName: string
  userid?: string
  remark?: string
  description?: string
  mobiles?: string[]
  tags?: string[]
  addWay?: number | null
  addedAt: number
}
export interface Identity {
  id: string
  status: string
  observedAt: number
  source: string
  profile: { nickname: string; avatarUrl?: string; displayId: string; externalUserId?: string; canCopy: boolean }
  followRows: Follow[]
}
export interface Status {
  key: string
  status: string
  syncedAt?: number
  freshness: string
  identities: Identity[]
}
interface Result { items: Status[]; expiresAt: number; serverTime: number }
const channels = new Map<number, string>([
  [1, '扫描二维码'], [2, '搜索手机号'], [3, '分享名片'], [4, '群聊'], [5, '手机通讯录'],
  [6, '微信联系人'], [8, '第三方应用客服'], [9, '搜索邮箱'], [10, '视频号'],
  [11, '日程参与人'], [12, '会议参与人'], [13, '微信好友的企业微信'],
  [14, '智慧硬件专属客服'], [15, '上门服务客服'], [201, '内部成员共享'], [202, '管理员或负责人分配'],
])
export const channelLabel = (way: number) => channels.get(way) ?? '其他渠道'
export const channelOptions = Array.from(channels.entries()).map(([value, label]) => ({ value, label }))
const labels = new Map([
  ['SELF', '我已添加'], ['COLLEAGUE', '同事已添加'], ['UNLINKED', '待关联'],
  ['ENDED', '已失效'], ['NONE', '未添加'],
])
export const stateLabel = (status?: string) => labels.get(status ?? '') ?? '状态待更新'
export function safeAvatar(raw?: string) {
  if (!raw || raw.length > 2048 || !/^https:\/\/[a-z0-9.-]+\/[^#\s\\]*$/i.test(raw)) return ''
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.hash &&
      ['wx.qlogo.cn','wework.qpic.cn','thirdwx.qlogo.cn','wx.qpic.cn','mmhead.c2c.wechat.com','mmhead.hk.wechat.com'].includes(url.hostname) ? url.href : ''
  } catch { return '' }
}
function deadline(data: Result, sent: number) {
  const ttl = data.expiresAt - data.serverTime
  if (!(ttl > 0 && ttl <= 30000) || sent + ttl <= Date.now()) throw new Error('已到期')
  return sent + ttl
}
export async function profile(id: string, view: ContactView, storeId: string | undefined, signal: AbortSignal) {
  const sent = Date.now()
  const result = await apiClient.get<Result>('/crm/wecom/contacts/' + encodeURIComponent(id) + '/profile', {
    params: { view, storeId }, signal, stayOnUnauthorized: true,
  })
  const until = deadline(result, sent)
  const item = result.items.find(row => row.key === id)?.identities.find(identity => identity.id === id)
  if (!item || !item.profile || item.status === 'STALE') throw new Error('状态待更新')
  return { item, until }
}

export function useWecomStatus(context: () => { view: ContactView; storeId?: string; keys: string[] }) {
  const pinia = getActivePinia()
  const auth = pinia ? useAuthStore(pinia) : null
  const states = ref(new Map<string,Status>())
  const lease = ref(0)
  const failed = ref(false)
  let active = true
  let generation = 0
  let timer = 0
  let controller: AbortController | undefined
  function clear() {
    generation++
    lease.value = 0
    controller?.abort()
    window.clearTimeout(timer)
    states.value = new Map()
    failed.value = false
  }
  async function load() {
    clear()
    const { storeId, view, keys } = context()
    if (!active || document.hidden || !navigator.onLine || !keys.length || !auth?.user?.permissions?.includes('crm:store:wecom-status')) return
    const seq = generation
    controller = new AbortController()
    const signal = controller.signal
    let until = Date.now() + 30000
    const rows = new Map<string, Status>()
    try {
      for (let i = 0; i < keys.length; i += 50) {
        const batch = keys.slice(i, i + 50)
        const sent = Date.now()
        const result = await apiClient.post<Result>('/crm/wecom/contact-status', {
          storeId, view, statusOnly: false, contacts: storeId ? batch : [], identities: storeId ? [] : batch,
        }, { signal, stayOnUnauthorized: true })
        if (generation !== seq) return
        until = Math.min(until, deadline(result, sent))
        for (const item of result.items) if (batch.includes(item.key)) rows.set(item.key, item)
      }
      if (until <= Date.now()) throw new Error('状态待更新')
      lease.value = until
      states.value = rows
      failed.value = [...rows.values()].some(row => row.status === 'STALE')
      timer = window.setTimeout(load, until - Date.now())
    } catch { if (seq === generation) { clear(); failed.value = true } }
  }
  watch(() => JSON.stringify(context()), load, { immediate: true, flush: 'sync' })
  watch(() => authorizationKey(auth?.user), clear, { flush: 'sync' })
  onMounted(() => {
    document.addEventListener('visibilitychange', load)
    window.addEventListener('offline', clear)
    window.addEventListener('online', load)
  })
  onDeactivated(() => { active = false; clear() })
  onActivated(() => { active = true; void load() })
  onBeforeUnmount(() => {
    clear()
    document.removeEventListener('visibilitychange', load)
    window.removeEventListener('offline', clear)
    window.removeEventListener('online', load)
  })
  return { states, failed, clear, lease }
}
