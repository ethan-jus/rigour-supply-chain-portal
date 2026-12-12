<template>
  <div class="city-board-shell" :class="{ 'is-embedded': embedded }">
    <BiOverviewBoard
      :snapshot="snapshot"
      :year="year === undefined ? Number(month.slice(0, 4)) : year"
      :selected-month="year === null || annual ? null : Number(month.slice(5, 7))"
      :scope-label="demo ? '设计演示 · 非真实经营数据' : scopeLabel"
      :city-context="cityContext"
      :loading="loading || false"
      :error="
        error ||
        (!loading && allSnapshot && !cityContext.options.length ? '当前授权范围暂无可查看部门' : '')
      "
      @period="(value, selected) => emit('period', value, selected)"
      @refresh="emit('refresh')"
      @city="chooseCity"
    >
      <template #comparison>
        <section v-if="childDepartments.length" class="child-departments">
          <div class="child-departments-head">
            <div class="child-departments-title">
              <h2>下级部门</h2>
              <span class="child-count-badge">{{ childDepartments.length }} 个部门</span>
            </div>
            <span class="child-departments-hint">点击部门卡片下钻查看业绩明细</span>
          </div>
          <div class="child-departments-grid">
            <button
              v-for="city in childDepartments"
              :key="city.code"
              class="child-dept-card"
              :class="{ 'is-zero': !city.sales && !city.receipts }"
              @click="chooseCity(city.code)"
            >
              <div class="child-dept-top">
                <strong>{{ city.name }}</strong>
                <span class="child-dept-share">
                  <em v-if="childSalesTotal > 0">{{ Math.round(((city.sales || 0) / childSalesTotal) * 100) }}%</em>
                  <ArrowRight />
                </span>
              </div>
              <div class="child-dept-metrics">
                <div class="child-metric">
                  <span>本期交易额</span>
                  <b class="is-sales">{{ moneyYuan(city.sales) }}<small>元</small></b>
                </div>
                <div class="child-metric">
                  <span>本期到账</span>
                  <b class="is-receipt">{{ moneyYuan(city.receipts) }}<small>元</small></b>
                </div>
              </div>
              <div class="child-dept-bar" aria-hidden="true">
                <i :style="{ width: `${childSalesMax > 0 && city.sales ? Math.max(4, Math.round((city.sales / childSalesMax) * 100)) : 0}%` }" />
              </div>
            </button>
          </div>
        </section>
        <BiCitySalesComparison
          v-model:receipt="receiptRanking"
          :snapshot="snapshot"
          :annual="annual || false"
          :city-name="cityContext.name"
        />
      </template>
    </BiOverviewBoard>
    <button
      v-if="!embedded"
      class="city-board-close"
      aria-label="关闭城市看板"
      @click="emit('close')"
    >
      <Close />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowRight, Close } from '@element-plus/icons-vue'
import type { MeetingSnapshot } from '../meeting-model'
import { citySelectionOptions } from '../city-meeting-model'
import { moneyYuan } from '../meeting-model'
import BiOverviewBoard from './BiOverviewBoard.vue'
import BiCitySalesComparison from './BiCitySalesComparison.vue'

const props = defineProps<{
  snapshot: MeetingSnapshot | null
  allSnapshot: MeetingSnapshot | null
  regionCode: string
  month: string
  year?: number | null
  annual?: boolean
  maxMonth: string
  scopeLabel: string
  loading?: boolean
  error?: string
  demo?: boolean
  embedded?: boolean
}>()
const emit = defineEmits<{
  city: [code: string]
  period: [year: number | null, month: number | null]
  refresh: []
  close: []
}>()
const receiptRanking = ref(false)
const cityContext = computed(() => {
  const options = citySelectionOptions(props.allSnapshot)
  return {
    code: props.regionCode,
    name: options.find((row) => row.code === props.regionCode)?.name || '全部授权部门',
    options,
  }
})
const childDepartments = computed(() =>
  (props.allSnapshot?.regions || [])
    .filter((row) => (row.parentOptionValue || '') === props.regionCode)
    .map((row) => ({
      code: row.optionValue,
      name: row.optionLabel,
      sales:
        props.snapshot?.current.citySalesRanking.find((r) => r.dimensionCode === row.optionValue)
          ?.salesAmount ?? 0,
      receipts:
        props.snapshot?.analysis?.cityReceipts?.find((r) => r.regionCode === row.optionValue)
          ?.receiptAmount ?? (props.snapshot?.analysis ? 0 : null),
    })),
)
const childSalesTotal = computed(() =>
  childDepartments.value.reduce((sum, city) => sum + Math.max(0, Number(city.sales) || 0), 0),
)
const childSalesMax = computed(() =>
  Math.max(...childDepartments.value.map((city) => Math.max(0, Number(city.sales) || 0)), 0),
)
function chooseCity(code?: string) {
  if (code && cityContext.value.options.some((row) => row.code === code)) emit('city', code)
}
</script>

<style lang="scss">
.city-board-shell {
  position: fixed;
  inset: 0;
  z-index: 3000;
  background: #eef2f7;
  &.is-embedded {
    position: relative;
    height: 100%;
    min-height: 0;
    z-index: auto;
  }
}
.city-board-close {
  position: absolute;
  right: 12px;
  top: 12px;
  width: 32px;
  height: 32px;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  background: #ffffff;
  color: #334155;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  &:hover {
    color: #0f172a;
    border-color: #94a3b8;
    background: #f8fafc;
  }
  svg {
    width: 16px;
    height: 16px;
  }
}
.bi-overview.is-city-overview {
  .city-context {
    label {
      display: flex;
      align-items: center;
      gap: 10px;
      color: var(--ov-muted);
    }
    select {
      background: var(--ov-surface);
      border: 1px solid var(--ov-line-strong);
      border-radius: 6px;
      padding: 0 28px 0 10px;
      min-width: 140px;
      height: 32px;
      color: var(--ov-ink);
    }
    h2 {
      font-size: 18px;
      margin-top: 0;
    }
  }
  .overview-cities table,
  .overview-cities table.with-cohort {
    min-width: 1040px;
    th,
    td {
      width: auto;
      padding-left: 12px;
      padding-right: 12px;
      text-align: right;
    }
    th:first-child,
    td:first-child {
      width: 60px;
      text-align: center;
    }
    th:nth-child(2),
    td:nth-child(2) {
      width: 120px;
      text-align: left;
      padding-left: 14px;
    }
    th:last-child,
    td:last-child {
      width: 180px;
    }
    .city-completion {
      justify-content: flex-end;
    }
  }
  .goal-meta {
    gap: 4px;
    white-space: normal;
    flex-wrap: wrap;
  }
  .goal-meta span {
    white-space: nowrap;
  }
  .overview-cities .amount-increase {
    color: #059669;
    font-weight: 600;
  }
  .overview-cities .amount-decrease {
    color: #dc2626;
    font-weight: 600;
  }
  .sales-scope {
    color: var(--ov-muted);
    font-size: 13px;
    font-weight: 400;
    margin-left: 10px;
  }
  .sales-target-note {
    font-size: 12px;
    color: var(--ov-muted);
    margin-top: 8px;
  }
  @media (max-width: 760px) {
    .sales-scope {
      display: block;
      margin: 6px 0 0;
    }
  }
}
</style>
