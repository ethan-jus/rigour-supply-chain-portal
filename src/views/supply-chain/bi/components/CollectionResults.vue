<template>
  <main class="collections">
    <CollectionFilters
      :applied="applied"
      :defaults="defaults"
      :grades="grades"
      :loading="loading"
      @query="runQuery"
      :owners="owners"
    />
    <el-alert v-if="error" type="error" :closable="false">
      {{ error }} <el-button link type="primary" @click="load">重试</el-button>
    </el-alert>
    <p v-else-if="loading" class="loading" role="status">正在读取认定名单和期间回款…</p>
    <template v-else>
      <section class="summary-panel" aria-label="催收成效概览">
        <header class="panel-heading">
          <h2>{{ applied.recognizedOn }} 认定名单</h2>
          <span class="date-note">{{ period }}</span>
          <span v-if="productDrill" class="date-note"
            >商品下钻仅用于当前风险，此处按整单认定。</span
          >
          <el-button link type="primary" class="roster-link" @click="openList('roster')"
            >查看催收名单（{{ rows.length }}）</el-button
          >
        </header>
        <div v-if="conditions.length" class="conditions" aria-label="已生效筛选">
          <el-tag v-for="condition in conditions" :key="condition" size="small" effect="plain">{{
            condition
          }}</el-tag>
        </div>
        <dl class="metrics">
          <div>
            <dt>认定未收</dt>
            <dd>{{ amount(total.opening / 100) }} <small>元</small></dd>
          </div>
          <div>
            <dt>认定订单</dt>
            <dd>{{ total.count }} <small>笔</small></dd>
          </div>
          <div class="featured">
            <dt>期间净回款</dt>
            <dd>{{ amount(total.net / 100) }} <small>元</small></dd>
          </div>
          <div>
            <dt>回收率</dt>
            <dd>{{ percent(total.net, total.opening) }}</dd>
          </div>
        </dl>
        <div class="breakdown">
          <div v-for="part in parts" :key="part.key" class="risk-line">
            <strong
              ><i :style="{ background: part.color }" />{{ part.label }} ·
              {{ part.count }} 笔</strong
            >
            <span
              >认定未收 <b>{{ amount(part.opening / 100) }}</b> 元</span
            >
            <span
              >净回款 <b>{{ amount(part.net / 100) }}</b> 元</span
            >
          </div>
        </div>
      </section>

      <div class="report-panels">
        <section class="panel composition">
          <h2>认定未收金额构成</h2>
          <div v-if="total.opening" class="composition-body">
            <div class="donut" aria-hidden="true">
              <EchartsChart :option="chart" height="100%" />
              <strong>认定未收</strong>
            </div>
            <dl class="legend">
              <div v-for="part in parts" :key="part.key">
                <dt>
                  <i :style="{ background: part.color }" />{{ part.label }}
                  <b>{{ percent(part.opening, total.opening) }}</b>
                </dt>
                <dd>{{ amount(part.opening / 100) }} 元</dd>
              </div>
            </dl>
          </div>
          <div v-else class="empty">该条件下没有认定未收金额</div>
        </section>
        <section class="panel sources">
          <header class="panel-heading">
            <h2>回款来源</h2>
            <el-button
              v-if="sources.length > previewLimit"
              link
              type="primary"
              @click="openList('sources')"
              >查看全部 {{ sources.length }} 笔</el-button
            >
          </header>
          <div class="table-scroll">
            <table class="source-table">
              <thead>
                <tr>
                  <th>订单编号</th>
                  <th>最近回款录入</th>
                  <th class="numeric">认定未收（元）</th>
                  <th class="numeric">净回款（元）</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in sources.slice(0, previewLimit)" :key="row.orderId">
                  <td>{{ row.orderNo }}</td>
                  <td :title="displayDateTime(row.lastReceiptEnteredAt)">{{ receiptDay(row) }}</td>
                  <td class="numeric">{{ amount(row.openingAmount) }}</td>
                  <td class="numeric">{{ amount(row.netAmount) }}</td>
                  <td>
                    <el-button link type="primary" @click="showOrder(row)">查看订单</el-button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div v-if="!sources.length" class="empty">所选期间没有回款录入或冲销记录</div>
          <p class="source-note">按订单汇总有效回款，扣除期间冲销。多笔回款显示最近录入日。</p>
        </section>
      </div>
    </template>

    <el-drawer
      v-model="listVisible"
      :title="listKind === 'roster' ? '催收名单' : '全部回款来源'"
      size="min(1100px, 95vw)"
      append-to-body
      destroy-on-close
    >
      <p class="drawer-note">{{ applied.recognizedOn }} 认定 · {{ period }}</p>
      <el-table :data="pageRows" row-key="orderId" empty-text="该条件下没有订单" stripe>
        <el-table-column label="订单编号" min-width="155"
          ><template #default="{ row }"
            ><el-button link type="primary" @click="showOrder(row as CollectionOrder)">{{
              row.orderNo
            }}</el-button></template
          ></el-table-column
        >
        <el-table-column prop="orderDay" label="下单日期" width="112" />
        <el-table-column prop="customerName" label="客户" min-width="140" show-overflow-tooltip />
        <el-table-column prop="regionName" label="认定部门" min-width="100" />
        <el-table-column prop="ownerName" label="认定业务员" width="105" />
        <el-table-column label="认定风险" width="88"
          ><template #default="{ row }">{{
            riskName(row as CollectionOrder)
          }}</template></el-table-column
        >
        <el-table-column label="认定未收（元）" align="right" min-width="130"
          ><template #default="{ row }">{{ amount(row.openingAmount) }}</template></el-table-column
        >
        <el-table-column label="净回款（元）" align="right" min-width="120"
          ><template #default="{ row }">{{ amount(row.netAmount) }}</template></el-table-column
        >
        <el-table-column v-if="listKind === 'sources'" label="最近回款录入" min-width="125"
          ><template #default="{ row }">{{
            receiptDay(row as CollectionOrder)
          }}</template></el-table-column
        >
      </el-table>
      <ListTableFooter v-if="listRows.length > 0"
        ><CompactPagination
          v-model:current-page="page"
          v-model:page-size="pageSize"
          :total="listRows.length"
          @size-change="page = 1"
      /></ListTableFooter>
    </el-drawer>
    <el-dialog v-model="orderVisible" title="订单催收明细" width="min(530px, 94vw)" append-to-body>
      <template v-if="selected">
        <h3 class="order-number">{{ selected.orderNo }}</h3>
        <dl class="order-fields">
          <dt>客户</dt>
          <dd>{{ selected.customerName || '—' }}</dd>
          <dt>下单日期</dt>
          <dd>{{ selected.orderDay }}</dd>
          <dt>认定部门 / 业务员</dt>
          <dd>{{ selected.regionName || '—' }} / {{ selected.ownerName || '—' }}</dd>
          <dt>风险认定日 / 等级</dt>
          <dd>{{ applied.recognizedOn }} / {{ riskName(selected) }}</dd>
          <dt>认定未收</dt>
          <dd>{{ amount(selected.openingAmount) }} 元</dd>
          <dt>期间净回款</dt>
          <dd>{{ amount(selected.netAmount) }} 元</dd>
          <dt>回款录入日期</dt>
          <dd>{{ applied.receiptFrom }} 至 {{ applied.through }}</dd>
          <dt>最近回款录入时间</dt>
          <dd>{{ displayDateTime(selected.lastReceiptEnteredAt) }}</dd>
        </dl>
      </template>
      <template #footer
        ><el-button @click="orderVisible = false">关闭</el-button>
        <el-button v-if="canReadOrders" type="primary" @click="openRegister"
          >查看订单详情</el-button
        >
      </template>
    </el-dialog>
    <OrderRegisterDetailDrawer
      v-if="registerVisible && selected && canReadOrders"
      v-model="registerVisible"
      :order-id="selected.orderId"
    />
  </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getCollectionResults, type CollectionOrder } from '@/api/core/payment-risk'
import type { SupplyDashboardFilterOption } from '@/api/core/bi'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
import { businessDate, displayDateTime } from '@/utils/business-date'
import OrderRegisterDetailDrawer from '../../order/components/OrderRegisterDetailDrawer.vue'
import {
  amount,
  collectionTotals,
  defaultCollectionFilter,
  percent,
  type CollectionFilter,
} from '../collection-report'
import type { RiskGrade } from '../payment-risk-model'
import { useDashboardFilters } from '../department-filters'
import CollectionFilters from './CollectionFilters.vue'
import EchartsChart from './EchartsChart.vue'

const props = defineProps<{
  productDrill?: boolean
  grades: RiskGrade[]
  owners: SupplyDashboardFilterOption[]
  initial?: Partial<CollectionFilter>
}>()
const emit = defineEmits<{ applied: [value: CollectionFilter] }>()
const gradeName = (key: string) => props.grades.find((g) => g.key === key)?.name || key
const scope = useDashboardFilters()
const route = useRoute()
const router = useRouter()
const defaults = computed(() =>
  defaultCollectionFilter(new Date(), scope?.options.value?.defaultDepartmentCode || ''),
)
const routeOwner = computed(() =>
  typeof route.query.ownerStaffCode === 'string' ? route.query.ownerStaffCode : '',
)
const applied = ref({
  ...defaults.value,
  ...props.initial,
  regionCode: props.initial?.regionCode ?? scope?.department.value ?? '',
  customerRegionCode: scope?.customerRegion.value || '',
  ownerStaffCode: props.initial?.ownerStaffCode ?? routeOwner.value,
})

const conditions = computed(() => {
  const { regionCode, customerRegionCode, ownerStaffCode, levels } = applied.value
  const directory = scope?.options.value
  return [
    regionCode &&
      '销售部门 · ' +
        (directory?.departments.find((d) => d.code === regionCode)?.name || regionCode),
    customerRegionCode &&
      '客户地区 · ' +
        (directory?.customerRegions.find((d) => d.code === customerRegionCode)?.name ||
          customerRegionCode),
    ownerStaffCode &&
      '业务员 · ' +
        (props.owners.find((o) => o.optionValue === ownerStaffCode)?.optionLabel || ownerStaffCode),
    levels.length > 0 && '认定风险 · ' + levels.map(gradeName).join('、'),
  ].filter((value): value is string => typeof value === 'string' && !!value)
})

const orders = ref<CollectionOrder[]>([])
const loading = ref(true)
const error = ref('')
let active: AbortController | undefined
async function load() {
  active?.abort()
  const controller = new AbortController()
  active = controller
  loading.value = true
  error.value = ''
  try {
    const {
      recognizedOn,
      receiptFrom,
      through,
      orderFrom,
      orderTo,
      regionCode,
      customerRegionCode,
      ownerStaffCode,
    } = applied.value
    const result = await getCollectionResults(
      {
        recognizedOn,
        receiptFrom,
        through,
        orderFrom,
        orderTo,
        regionCode: regionCode || undefined,
        customerRegionCode: customerRegionCode || undefined,
        ownerStaffCode: ownerStaffCode || undefined,
      },
      controller.signal,
    )
    if (!controller.signal.aborted) orders.value = result
  } catch (cause) {
    if (!controller.signal.aborted)
      error.value = cause instanceof Error ? cause.message : '催收名单读取失败'
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
function runQuery(next: CollectionFilter) {
  applied.value = { ...next }
  emit('applied', applied.value)
  if (
    next.regionCode !== scope?.department.value ||
    next.customerRegionCode !== scope?.customerRegion.value ||
    next.ownerStaffCode !== routeOwner.value
  ) {
    void router.replace({
      query: {
        ...route.query,
        regionCode: next.regionCode,
        customerRegionCode: next.customerRegionCode || undefined,
        ownerStaffCode: next.ownerStaffCode || undefined,
      },
    })
  }
  void load()
}
watch(
  () =>
    [scope?.department.value || '', scope?.customerRegion.value || '', routeOwner.value] as const,
  ([regionCode, customerRegionCode, ownerStaffCode]) => {
    const a = applied.value
    if (
      regionCode === a.regionCode &&
      customerRegionCode === a.customerRegionCode &&
      ownerStaffCode === a.ownerStaffCode
    )
      return
    applied.value = { ...a, regionCode, customerRegionCode, ownerStaffCode }
    void load()
  },
)
void load()
onBeforeUnmount(() => active?.abort())

const rows = computed(() =>
  orders.value.filter(
    (row) => !applied.value.levels.length || applied.value.levels.includes(row.riskLevel),
  ),
)
const total = computed(() => collectionTotals(rows.value))
const parts = computed(() =>
  props.grades
    .filter(
      (g) =>
        (!applied.value.levels.length || applied.value.levels.includes(g.key)) &&
        (g.enabled || rows.value.some((row) => row.riskLevel === g.key)),
    )
    .map((g) => ({
      key: g.key,
      label: g.name,
      color: g.color,
      ...collectionTotals(rows.value.filter((row) => row.riskLevel === g.key)),
    })),
)
const chart = computed(() => ({
  animation: false,
  series: [
    {
      type: 'pie',
      radius: ['51%', '88%'],
      silent: true,
      labelLine: { show: false },
      label: { position: 'inside', color: '#233751', fontWeight: 600 },
      data: parts.value
        .filter((p) => p.opening > 0)
        .map((p) => ({
          name: p.label,
          value: p.opening,
          itemStyle: { color: p.color, borderColor: '#fff', borderWidth: 1 },
          label: {
            show: p.opening / total.value.opening >= 0.15,
            formatter: percent(p.opening, total.value.opening),
          },
        })),
    },
  ],
}))
const period = computed(
  () => '回款录入 ' + applied.value.receiptFrom + ' 至 ' + applied.value.through,
)
const sources = computed(() =>
  rows.value
    .filter((row) => row.activityCount > 0)
    .sort(
      (a, b) =>
        (b.lastReceiptEnteredAt || '').localeCompare(a.lastReceiptEnteredAt || '') ||
        a.orderNo.localeCompare(b.orderNo),
    ),
)
const receiptDay = (row: CollectionOrder) =>
  row.lastReceiptEnteredAt ? businessDate(row.lastReceiptEnteredAt) : '仅冲销'
const riskName = (row: CollectionOrder) => gradeName(row.riskLevel)
const previewLimit = 6
const listKind = ref<'roster' | 'sources'>('roster')
const listVisible = ref(false)
const page = ref(1)
const pageSize = ref(20)
const listRows = computed(() => (listKind.value === 'roster' ? rows.value : sources.value))
const pageRows = computed(() =>
  listRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value),
)
function openList(kind: typeof listKind.value) {
  listKind.value = kind
  page.value = 1
  listVisible.value = true
}
const { can } = useSupplyPermissions()
const canReadOrders = computed(() => can('order:register-orders:read'))
const selected = ref<CollectionOrder>()
const orderVisible = ref(false)
const registerVisible = ref(false)
function showOrder(row: CollectionOrder) {
  selected.value = row
  orderVisible.value = true
}
function openRegister() {
  orderVisible.value = false
  registerVisible.value = true
}
</script>

<style scoped lang="scss" src="./collection-results.scss"></style>
