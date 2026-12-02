<template>
  <h1 v-if="view === 'collections'" class="collections-title">催收成效</h1>
  <el-radio-group v-model="view" aria-label="风险分析维度" class="risk-dimension">
    <el-radio-button value="current">当前风险</el-radio-button>
    <el-radio-button value="collections">催收成效</el-radio-button>
    <el-radio-button value="contract">合同到期</el-radio-button>
  </el-radio-group>
  <el-alert v-if="filterError" type="error"
    >{{ filterError }} <el-button link @click="scope.load">重试</el-button></el-alert
  >
  <p v-else-if="!directory" role="status">正在读取部门范围…</p>
  <ReceivablesView v-else-if="view === 'contract'" />
  <el-alert v-else-if="lookupError" type="error" :closable="false"
    >{{ lookupError }} <el-button link @click="loadLookups">重试</el-button></el-alert
  >
  <p v-else-if="!lookups" role="status">正在读取风险等级与授权业务员…</p>
  <CollectionResults
    v-else-if="view === 'collections'"
    :grades="lookups.grades"
    :owners="lookups.owners"
    :initial="collectionInitial"
    :product-drill="!!(currentFilters.categories.length || currentFilters.product)"
    @applied="fromCollections"
  />
  <PaymentRiskBoard
    v-else
    :data="data"
    :risk-levels="lookups.grades"
    :owner-options="lookups.owners.map((o) => ({ key: o.optionValue, name: o.optionLabel }))"
    :initial-filters="currentFilters"
    :order-days="orderDays"
    @filters="fromCurrent"
    :loading="loading"
    :error="error"
    :initial-range="range"
    :initial-region="scope.department.value || undefined"
    @load="load"
  />
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getPaymentRisk, type PaymentRiskData } from '@/api/core/payment-risk'
import { getSupplyDashboardFilterOptions, type SupplyDashboardFilterOption } from '@/api/core/bi'
import { businessDate, businessMonthRange } from '@/utils/business-date'
import { loadRiskDirectory } from './risk-directory'
import {
  emptyRiskFilters,
  unknownKey,
  type RiskFilters,
  type RiskGrade,
} from './payment-risk-model'
import type { CollectionFilter } from './collection-report'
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
const lookups = ref<{ grades: RiskGrade[]; owners: SupplyDashboardFilterOption[] }>()
const lookupError = ref('')
async function loadLookups() {
  lookupError.value = ''
  try {
    const [grades, options] = await Promise.all([
      loadRiskDirectory(),
      getSupplyDashboardFilterOptions(),
    ])
    if (!grades.length) throw new Error('回款风险等级字典为空')
    lookups.value = { grades, owners: options.salesOwners }
  } catch (cause) {
    lookupError.value = cause instanceof Error ? cause.message : '筛选项读取失败'
  }
}
void loadLookups()
const routeOwner = () =>
  typeof route.query.ownerStaffCode === 'string' ? route.query.ownerStaffCode : ''
const currentFilters = ref<RiskFilters>({ ...emptyRiskFilters(), owner: routeOwner() })
const saved = ref<CollectionFilter>()
function monthDays(months: [string, string]): [string, string] {
  const end = businessMonthRange(months[1])[1]
  return [months[0] + '-01', months[1] === currentMonth ? businessDate(new Date()) : end]
}
const orderDays = ref<[string, string]>(monthDays(range.value))
const collectionInitial = computed(() => {
  const f = currentFilters.value
  const days = f.month ? monthDays([f.month, f.month]) : orderDays.value
  return {
    ...saved.value,
    ownerStaffCode: f.owner,
    regionCode: f.region || scope.department.value || '',
    levels: f.risk,
    orderFrom: days[0],
    orderTo: days[1],
  }
})
function fromCurrent(filters: RiskFilters) {
  currentFilters.value = { ...filters }
}
function fromCollections(f: CollectionFilter) {
  saved.value = { ...f }
  currentFilters.value = {
    ...currentFilters.value,
    owner: f.ownerStaffCode,
    risk: [...f.levels],
    region: f.regionCode,
    month: '',
  }
  orderDays.value = [f.orderFrom, f.orderTo]
  range.value = [f.orderFrom.slice(0, 7), f.orderTo.slice(0, 7)]
}
watch(
  () => route.query.ownerStaffCode,
  () => {
    currentFilters.value.owner = routeOwner()
  },
)
let request = 0
let activeRequest: AbortController | undefined
async function load(months: [string, string], cacheBypass = false) {
  const version = ++request
  activeRequest?.abort()
  const controller = new AbortController()
  activeRequest = controller
  if (months[0] !== range.value[0] || months[1] !== range.value[1])
    orderDays.value = monthDays(months)
  range.value = months
  loading.value = true
  error.value = ''
  data.value = null
  try {
    const result = await getPaymentRisk(
      {
        from: new Date(orderDays.value[0] + 'T00:00:00+08:00').toISOString(),
        to: new Date(orderDays.value[1] + 'T23:59:59.999+08:00').toISOString(),
        regionCode: scope.department.value || undefined,
        customerRegionCode: scope.customerRegion.value || undefined,
        ownerStaffCode:
          currentFilters.value.owner && currentFilters.value.owner !== unknownKey
            ? currentFilters.value.owner
            : undefined,
      },
      cacheBypass,
      controller.signal,
    )
    if (version === request) data.value = result
  } catch (cause) {
    if (version === request)
      error.value = cause instanceof Error ? cause.message : '回款风险数据读取失败'
  } finally {
    if (version === request) loading.value = false
  }
}
watch(
  () => [
    view.value,
    directory.value,
    scope.department.value,
    scope.customerRegion.value,
    route.query.ownerStaffCode,
  ],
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
.risk-dimension {
  margin-bottom: 12px;
}
.collections-title {
  margin: 0 0 10px;
  font-size: clamp(24px, 2.1vw, 32px);
  line-height: 1.3;
  color: var(--el-text-color-primary);
}
</style>
