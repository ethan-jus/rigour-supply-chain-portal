<template>
  <section class="collections">
    <form @submit.prevent="apply">
      <label>下单起日<input v-model="form.orderFrom" type="date" required :max="form.orderTo"></label>
      <label>下单止日<input v-model="form.orderTo" type="date" required :min="form.orderFrom"></label>
      <label>风险认定日<input v-model="form.recognizedOn" type="date" required :max="yesterday"></label>
      <label>回款统计至<input v-model="form.through" type="date" required :min="form.recognizedOn" :max="today"></label>
      <BiDepartmentFilters light />
      <el-button native-type="submit" type="primary" :loading="loading">查询</el-button>
    </form>
    <p>按认定日锁定高风险和严重风险订单。次日起按系统录入时间累计有效回款，扣除期间回款冲销。</p>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <template v-else>
      <div class="heading">
        <h3>{{ applied.recognizedOn }} 催收名单</h3>
        <el-radio-group v-model="level" size="small" aria-label="认定风险">
          <el-radio-button value="">全部</el-radio-button>
          <el-radio-button value="HIGH">高风险</el-radio-button>
          <el-radio-button value="SEVERE">严重风险</el-radio-button>
        </el-radio-group>
      </div>
      <p v-if="loading" role="status">正在读取认定名单和回款…</p>
      <template v-else>
        <div class="summary">
          <span>认定订单 <strong>{{ rows.length }} 笔</strong></span>
          <span>认定未收 <strong>{{ money(total.opening / 100) }} 元</strong></span>
          <span>截至 {{ applied.through }} 净回款 <strong>{{ money(total.net / 100) }} 元</strong></span>
        </div>
        <el-table :data="rows" row-key="orderId" empty-text="该条件下没有认定订单" stripe>
          <el-table-column prop="orderNo" label="订单编号" min-width="165" />
          <el-table-column prop="orderDay" label="下单日期" width="115" />
          <el-table-column prop="customerName" label="客户" min-width="165" />
          <el-table-column prop="regionName" label="认定部门" min-width="110" />
          <el-table-column prop="ownerName" label="认定业务员" min-width="100" />
          <el-table-column label="认定风险" width="100">
            <template #default="{ row }">{{ row.riskLevel === 'HIGH' ? '高风险' : '严重风险' }}</template>
          </el-table-column>
          <el-table-column label="认定未收（元）" align="right" min-width="140">
            <template #default="{ row }">{{ money(row.openingAmount) }}</template>
          </el-table-column>
          <el-table-column label="期间净回款（元）" align="right" min-width="155">
            <template #default="{ row }">{{ money(row.netAmount) }}</template>
          </el-table-column>
        </el-table>
      </template>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { getCollectionResults, type CollectionOrder } from '@/api/core/payment-risk'
import { useDashboardFilters } from '../department-filters'
import BiDepartmentFilters from './BiDepartmentFilters.vue'

const scope = useDashboardFilters()
const route = useRoute()
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
function previousDay(date: string) {
  return new Date(Date.parse(date + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10)
}
const yesterday = previousDay(today)
const recognizedOn = previousDay(today.slice(0, 8) + '01')
const form = reactive({ recognizedOn, through: today, orderFrom: recognizedOn.slice(0, 4) + '-01-01', orderTo: recognizedOn })
const applied = ref({ ...form })
const orders = ref<CollectionOrder[]>([])
const level = ref('')
const loading = ref(false)
const error = ref('')
const rows = computed(() => orders.value.filter(o => !level.value || o.riskLevel === level.value))
const total = computed(() => rows.value.reduce((sum, o) => ({
  opening: sum.opening + Math.round(Number(o.openingAmount) * 100),
  net: sum.net + Math.round(Number(o.netAmount) * 100),
}), { opening: 0, net: 0 }))
const fmt = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const money = (value: number) => fmt.format(value)
let active: AbortController | undefined
function apply() {
  applied.value = { ...form }
}
watch(() => [applied.value, scope?.department.value, scope?.customerRegion.value, route.query.ownerStaffCode], async () => {
  active?.abort()
  const controller = new AbortController()
  active = controller
  loading.value = true
  error.value = ''
  try {
    const result = await getCollectionResults({ ...applied.value, regionCode: scope?.department.value || undefined,
      customerRegionCode: scope?.customerRegion.value || undefined,
      ownerStaffCode: typeof route.query.ownerStaffCode === 'string' ? route.query.ownerStaffCode : undefined,
    }, controller.signal)
    if (!controller.signal.aborted) orders.value = result
  } catch (e) {
    if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : '催收名单读取失败'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}, { immediate: true })
onBeforeUnmount(() => active?.abort())
</script>
<style scoped>
.collections { padding: 20px; background: var(--el-bg-color); color: var(--el-text-color-primary); }
form, .heading, .summary { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; }
label { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
input { padding: 5px 8px; border: 1px solid var(--el-border-color); border-radius: 4px; color: inherit; }
p, .summary span { font-size: 13px; color: var(--el-text-color-secondary); }
.summary { margin: 12px 0 20px; }
.summary strong { font-size: 18px; color: var(--el-text-color-primary); font-variant-numeric: tabular-nums; }
</style>
