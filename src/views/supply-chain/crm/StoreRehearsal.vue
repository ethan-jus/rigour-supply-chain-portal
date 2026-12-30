<template>
  <section class="supply-page supply-page--business-main rehearsal">
    <p class="explain">按订单原销售地区和当前可见范围统计。金额与部门依据只汇总已提交、已完成的订单和有效回款。空白依据保留待核，不按现任部门补填。</p>
    <OrderStatisticsPanel title="西安交易预演 · 元" :brief="valid.length + ' 张有效订单'" :columns="6">
      <div class="order-summary">
        <div v-for="[name, value] in metrics" :key="name" class="order-summary__metric">
          <span class="order-summary__label">{{ name }}</span>
          <strong class="order-summary__value">{{ value }}</strong>
        </div>
      </div>
    </OrderStatisticsPanel>
    <div class="basis-grid">
      <div v-for="[title, values] in summaries" :key="title" class="basis">
        <strong>{{ title }}</strong>
        <div v-for="(total, basis) in values" :key="basis" class="basis-line">
          <span>{{ label(String(basis)) }} · {{ total.count }}</span>
          <span>{{ yuan(total.amount) }} 元</span>
        </div>
        <span v-if="!Object.keys(values).length">本次无记录</span>
      </div>
    </div>
    <div class="explain">发货单按原订单状态分列，有效单 {{ sum(valid, 'shipments') }} 笔，取消单 {{ sum(cancelled, 'shipments') }} 笔。
      草稿关联回款 {{ report.draftPayments }} 笔，退款 {{ sum(report.orders, 'refunds') }} 笔，
      当前企业可见的无单资金 {{ report.unallocatedFunds ?? '—' }} 笔（无法归入西安）。</div>
    <OrderRegisterFilterCard class="order-register-filter--compact" @search="page = 1" @reset="reset">
      <template #primary>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="status" aria-label="订单状态">
            <el-option label="全部订单" value="" />
            <el-option v-for="(count, key) in report.buckets" :key="key" :value="key" :label="(labels[key] || key) + ' · ' + count" />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="mapping" aria-label="归店结果">
            <el-option label="全部归店结果" value="" />
            <el-option v-for="key in mappings" :key="key" :value="key"
              :label="labels[key] + ' · ' + report.orders.filter(o => o.mapping === key).length" />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="group" aria-label="核对分组">
            <el-option label="全部核对分组" value="" />
            <el-option v-for="item in groups" :key="item.name" :value="item.name"
              :label="item.name + ' · ' + report.orders.filter(item.test).length + ' 张'" />
          </el-select>
        </div>
        <div class="list-filter-field">
          <el-input v-model.trim="term" clearable placeholder="订单号、回款号或编码" aria-label="追溯单据" />
        </div>
      </template>
    </OrderRegisterFilterCard>
    <el-table :data="rows" row-key="number" border max-height="43vh" empty-text="没有符合条件的订单">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="receipts">
            <div>原客户 ID {{ row.customerId || '—' }} · 订单时间 {{ sourceTime(row.at) }} · 关联资金 {{ row.funds ?? '—' }} 笔 · 有效退款 {{ yuan(row.refunded) }} 元</div>
            <div v-if="effective(row as StoreOrder)">
              按可见回款扣除退款核算，实收差额 {{ yuan(row.paidDelta) }} 元，未收差额 {{ yuan(row.unpaidDelta) }} 元。缺少权限或凭据请另核。
            </div>
            <div v-for="p in (row as StoreOrder).payments" :key="p.number">
              回款 {{ p.number }} · {{ label(p.status) }} · {{ yuan(p.amount) }} 元 ·
              {{ p.hasDepartment ? '有责任部门' : '部门待核' }} · BI {{ label(p.biBasis) }}
              <el-tag v-if="p.discrepancy" type="warning">金额或归属待核</el-tag>
            </div>
            <div v-if="!row.payments.length">无可见关联回款</div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="订单号 / 状态" min-width="175">
        <template #default="{ row }">
          <strong>{{ row.number }}</strong><br />{{ label(row.bucket) }}
          <el-tag v-if="row.discrepancy" type="warning" size="small">需对账</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="历史 / 现用编码" min-width="158">
        <template #default="{ row }">{{ row.historicalCode || '—' }}<br />{{ row.currentCode || '—' }}
          <el-tag v-if="row.changedCode" type="warning" size="small">编码变化</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="归店核对" min-width="136">
        <template #default="{ row }">{{ label(row.mapping) }}<br />{{ row.storeId || '' }}
          <el-tag v-if="row.multipleSources" type="warning" size="small">多来源主体</el-tag>
        </template>
      </el-table-column>
      <el-table-column v-for="metric in amounts" :key="metric.field" :label="metric.name" width="110" align="right">
        <template #default="{ row }">{{ yuan(row[metric.field]) }}</template>
      </el-table-column>
      <el-table-column label="台账 / BI 部门依据" min-width="152">
        <template #default="{ row }">{{ label(row.department) }}<br />{{ label(row.biBasis) }}</template>
      </el-table-column>
      <el-table-column label="回款 / 发货 / 退款" min-width="145" align="right">
        <template #default="{ row }">{{ row.payments.length }} / {{ row.shipments ?? '—' }} / {{ row.refunds ?? '—' }}</template>
      </el-table-column>
    </el-table>
    <ListTableFooter>
      <CompactPagination v-model:current-page="page" v-model:page-size="size" :total="filtered.length"
        :page-sizes="[20, 50, 100]" @size-change="page = 1" />
    </ListTableFooter>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import OrderStatisticsPanel from '@/components/supply/OrderStatisticsPanel.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import { effective, received, sourceTime, yuan, type StoreOrder, type StoreRehearsal } from '@/api/core/crm-source-link'

const props = defineProps<{ report: StoreRehearsal }>()
const labels: Record<string, string> = {
  COMPLETED: '已完成', SUBMITTED: '已提交', CANCELLED: '已取消', DRAFT: '草稿', DELETED: '已删除',
  SOFT_DELETED: '软删除', UNIQUE: '已唯一归店', PENDING: '待核', SPLIT: '多来源拆店', EXCLUDED: '缺证排除',
  REGISTER: '登记部门', FROZEN: '冻结快照', PUBLISHED_CITY: '原城市归属', ASSIGNMENT: '历史任职',
  PAYMENT: '回款责任部门', REVIEW: '待核', MISSING: '缺少依据', RECEIVED: '已收款', CHECKED: '已确认',
}
const label = (key: string | null) => key ? labels[key] || key : '—'
const mappings = ['UNIQUE','PENDING','SPLIT','EXCLUDED']
const amounts = [{ name: '应收', field: 'payable' }, { name: '实收', field: 'paid' }, { name: '未收', field: 'unpaid' }]
const groups: { name: string; test: (o: StoreOrder) => boolean }[] = [
  { name: '多来源主体', test: o => o.multipleSources },
  { name: '历史编码变化', test: o => o.changedCode },
  { name: 'BI 订单部门待核', test: o => o.biBasis === 'REVIEW' },
  { name: '含 BI 回款待核', test: o => o.payments.some(p => p.biBasis === 'REVIEW') },
  { name: '金额或归属差异', test: o => o.discrepancy },
]
const summaries = computed(() => [
  ['订单台账', props.report.ledgerOrders], ['BI 订单', props.report.biOrders],
  ['回款台账', props.report.ledgerPayments], ['BI 回款', props.report.biPayments],
] as const)
const valid = computed(() => props.report.orders.filter(effective))
const cancelled = computed(() => props.report.orders.filter(o => o.bucket === 'CANCELLED'))
function sum(rows: StoreOrder[], field: 'shipments' | 'refunds') {
  return rows.some(o => o[field] == null) ? '—' : rows.reduce((total, o) => total + (o[field] ?? 0), 0)
}
const metrics = computed(() => [
  ['有效 / 全部订单', valid.value.length + ' / ' + props.report.orders.length],
  ['有效回款', valid.value.reduce((n, o) => n + o.payments.filter(received).length, 0) + ' 笔'],
  ['应收', yuan(props.report.payable)], ['实收', yuan(props.report.paid)], ['未收', yuan(props.report.unpaid)],
  ['需核对订单', props.report.discrepancies + ' 张'],
] as const)
const status = ref(''), mapping = ref(''), group = ref(''), term = ref(''), page = ref(1), size = ref(20)
watch([status, mapping, group, term], () => { page.value = 1 })
function reset() { status.value = mapping.value = group.value = term.value = ''; page.value = 1 }
const filtered = computed(() => {
  const selected = groups.find(g => g.name === group.value)
  return props.report.orders.filter(o => (!status.value || status.value === o.bucket)
    && (!mapping.value || mapping.value === o.mapping) && (!selected || selected.test(o))
    && (!term.value || [o.number, o.historicalCode, o.currentCode, ...o.payments.map(p => p.number)]
      .some(value => value?.includes(term.value))))
})
const rows = computed(() => filtered.value.slice((page.value - 1) * size.value, page.value * size.value))
</script>

<style scoped>
.rehearsal { gap: 10px; min-height: 0; height: auto; }
.explain { margin: 0; color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.6; }
.basis-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; }
.basis { padding: 10px 12px; border: 1px solid var(--el-border-color-lighter); border-radius: 6px; font-size: 13px; }
.basis-line { display: flex; justify-content: space-between; gap: 8px; margin-top: 4px; font-variant-numeric: tabular-nums; }
.receipts { display: grid; gap: 6px; padding: 2px 24px; font-size: 13px; overflow-wrap: anywhere; }
</style>
