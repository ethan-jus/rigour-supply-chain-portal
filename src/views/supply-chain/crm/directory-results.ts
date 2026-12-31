import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useListLocation } from '@/composables/useListLocation'

type Response<Row> = { items: Row[]; total?: number | null; asOf: number; expiresAt: number; nextCursor?: string }
type Source<Row, Page> = {
  allowed: () => boolean
  search: (size: number, page: number, signal: AbortSignal) => Promise<Page>
  detail: (id: string, cursor: string | undefined, signal: AbortSignal) => Promise<Page>
  id: (row: Row) => string
  summary: (row: Row) => Row
  append: (previous: Row, row: Row) => Row
  mask?: () => void
  proof?: (id: string, store: string, signal: AbortSignal) => Promise<number>
  linked?: (row: Row, result: Page, store: string) => boolean
}

// Both directories use server-issued deadlines. Renew while visible, never extend a
// response locally, and keep only the request position when its contents expire.
export function useDirectoryResults<Row, Page extends Response<Row>>(source: Source<Row, Page>) {
  const data = shallowRef<Page>(), detail = shallowRef<Row>(), more = ref<string>()
  const { currentId, rowClassName } = useListLocation(source.id)
  // 门店直达只显示一条限时摘要，不把详情冒充目录统计、分页或批量操作的授权。
  const located = shallowRef<Row>()
  const tableRows = computed(() => located.value ? [located.value] : data.value?.items ?? [])
  const busy = ref(false), error = ref(''), drawer = ref(false), page = ref(1)
  const table = useTemplateRef<{ setScrollTop: (n: number) => void }>('table')
  const top = ref(0)
  const size = ref(20)
  let controller: AbortController | undefined
  let renew: ReturnType<typeof setTimeout> | undefined, expiry: ReturnType<typeof setTimeout> | undefined
  let deadline = 0, inactive = false, waiting = false, listing = false
  let selected: string | undefined
  let link: { until: number; store?: string } | undefined

  function stop() {
    controller?.abort()
    controller = undefined
    busy.value = false
    source.mask?.()
  }
  function forget() {
    clearTimeout(renew)
    clearTimeout(expiry)
    deadline = 0
    data.value = undefined
    located.value = undefined
    currentId.value = ''
    detail.value = undefined
    more.value = undefined
    source.mask?.()
  }
  function clear(message = '') {
    stop()
    forget()
    waiting = listing = drawer.value = false
    selected = link = undefined
    page.value = 1
    error.value = message
  }
  function refresh() {
    if (inactive || (!listing && !selected)) return
    if (!source.allowed()) return clear()
    if (document.hidden) {
      waiting = true
      return
    }
    if (!controller) void request(false, true, top.value)
  }
  function expire() {
    forget()
    if (link) return clear('来源授权已到期，请从原页面重新打开')
    refresh()
  }
  function schedule(until: number) {
    clearTimeout(renew)
    clearTimeout(expiry)
    deadline = until
    const remaining = until - Date.now()
    // One-shot store jumps can never be extended through the directory.
    if (!link && remaining > 10000) renew = setTimeout(refresh, remaining - 5000)
    expiry = setTimeout(expire, remaining)
  }
  function closeDetail() {
    if (!selected) return
    stop()
    selected = undefined
    detail.value = more.value = undefined
    drawer.value = false
    if (link && located.value && deadline > Date.now()) return
    if (!listing) return clear()
    if (deadline <= Date.now() + 5000) refresh()
  }
  async function request(append: boolean, background: boolean, restoreTop: number) {
    if (!source.allowed()) return clear()
    stop()
    // A tab-scoped route can change just before KeepAlive activates the pane.
    if (inactive || document.hidden) {
      waiting = true
      return
    }
    const active = controller = new AbortController()
    const { signal } = active
    const started = Date.now()
    const id = selected
    const listNeeded = listing && (background || !id)
    let until = listNeeded ? Infinity : deadline
    busy.value = !background || !deadline
    error.value = ''
    waiting = false
    try {
      if (link?.store && id && source.proof) {
        until = Math.min(until, await source.proof(id, link.store, signal))
        if (signal.aborted) return
        if (!(until > Date.now())) return expire()
      }
      let list: Page | undefined
      if (listNeeded) {
        list = await source.search(size.value, page.value, signal)
        if (signal.aborted) return
        // The authorized result set may shrink between a page click and its response.
        if (list.total != null && page.value > 1 && (page.value - 1) * size.value >= list.total) {
          page.value = Math.max(1, Math.ceil(list.total / size.value))
          restoreTop = 0
          if (list.total > 0) {
            list = await source.search(size.value, page.value, signal)
            if (signal.aborted) return
          }
        }
        until = started + (list.expiresAt - list.asOf)
      }
      const result = id ? await source.detail(id, append ? more.value : undefined, signal) : undefined
      if (signal.aborted) return
      if (!source.allowed()) return clear()
      if (result) until = Math.min(until, started + (result.expiresAt - result.asOf))
      if (!Number.isFinite(until) || until <= Date.now()) return clear('本次授权已过期，请重新查询')
      if (result && id) {
        const item = result.items[0]
        if (!item || source.id(item) !== id || (link?.store && !source.linked?.(item, result, link.store)))
          throw new Error()
        currentId.value = id
        if (link && !append) located.value = source.summary(item)
        detail.value = append && detail.value ? source.append(detail.value, item) : item
        more.value = result.nextCursor
        drawer.value = true
      }
      if (list) data.value = list
      schedule(until)
      if (list) {
        await nextTick()
        if (!signal.aborted) table.value?.setScrollTop(restoreTop)
      }
    } catch (e) {
      if (signal.aborted) return
      const status = statusOf(e)
      clear(status === 403 ? '当前客户范围不可用，请核对授权与试点开关'
        : status === 409 ? '结果已变化，请重置筛选后重查' : '未能读取客户资料，请重试')
    } finally {
      if (controller === active) {
        controller = undefined
        busy.value = false
      }
    }
  }
  function load(number = 1, row?: Row, append = false, restoreTop = 0) {
    if (row) {
      if (Date.now() >= deadline) return expire()
      if (link && (!located.value || source.id(row) !== source.id(located.value))) return clear()
      selected = source.id(row)
    } else {
      if (!Number.isSafeInteger(number) || number < 1) return
      forget()
      drawer.value = false
      selected = link = undefined
      page.value = number
      listing = true
    }
    return request(append, false, restoreTop)
  }
  function openLinked(id: string, until: number, store?: string) {
    clear()
    if (!(until > Date.now())) return clear('来源授权已到期，请从原页面重新打开')
    link = { until, store }
    selected = id
    schedule(until)
    return request(false, false, 0)
  }
  function resume() {
    if (inactive || document.hidden) return
    if (deadline && Date.now() >= deadline) expire()
    else if (waiting) refresh()
  }
  function pause() {
    source.mask?.()
    if (!listing && !selected) return
    waiting = true
    if (controller) stop()
  }
  function visibility() {
    if (document.hidden) pause()
    else resume()
  }
  const mask = () => source.mask?.()
  onMounted(() => {
    window.addEventListener('blur', mask)
    window.addEventListener('pagehide', pause)
    window.addEventListener('pageshow', resume)
    document.addEventListener('visibilitychange', visibility)
  })
  onDeactivated(() => {
    inactive = true
    pause()
    if (link) clear()
    else forget()
  })
  onActivated(() => {
    inactive = false
    resume()
  })
  onBeforeUnmount(() => {
    inactive = true
    window.removeEventListener('blur', mask)
    window.removeEventListener('pagehide', pause)
    window.removeEventListener('pageshow', resume)
    document.removeEventListener('visibilitychange', visibility)
    clear()
  })
  function resize(value: number) {
    size.value = value
    return load(1)
  }
  return { data, located, tableRows, rowClassName, detail, more, busy, error, drawer, top, page, size, resize, closeDetail, load, openLinked, clear,
    until: () => deadline }
}

function statusOf(e: unknown) {
  return (e as { response?: { status?: number } })?.response?.status
}
