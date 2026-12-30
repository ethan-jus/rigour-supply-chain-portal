<template>
  <span class="linked-history">
    <span>{{ label }}</span>
    <router-link :to="{ path: '/supply-chain/order/sales-orders', query: { storeId } }">
      {{ count == null ? '查看本店订单' : '查看本店订单（' + count + '）' }}
    </router-link>
  </span>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { getOrderRegisterOrders } from '@/api/core/order-register'
import { displayDateTime } from '@/utils/business-date'

const props = defineProps<{ storeId: string }>()
const label = ref('')
const count = ref<number>()
// 查询订单台账当前用户的可见记录，不改私海成交事实和保护期限。
watch(() => props.storeId, async (id, _, cleanup) => {
  let active = true
  cleanup(() => { active = false })
  label.value = '查询中…'
  count.value = undefined
  try {
    const page = await getOrderRegisterOrders({
      customerName: id, begin: 0, step: 20, sortBy: 'orderDate', sortDirection: 'desc',
    }, { errorFeedback: 'inline' })
    if (!active) return
    if (page.items.some(row => page.stores?.[String(row.id)]?.storeId !== id)) {
      label.value = '请在订单列表核对'
      return
    }
    count.value = page.total
    const latest = page.items.find(row => ['SUBMITTED','COMPLETED'].includes(row.orderStatusCode))
    label.value = latest ? displayDateTime(latest.orderDate)
      : page.total > page.items.length ? '请在订单列表核对' : '暂无可见有效订单'
  } catch {
    if (active) label.value = '订单暂未读取'
  }
}, { immediate: true, flush: 'sync' })
</script>

<style scoped>
.linked-history { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 10px; }
.linked-history a { color: var(--el-color-primary); font-weight: 600; text-decoration: none; }
.linked-history a:hover { text-decoration: underline; }
</style>
