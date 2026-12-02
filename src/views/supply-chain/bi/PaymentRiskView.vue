<template>
  <h1 v-if="view === 'collections'" class="collections-title">催收成效</h1>
  <el-radio-group v-model="view" aria-label="风险分析维度" class="risk-dimension">
    <el-radio-button value="current">当前风险</el-radio-button>
    <el-radio-button value="collections">催收成效</el-radio-button>
    <el-radio-button value="contract">合同到期</el-radio-button>
  </el-radio-group>
  <el-alert v-if="filterError" type="error">{{ filterError }} <el-button link @click="scope.load">重试</el-button></el-alert>
  <p v-else-if="!directory" role="status">正在读取部门范围…</p>
  <ReceivablesView v-else-if="view === 'contract'" />
  <CollectionResults v-else-if="view === 'collections'" />
  <PaymentRiskBoard v-else
    :data="data"
    :loading="loading"
    :error="error"
    :initial-range="range"
    :initial-region="
      scope.department.value || undefined
    "
    @load="load"
  />
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getPaymentRisk, type PaymentRiskData } from '@/api/core/payment-risk'
import PaymentRiskBoard from './components/PaymentRiskBoard.vue'

import CollectionResults from './components/CollectionResults.vue'
import ReceivablesView from './ReceivablesView.vue'
import { provideDashboardFilters } from './department-filters'
const scope = provideDashboardFilters()
const { options: directory, error: filterError } = scope
const view = ref<'current' | 'collections' | 'contract'>('current')
const route = useRoute()
const data = ref<PaymentRiskData | null>(null)
const loading = ref(false)
const error = ref('')
const currentMonth = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
}).format(new Date())
const range = ref<[string, string]>([`${currentMonth.slice(0, 4)}-01`, currentMonth])
let request = 0
let activeRequest: AbortController | undefined
async function load(months: [string, string], cacheBypass = false) {
  const version = ++request
  activeRequest?.abort()
  const controller = new AbortController()
  activeRequest = controller
  range.value = months
  loading.value = true
  error.value = ''
  data.value = null
  try {
    const [year, month] = months[1].split('-').map(Number)
    const end = new Date(Date.UTC(year!, month!, 1) - 8 * 3600000 - 1).toISOString()
    const result = await getPaymentRisk({
      from: new Date(`${months[0]}-01T00:00:00+08:00`).toISOString(),
      to: end,
      regionCode: scope.department.value || undefined,
      customerRegionCode: scope.customerRegion.value || undefined,
      ownerStaffCode:
        typeof route.query.ownerStaffCode === 'string' ? route.query.ownerStaffCode : undefined,
    }, cacheBypass, controller.signal)
    if (version === request) data.value = result
  } catch (cause) {
    if (version === request)
      error.value = cause instanceof Error ? cause.message : '回款风险数据读取失败'
  } finally {
    if (version === request) loading.value = false
  }
}
watch(
  () => [view.value, directory.value, scope.department.value, scope.customerRegion.value, route.query.ownerStaffCode],
  () => {
    if (view.value === 'current' && directory.value) void load(range.value)
    else {
      request++
      activeRequest?.abort()
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  request++
  activeRequest?.abort()
})
</script>
<style scoped>
.risk-dimension { margin-bottom: 12px }
.collections-title { margin: 0 0 10px; font-size: clamp(24px, 2.1vw, 32px); line-height: 1.3; color: var(--el-text-color-primary); }
</style>
