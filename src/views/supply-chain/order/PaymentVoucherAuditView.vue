<template>
  <section class="voucher-audit-view">
    <div class="audit-page">
      <header class="audit-header">
        <div>
          <h1>回款凭证核查</h1>
          <p>核对付款凭证与关联回款，排查重复计入和金额差异。</p>
        </div>
        <div class="header-actions">
          <el-button @click="router.push({ name: 'SupplyOrderSalesPayments' })"
            >返回订单回款</el-button
          ><el-button type="primary" :loading="loading" @click="scan">重新扫描</el-button>
        </div>
      </header>
      <div class="scan-status">
        <span v-if="data"
          >已扫描 {{ data.paymentsScanned }} 条回款 · {{ data.paymentsWithEvidence }} 条有附件 ·
          {{ displayDateTime(data.scannedAt) }}</span
        ><span v-else>扫描当前权限内全部月份的回款凭证</span>
        <el-popover placement="bottom-end" :width="360" trigger="click"
          ><template #reference><el-button link type="primary">核查口径</el-button></template>
          <p>
            按完整交易单号与相同原图核查。金额相符的合并支付、金额差额不超过5元以及人工确认正常的核查组归入正常。
          </p>
          <p>
            日期、城市、客户和业务员只筛选核查组，关联金额包含跨月回款。无单号、未识别或裁剪改图的凭证可能无法查全。
          </p>
          <p>
            金额统计覆盖筛选结果全部页，按有效回款去重。问题金额仅计超出凭证且大于5元的部分；重叠线索按较大超额去重。不确定的回款不计入正确金额。凭证付款时间只取原图可确认的时间。
          </p>
          <p>风险提示须结合原始凭证核实，不直接认定违规。</p></el-popover
        >
      </div>
      <el-alert v-if="error" :title="error" type="error" :closable="false" />
      <div v-if="data" class="summary">
        <button
          v-for="item in summaryItems"
          :key="item.status"
          :aria-pressed="filters.status === item.status"
          :class="['metric', item.tone, { active: filters.status === item.status }]"
          @click="selectStatus(item.status)"
        >
          <span>{{ item.label }}</span
          ><strong>{{ item.count }} <small>组</small></strong>
        </button>
      </div>
      <div v-if="data" class="amount-summary">
        <div class="metric metric--total">
          <span>涉及回款总额</span><strong>{{ moneyText(amountSummary.total) }}</strong>
        </div>
        <div class="metric metric--risk">
          <span>问题金额</span><strong>{{ moneyText(amountSummary.problem) }}</strong>
        </div>
        <div class="metric metric--balanced">
          <span>正确金额</span><strong>{{ moneyText(amountSummary.correct) }}</strong>
        </div>
      </div>
      <div class="result-panel">
        <el-form class="filters" label-position="top" @submit.prevent>
          <div class="filter-row">
            <el-form-item label="核查状态"
              ><el-select
                v-model="filters.status"
                aria-label="核查状态"
                placeholder="全部状态"
                @change="filters.result = ''"
                ><el-option label="异常和待核查" value="ATTENTION" /><el-option
                  label="正常"
                  value="NORMAL" /><el-option label="待核查" value="PENDING" /><el-option
                  label="已确认异常"
                  value="CONFIRMED_DUPLICATE" /><el-option label="全部状态" value="" /></el-select
            ></el-form-item>
            <el-form-item label="核查类型"
              ><el-select v-model="filters.result" aria-label="核查类型" placeholder="全部类型"
                ><el-option label="全部类型" value="" /><el-option
                  v-for="(label, code) in availableResultLabels"
                  :key="code"
                  :label="label"
                  :value="code" /></el-select
            ></el-form-item>
            <el-form-item label="单号搜索" class="filter-keyword"
              ><el-input
                v-model="filters.keyword"
                clearable
                placeholder="交易单号 / 订单号 / 收款编号"
            /></el-form-item>
            <el-form-item label="城市"
              ><el-select
                v-model="filters.city"
                aria-label="城市"
                filterable
                clearable
                placeholder="全部城市"
                ><el-option
                  v-for="city in cityOptions"
                  :key="city"
                  :label="city"
                  :value="city" /></el-select
            ></el-form-item>
            <el-form-item label="业务员"
              ><el-input v-model="filters.salesperson" clearable placeholder="输入业务员"
            /></el-form-item>
            <el-form-item label="客户"
              ><el-input v-model="filters.customer" clearable placeholder="输入客户名称"
            /></el-form-item>
          </div>
          <div class="filter-row">
            <el-form-item label="凭证付款时间" class="filter-wide"
              ><el-date-picker
                v-model="filters.voucherDates"
                type="daterange"
                value-format="YYYY-MM-DD"
                start-placeholder="付款开始日期"
                end-placeholder="付款结束日期"
                @change="filters.voucherDates ||= []"
            /></el-form-item>
            <el-form-item label="回款日期" class="filter-wide"
              ><el-date-picker
                v-model="filters.dates"
                type="daterange"
                value-format="YYYY-MM-DD"
                start-placeholder="回款开始日期"
                end-placeholder="回款结束日期"
                @change="filters.dates ||= []"
            /></el-form-item>
            <el-form-item label="人工核查状态"
              ><el-select
                v-model="filters.review"
                aria-label="人工核查状态"
                placeholder="全部处理状态"
                ><el-option label="全部处理状态" value="" /><el-option
                  label="未核查 / 需复核"
                  value="PENDING" /><el-option label="数据变化需复核" value="STALE" /></el-select
            ></el-form-item>
            <el-form-item class="filter-actions"
              ><el-button plain @click="reset">重置</el-button></el-form-item
            >
          </div>
        </el-form>
        <div class="result-heading">
          <strong
            >核查明细 <span>{{ filtered.length }} 组</span></strong
          ><span>金额统计随筛选更新</span>
        </div>
        <el-table
          ref="auditTable"
          v-loading="loading"
          :data="pageRows"
          stripe
          :max-height="640"
          row-key="key"
          @row-dblclick="openGroup"
          @sort-change="changeSort"
        >
          <el-table-column label="核查类型" width="140"
            ><template #default="{ row }"
              ><el-tag
                :type="
                  isAuditNormal(row as AuditGroup)
                    ? 'success'
                    : ['EXCESS', 'CONFLICT', 'CONFIRMED_DUPLICATE'].includes(row.result)
                      ? 'danger'
                      : 'warning'
                "
                >{{ auditResultLabels[row.result] }}</el-tag
              ></template
            ></el-table-column
          >
          <el-table-column label="交易单号 / 核查对象" width="265"
            ><template #default="{ row }"
              ><el-button link type="primary" @click="openGroup(row as AuditGroup)">{{
                row.transactionNo ||
                (row.kind === 'IMAGE' ? '同图关联回款' : row.payments[0]?.paymentNo)
              }}</el-button></template
            ></el-table-column
          >
          <el-table-column
            label="凭证付款时间"
            prop="voucherPaidTime"
            sortable="custom"
            width="175"
          >
            <template #default="{ row }"
              ><div
                v-for="time in auditPaidTimes(row as AuditGroup)"
                :key="time"
                class="aligned-line"
              >
                {{ time }}
              </div></template
            >
          </el-table-column>
          <el-table-column label="关联订单号" width="180">
            <template #default="{ row }"
              ><div
                v-for="order in auditOrders(row as AuditGroup)"
                :key="order.orderId"
                class="aligned-line"
              >
                {{ order.orderNo }}
              </div></template
            >
          </el-table-column>
          <el-table-column label="城市" width="100">
            <template #default="{ row }"
              ><div
                v-for="order in auditOrders(row as AuditGroup)"
                :key="order.orderId"
                class="aligned-line"
              >
                {{ order.city }}
              </div></template
            >
          </el-table-column>
          <el-table-column label="业务员" width="100">
            <template #default="{ row }"
              ><div
                v-for="order in auditOrders(row as AuditGroup)"
                :key="order.orderId"
                class="aligned-line"
              >
                {{ order.salesperson }}
              </div></template
            >
          </el-table-column>
          <el-table-column label="凭证付款金额" width="125" align="right"
            ><template #default="{ row }">{{
              amount(row.voucherAmount)
            }}</template></el-table-column
          >
          <el-table-column label="已明确计入" width="125" align="right"
            ><template #default="{ row }"
              >{{ moneyText(row.allocatedAmount)
              }}<small v-if="row.unresolvedPayments"
                >另 {{ row.unresolvedPayments }} 笔待分配</small
              ></template
            ></el-table-column
          >
          <el-table-column label="超出金额" width="115" align="right"
            ><template #default="{ row }"
              ><strong
                :class="{ danger: row.excessAmount > 5 && !isAuditNormal(row as AuditGroup) }"
                >{{ amount(row.excessAmount) }}</strong
              ></template
            ></el-table-column
          >
          <el-table-column label="回款 / 订单" width="110" align="center"
            ><template #default="{ row }"
              >{{ row.payments.length }} /
              {{ new Set(row.payments.map((p: AuditPayment) => p.orderId)).size }}</template
            ></el-table-column
          >
          <el-table-column label="核查原因" min-width="210" show-overflow-tooltip
            ><template #default="{ row }">{{ row.reasons.join('；') }}</template></el-table-column
          >
          <el-table-column label="人工结论" width="145"
            ><template #default="{ row }">{{
              row.reviewStale
                ? '数据已变化，需复核'
                : auditConclusionLabels[row.reviews[0]?.conclusion] || '未核查'
            }}</template></el-table-column
          >
          <el-table-column label="操作" fixed="right" width="95"
            ><template #default="{ row }"
              ><el-button link type="primary" @click="openGroup(row as AuditGroup)"
                >查看证据</el-button
              ></template
            ></el-table-column
          >
        </el-table>
        <el-pagination
          v-model:current-page="page"
          :page-size="30"
          :total="filtered.length"
          layout="total, prev, pager, next"
          class="pagination"
        />
      </div>
    </div>
    <el-dialog
      v-model="detailVisible"
      title="核查证据与处理记录"
      width="min(1400px, 96vw)"
      append-to-body
    >
      <template v-if="selected">
        <h3>
          {{
            selected.transactionNo ||
            (selected.kind === 'IMAGE' ? '同图关联回款' : auditResultLabels[selected.result])
          }}
        </h3>
        <p>
          {{ auditResultLabels[selected.result] }} · 凭证付款 {{ amount(selected.voucherAmount) }} ·
          已明确计入 {{ moneyText(selected.allocatedAmount) }} · 超出
          {{ amount(selected.excessAmount) }}
        </p>
        <el-alert
          :closable="false"
          :type="isAuditNormal(selected) ? 'success' : 'warning'"
          :title="selected.reasons.join('；')"
        />
        <el-table :data="selected.payments" max-height="300" class="detail-table">
          <el-table-column prop="paymentNo" label="收款编号" min-width="200" /><el-table-column
            prop="orderNo"
            label="订单号"
            min-width="160"
          />
          <el-table-column prop="customer" label="客户" min-width="160" /><el-table-column
            prop="salesperson"
            label="业务员"
            width="95"
          />
          <el-table-column label="本笔回款" width="115"
            ><template #default="{ row }">{{ moneyText(row.amount) }}</template></el-table-column
          >
          <el-table-column label="系统回款时间" width="175"
            ><template #default="{ row }">{{
              displayDateTime(row.time)
            }}</template></el-table-column
          >
          <el-table-column label="计入状态" width="120"
            ><template #default="{ row }">{{
              row.excluded ? '排除（仅追溯）' : '有效回款'
            }}</template></el-table-column
          >
          <el-table-column label="付款凭证" width="120"
            ><template #default="{ row }"
              ><el-button link type="primary" @click="showImages(row as AuditPayment)"
                >查看 {{ row.attachmentKeys.length }} 张</el-button
              ></template
            ></el-table-column
          >
        </el-table>
        <div v-if="imagePayment" v-loading="imageLoading" class="images">
          <b>{{ imagePayment }} 的付款凭证</b>
          <p v-if="imageError" class="danger">{{ imageError }}</p>
          <div v-for="im in images" :key="im.voucherKey" class="image-item">
            <el-image
              v-if="im.url"
              :src="im.url"
              :preview-src-list="images.flatMap((x) => (x.url ? [x.url] : []))"
              preview-teleported
              fit="contain"
              style="width: 90px; height: 110px"
            />
            <div>
              {{ amount(im.voucherAmount) }}<br />{{ im.transactionNo || '无确认单号' }}<br /><span
                v-if="im.paidTime"
                >{{ displayVoucherPaidTime(im) }}<br /></span
              ><small>{{ im.evidenceNote }}</small>
            </div>
          </div>
          <p v-if="!imageLoading && !images.length && !imageError">
            尚无逐图识别信息。请从回款列表原附件核对。
          </p>
        </div>
        <el-alert
          v-if="selected.reviewStale"
          type="warning"
          :closable="false"
          title="上次处理后，关联回款或凭证已变化，请重新核查。"
        />
        <div v-if="canReview" class="review-form">
          <el-select v-model="conclusion" placeholder="选择人工核查结论" style="width: 210px"
            ><el-option
              v-for="(label, code) in reviewChoices"
              :key="code"
              :label="label"
              :value="code" /></el-select
          ><el-input
            v-model="note"
            type="textarea"
            :rows="2"
            maxlength="1000"
            show-word-limit
            placeholder="填写核对依据和处理说明（必填）"
          /><el-button
            type="primary"
            :loading="saving"
            :disabled="!conclusion || !note.trim() || loading"
            @click="saveReview"
            >保存核查结论</el-button
          ><small>只保存核查记录，不修改回款金额、日期、归属或状态。</small>
        </div>
        <h4>处理历史</h4>
        <el-empty v-if="!selected.reviews.length" description="尚未人工核查" :image-size="45" />
        <div v-for="r in selected.reviews" :key="r.id" class="history">
          <b>{{ auditConclusionLabels[r.conclusion] }}</b> · {{ displayDateTime(r.time) }} · 处理人
          {{ auditActorLabel(r.actor) }}
          <p>{{ r.note }}</p>
        </div>
      </template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, onDeactivated, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, type TableInstance } from 'element-plus'
import {
  scanPaymentVouchers,
  reviewPaymentVouchers,
  type VoucherAuditScan,
  type AuditGroup,
  type AuditPayment,
} from '@/api/core/payment-voucher-audit'
import {
  getPaymentVoucherTransactions,
  type PaymentVoucherTransaction,
} from '@/api/core/order-register'
import {
  auditResultLabels,
  auditConclusionLabels,
  filterAuditGroups,
  isAuditNormal,
  applyAuditReview,
  auditAmounts,
  auditOrders,
  auditPaidTimes,
  sortAuditGroups,
  type AuditPaidTimeSortOrder,
} from '@/utils/payment-voucher-audit'
import { moneyText } from '@/utils/order-register-status'
import { displayDateTime } from '@/utils/business-date'
import { displayVoucherPaidTime } from '@/utils/payment-voucher-rows'
import { auditActorLabel } from '@/utils/audit-actor'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
const router = useRouter()
const { can } = useSupplyPermissions(),
  canReview = computed(() => can('order:payment:check'))
const data = ref<VoucherAuditScan | null>(null),
  loading = ref(false),
  error = ref(''),
  page = ref(1)
const filters = reactive({
  status: 'ATTENTION',
  result: '',
  keyword: '',
  salesperson: '',
  customer: '',
  city: '',
  voucherDates: [] as string[],
  dates: [] as string[],
  review: '',
})
const filtered = computed(() => filterAuditGroups(data.value?.groups || [], filters))
const cityOptions = computed(() =>
  [
    ...new Set(
      (data.value?.groups || []).flatMap((g) =>
        g.payments.map((p) => p.city?.trim()).filter((city): city is string => !!city),
      ),
    ),
  ].sort((a, b) => a.localeCompare(b, 'zh-CN')),
)
const auditTable = ref<TableInstance>()
const sortOrder = ref<AuditPaidTimeSortOrder>(null)
const sorted = computed(() => sortAuditGroups(filtered.value, sortOrder.value))
const amountSummary = computed(() => auditAmounts(filtered.value, data.value?.groups || []))
const pageRows = computed(() => sorted.value.slice((page.value - 1) * 30, page.value * 30))
watch(filters, () => {
  page.value = 1
})
const selected = ref<AuditGroup | null>(null),
  detailVisible = ref(false),
  conclusion = ref(''),
  note = ref(''),
  saving = ref(false)
const imagePayment = ref(''),
  imageLoading = ref(false),
  imageError = ref(''),
  images = ref<PaymentVoucherTransaction[]>([])
let generation = 0,
  imageGeneration = 0
const amount = (v: number | null) => (v == null ? '未确认' : moneyText(v))
function changeSort({ order }: { order: AuditPaidTimeSortOrder }) {
  sortOrder.value = order
  page.value = 1
}
function reset() {
  Object.assign(filters, {
    status: 'ATTENTION',
    result: '',
    keyword: '',
    salesperson: '',
    customer: '',
    city: '',
    voucherDates: [],
    dates: [],
    review: '',
  })
  sortOrder.value = null
  auditTable.value?.clearSort()
}
onMounted(() => {
  void scan()
})
onDeactivated(() => {
  detailVisible.value = false
  imageGeneration++
})
onBeforeUnmount(() => {
  generation++
  imageGeneration++
})
const reviewChoices = {
  NORMAL: auditConclusionLabels.NORMAL,
  CONFIRMED_DUPLICATE: auditConclusionLabels.CONFIRMED_DUPLICATE,
  NEED_EVIDENCE: auditConclusionLabels.NEED_EVIDENCE,
}
const summaryItems = computed(() => {
  const groups = data.value?.groups || []
  const normal = groups.filter(isAuditNormal).length
  const abnormal = groups.filter((g) => g.result === 'CONFIRMED_DUPLICATE').length
  return [
    { status: 'NORMAL', label: '正常', count: normal, tone: 'metric--balanced' },
    {
      status: 'PENDING',
      label: '待核查',
      count: groups.length - normal - abnormal,
      tone: 'metric--pending',
    },
    { status: 'CONFIRMED_DUPLICATE', label: '已确认异常', count: abnormal, tone: 'metric--risk' },
  ]
})
const availableResultLabels = computed(() =>
  Object.fromEntries(
    Object.entries(auditResultLabels).filter(([code]) => {
      const normal = ['BALANCED', 'TOLERATED', 'REVIEWED_NORMAL'].includes(code)
      if (filters.status === 'NORMAL') return normal
      if (filters.status === 'ATTENTION') return !normal
      if (filters.status === 'PENDING') return !normal && code !== 'CONFIRMED_DUPLICATE'
      if (filters.status === 'CONFIRMED_DUPLICATE') return code === 'CONFIRMED_DUPLICATE'
      return true
    }),
  ),
)
function selectStatus(status: string) {
  filters.status = status
  filters.result = ''
}
async function scan() {
  const id = ++generation
  loading.value = true
  error.value = ''
  try {
    const result = await scanPaymentVouchers()
    if (id !== generation) return
    data.value = result
    if (selected.value)
      selected.value = result.groups.find((g) => g.key === selected.value?.key) || null
  } catch (e) {
    if (id === generation) error.value = e instanceof Error ? e.message : '扫描失败，请重试'
  } finally {
    if (id === generation) loading.value = false
  }
}
function openGroup(g: AuditGroup) {
  selected.value = g
  detailVisible.value = true
  conclusion.value = ''
  note.value = ''
  imageGeneration++
  imagePayment.value = ''
  images.value = []
  imageError.value = ''
}
async function showImages(p: AuditPayment) {
  const id = ++imageGeneration
  imagePayment.value = p.paymentNo
  images.value = []
  imageError.value = ''
  imageLoading.value = true
  try {
    const result = await getPaymentVoucherTransactions(p.id)
    if (id === imageGeneration) images.value = result
  } catch (e) {
    if (id === imageGeneration) imageError.value = e instanceof Error ? e.message : '凭证加载失败'
  } finally {
    if (id === imageGeneration) imageLoading.value = false
  }
}
async function saveReview() {
  if (!selected.value) return
  const group = selected.value
  saving.value = true
  try {
    const r = await reviewPaymentVouchers({
      groupKey: group.key,
      fingerprint: group.fingerprint,
      conclusion: conclusion.value,
      note: note.value,
    })
    applyAuditReview(group, r)
    note.value = ''
    conclusion.value = ''
    await scan()
    detailVisible.value = false
    ElMessage.success(
      r.conclusion === 'NORMAL' || r.conclusion === 'NORMAL_COMBINED'
        ? '已标记正常，移出待核查列表'
        : '核查结论已保存',
    )
  } catch (e) {
    ElMessage.error(e instanceof Error ? e.message : '保存失败，请重试')
  } finally {
    saving.value = false
  }
}
</script>
<style scoped>
.voucher-audit-view {
  width: 100%;
  min-width: 0;
}
.audit-page {
  display: grid;
  gap: 16px;
}
.audit-header,
.header-actions,
.scan-status,
.result-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.audit-header h1 {
  margin: 0;
  font-size: 22px;
  color: #1e293b;
}
.audit-header p {
  margin: 6px 0 0;
  font-size: 13px;
  color: #64748b;
}
.header-actions {
  flex-shrink: 0;
}
.header-actions .el-button + .el-button {
  margin-left: 0;
}
.scan-status {
  font-size: 12px;
  color: #64748b;
}
.summary,
.amount-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.metric {
  padding: 12px 16px;
  text-align: left;
  border: 1px solid #e2e8f0;
  background: #fff;
  border-radius: 8px;
  cursor: pointer;
  color: #64748b;
  font: inherit;
  font-size: 12px;
}
.metric strong {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 24px;
  margin-top: 5px;
  color: #334155;
  font-variant-numeric: tabular-nums;
}
.metric strong small {
  font-size: 12px;
  font-weight: 400;
  color: #64748b;
}
.metric--risk strong {
  color: #c2413a;
}
.metric--pending strong {
  color: #b45309;
}
.metric--balanced strong {
  color: #047857;
}
.metric.active {
  border-color: #2563eb;
  background: #eff6ff;
  box-shadow: inset 0 2px #2563eb;
}
.summary .metric:hover,
.metric:focus-visible {
  border-color: #2563eb;
}
.result-panel {
  min-width: 0;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 16px;
}
.filters {
  display: grid;
  gap: 12px;
}
.filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
}
.filters :deep(.el-form-item) {
  flex: 0 0 170px;
}
.filters .filter-keyword {
  flex-basis: 270px;
}
.filters .filter-wide {
  flex-basis: 300px;
}
.filters .filter-actions {
  flex-basis: auto;
}
.amount-summary .metric {
  cursor: default;
  background: #f8fafc;
}
.metric--total strong {
  color: #2563eb;
}
.summary .metric {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 16px;
}
.summary .metric strong {
  font-size: 20px;
  margin-top: 0;
}
.aligned-line {
  line-height: 24px;
  min-height: 24px;
  white-space: nowrap;
}

.filters :deep(.el-form-item) {
  margin-bottom: 0;
  min-width: 0;
}
.filters :deep(.el-form-item__label) {
  font-size: 12px;
  line-height: 20px;
  margin-bottom: 5px;
  color: #64748b;
}
.filters :deep(.el-select),
.filters :deep(.el-date-editor) {
  width: 100%;
  min-width: 0;
}
.result-heading {
  margin: 16px 0 12px;
  padding-top: 14px;
  border-top: 1px solid #edf2f7;
  color: #334155;
}
.result-heading span {
  margin-left: 8px;
  font-weight: 400;
  font-size: 12px;
  color: #64748b;
}
.result-panel :deep(.el-table th.el-table__cell) {
  background: #f8fafc;
  color: #475569;
}
.result-panel :deep(.el-table .cell) {
  padding-top: 5px;
  padding-bottom: 5px;
}
.danger {
  color: #c23e35;
}
small {
  display: block;
  color: #64748b;
  font-size: 12px;
}
.pagination {
  margin-top: 16px;
  justify-content: flex-end;
}
.detail-table {
  margin: 16px 0;
}
.review-form {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: center;
  margin: 20px 0;
}
.review-form .el-textarea {
  flex: 1;
  min-width: 300px;
}
.history {
  padding: 12px;
  border-bottom: 1px solid #e5eaf0;
}
.history p {
  margin: 6px 0;
}
.images {
  padding: 14px;
  background: #f5f8fb;
  margin: 12px 0;
}
.image-item {
  display: flex;
  gap: 14px;
  margin: 12px 0;
  overflow-wrap: anywhere;
}
@media (max-width: 760px) {
  .summary,
  .amount-summary {
    grid-template-columns: 1fr;
  }
  .filters :deep(.el-form-item) {
    flex: 1 1 200px;
  }
  .audit-header {
    align-items: flex-start;
    flex-direction: column;
  }
  .scan-status {
    align-items: flex-start;
    flex-wrap: wrap;
  }
  .result-panel {
    padding: 12px;
  }
}
</style>
