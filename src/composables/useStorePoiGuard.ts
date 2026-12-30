import { computed, onBeforeUnmount, ref } from 'vue'
import { businessDate, businessInstant } from '@/utils/business-date'
import { storePoiErrorMessage, storePoiQuotaReason } from '@/utils/crm-store'

/** 仅控制当前弹窗的同一类地图操作。既不跨账号缓存候选，也不阻断公司查询和手工录入。 */
export function useStorePoiGuard() {
  const quotaHint = ref('')
  const fresh = ref(false)
  const disabled = computed(() => !!quotaHint.value || fresh.value)
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function clearResult() {
    if (fresh.value) {
      clearTimeout(timer)
      fresh.value = false
    }
  }

  function received() {
    clearTimeout(timer)
    fresh.value = true
    timer = setTimeout(clearResult, 30_000)
  }

  function limited(error: unknown) {
    const reason = storePoiQuotaReason(error)
    if (disposed || !reason) return false
    clearTimeout(timer)
    fresh.value = false
    quotaHint.value = storePoiErrorMessage(error)
    const now = new Date()
    const nextDay = businessInstant(businessDate(now)).getTime() + 86_400_000
    const daily = reason === 'AMAP_DAILY_LIMIT' || reason === 'AMAP_BUDGET_LIMIT'
    const delay = daily ? Math.min(900_000, nextDay - now.getTime()) : reason === 'MAP_BOTH_UNAVAILABLE' ? 10_000 : 3_000
    timer = setTimeout(() => { quotaHint.value = '' }, delay)
    return true
  }

  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
  })
  return { disabled, quotaHint, clearResult, received, limited }
}
