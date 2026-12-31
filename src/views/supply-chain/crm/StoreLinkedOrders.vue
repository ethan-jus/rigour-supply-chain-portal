<template>
  <section class="store-orders" aria-label="门店订单" :aria-busy="loading">
    <div class="order-header">
      <strong>{{ data ? '共 ' + data.total + ' 笔订单' : '本店订单' }}</strong>
      <router-link :to="{ path, query: { storeId } }">打开订单台账</router-link>
    </div>
    <p v-if="loading" role="status">正在查询订单…</p>
    <p v-else-if="failure" role="alert">
      {{ failure }} <button type="button" class="retry" @click="load(current)">重试</button>
    </p>
    <p v-else-if="!data?.items.length" role="status">暂无可见订单</p>
    <template v-else>
      <table>
        <thead>
          <tr><th>订单号 / 下单时间</th><th>状态</th><th>订单金额</th><th>已收</th><th>待收</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in data.items" :key="row.id">
            <td>
              <router-link :to="{ path, query: { storeId, orderNo: row.orderNo } }">{{ row.orderNo }}</router-link>
              <time :datetime="row.orderDate">{{ displayDateTime(row.orderDate) }}</time>
            </td>
            <td>{{ orderStatusLabel(row.orderStatusCode) }}</td>
            <td>{{ moneyText(row.payableAmount) }}</td>
            <td>{{ moneyText(row.paidAmount) }}</td>
            <td>{{ moneyText(row.unpaidAmount) }}</td>
          </tr>
        </tbody>
      </table>
      <el-pagination v-if="data.total > step" size="small" background layout="prev, pager, next"
        :page-size="step" :current-page="current" :pager-count="5" :total="data.total" @current-change="load" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { getOrderRegisterOrders, type OrderRegisterOrderPage } from '@/api/core/order-register'
import { displayDateTime } from '@/utils/business-date'
import { loadBusinessDictionaries } from '@/utils/business-dictionary'
import { moneyText, orderStatusLabel } from '@/utils/order-register-status'

const props = defineProps<{ storeId: string }>()
const path = '/supply-chain/order/sales-orders'
const step = 20
const current = ref(1)
const loading = ref(false)
const failure = ref('')
const data = shallowRef<OrderRegisterOrderPage>()
let pending: AbortController | undefined
void loadBusinessDictionaries([{ moduleCode: 'ORDER', code: 'SALES_ORDER_STATUS' }])

async function load(page: number) {
  pending?.abort()
  const { signal } = pending = new AbortController()
  const id = props.storeId
  loading.value = true
  failure.value = ''
  data.value = undefined
  current.value = page
  try {
    const result = await getOrderRegisterOrders({
      storeId: id, begin: (page - 1) * step, step, sortBy: 'orderDate', sortDirection: 'desc',
    }, { signal, errorFeedback: 'inline', cacheBypass: true })
    if (signal.aborted) return
    if (result.items.some(row => result.stores?.[String(row.id)]?.storeId !== id)) {
      failure.value = '门店关联已变化，请刷新后重试'
      return
    }
    if (page > 1 && !result.items.length) {
      void load(1)
      return
    }
    data.value = result
  } catch {
    if (!signal.aborted) failure.value = '订单暂未读取'
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
watch(() => props.storeId, () => load(1), { immediate: true, flush: 'sync' })
onBeforeUnmount(() => pending?.abort())
</script>

<style scoped>
.store-orders { min-width: 0; overflow-x: auto; font-size: 13px; }
.order-header { display: flex; justify-content: space-between; padding: 2px 0 12px; }
.store-orders a, .retry { color: var(--el-color-primary); text-decoration: none; }
.store-orders a:hover, .retry:hover { text-decoration: underline; }
.retry { border: 0; background: none; cursor: pointer; }
.store-orders table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.store-orders th, .store-orders td {
  padding: 10px 5px;
  text-align: right;
  white-space: nowrap;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.store-orders th { font-weight: 500; background: var(--el-fill-color-light); }
.store-orders :is(th, td):first-child { text-align: left; }
.store-orders :is(th, td):nth-child(2) { text-align: center; }
.store-orders time { display: block; font-size: 12px; margin-top: 4px; color: var(--el-text-color-secondary); }
.store-orders .el-pagination { margin: 12px 0; justify-content: end; }
</style>
