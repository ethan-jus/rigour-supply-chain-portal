<template>
  <el-table :data="lines" border max-height="560" empty-text="本月无计提订单">
    <el-table-column
      prop="orderNo"
      label="订单号"
      min-width="185"
      fixed="left"
      :formatter="displayCell"
    />
    <el-table-column
      prop="trace.product.categoryPath"
      label="商品分类"
      min-width="175"
      show-overflow-tooltip
      :formatter="displayCell"
    />
    <el-table-column
      prop="productName"
      label="商品名称"
      min-width="195"
      show-overflow-tooltip
      :formatter="displayCell"
    />
    <el-table-column
      prop="trace.product.specification"
      label="规格"
      min-width="140"
      show-overflow-tooltip
      :formatter="displayCell"
    />
    <el-table-column prop="trace.orderDate" label="订单日期" width="115" :formatter="displayCell" />
    <el-table-column label="结清日期" width="120">
      <template #default="{ row }">{{ commissionSettlementDate(row.trace) || '—' }}</template>
    </el-table-column>
    <el-table-column label="业绩所属月份" width="124">
      <template #default="{ row }">{{ payrollPerformanceMonth(commissionSettlementDate(row.trace)) }}</template>
    </el-table-column>
    <el-table-column label="提成角色" width="110"
      ><template #default="{ row }">{{
        commissionRole(row.recipientRoleCode)
      }}</template></el-table-column
    >
    <el-table-column label="原销售员工编号" width="165">
      <template #default="{ row }">{{ row.trace?.diagnostic?.originalSellerCode || row.sourceEmployeeCode || '—' }}</template>
    </el-table-column>
    <el-table-column label="结清回款人编号" width="165">
      <template #default="{ row }">{{ row.trace?.diagnostic?.closingPayerCode || '—' }}</template>
    </el-table-column>
    <el-table-column label="已结清商品数量" width="100" align="right"
      ><template #default="{ row }">{{ row.quantity }}</template></el-table-column
    >
    <el-table-column label="商品单位" width="100"
      ><template #default="{ row }">{{
        row.unitCode ? payrollUnitName(row.unitCode) : '-'
      }}</template></el-table-column
    >
    <el-table-column label="商品回款额（元）" width="160" align="right">
      <template #default="{ row }">{{
        payrollMoney(commissionCollections([row as PayrollDetail]))
      }}</template>
    </el-table-column>
    <el-table-column label="数量计提基数" width="140" align="right">
      <template #default="{ row }">{{
        row.trace?.method === 'QUANTITY' ? (row.trace.baseAmount ?? '-') : '-'
      }}</template>
    </el-table-column>
    <el-table-column label="提成比例（%）" width="140" align="right"
      ><template #default="{ row }">{{
        row.trace?.method === 'PERCENT' ? (row.trace.rate ?? '-') : '-'
      }}</template></el-table-column
    >
    <el-table-column label="每单位提成（元）" width="150" align="right"
      ><template #default="{ row }">{{
        row.trace?.method === 'QUANTITY' ? payrollMoney(row.trace.rate) : '-'
      }}</template></el-table-column
    >
    <el-table-column label="本月提成（元）" width="135" align="right"
      ><template #default="{ row }">{{ payrollMoney(row.released) }}</template></el-table-column
    >
    <el-table-column
      prop="ruleName"
      label="规则名称"
      min-width="180"
      show-overflow-tooltip
      :formatter="displayCell"
    />
    <el-table-column label="规则编码" min-width="190"
      ><template #default="{ row }">{{
        row.trace?.appliedRule?.ruleCode || row.trace?.ruleCode || '-'
      }}</template></el-table-column
    >
    <el-table-column prop="message" label="计算说明" min-width="260" :formatter="displayCell" />
    <el-table-column label="来源依据" width="110" fixed="right">
      <template #default="{ row }">
        <el-button link type="primary" @click="selected = row as PayrollDetail">{{
          row.trace?.diagnostic ? '查看依据' : '回款依据'
        }}</el-button>
      </template>
    </el-table-column>
  </el-table>
  <el-dialog
    :model-value="!!selected"
    :title="selected?.trace?.diagnostic ? '提成与回款依据' : '整单回款依据'"
    class="business-detail-panel"
    width="800px"
    append-to-body
    @close="selected = null"
  >
    <template v-if="selected">
      <el-descriptions border :column="2">
        <el-descriptions-item label="订单号">{{ selected.orderNo }}</el-descriptions-item>
        <el-descriptions-item label="核算截至日">{{
          selected.trace?.settlement?.through || '历史快照未记录'
        }}</el-descriptions-item>
        <el-descriptions-item label="整单应收（元）">{{
          payrollMoney(selected.trace?.settlement?.orderAmount)
        }}</el-descriptions-item>
        <el-descriptions-item label="累计有效回款（元）">{{
          payrollMoney(selected.trace?.settlement?.paidAmount)
        }}</el-descriptions-item>
        <el-descriptions-item label="累计退款（元）">{{
          payrollMoney(selected.trace?.settlement?.refundedAmount)
        }}</el-descriptions-item>
        <el-descriptions-item label="结清日期">{{
          commissionSettlementDate(selected.trace) || '待核对'
        }}</el-descriptions-item>
        <el-descriptions-item label="业绩所属月份">{{
          payrollPerformanceMonth(commissionSettlementDate(selected.trace))
        }}</el-descriptions-item>
      </el-descriptions>
      <template v-if="diagnosticRows.length">
        <el-divider content-position="left">提成核对</el-divider>
        <el-descriptions border :column="2">
          <el-descriptions-item
            v-for="{ label, value } in diagnosticRows"
            :key="label"
            :label="label"
            >{{ value }}</el-descriptions-item
          >
          <el-descriptions-item v-if="selected.message" label="计算说明" :span="2">{{
            selected.message
          }}</el-descriptions-item>
        </el-descriptions>
      </template>
      <p class="field-hint">
        以上金额取自本次工资核算的回款依据。回款单列表展示订单服务当前记录，后续退款或更正保留在订单记录中。
      </p>
      <el-button v-if="can('order:read')" type="primary" @click="openReceipts"
        >查看此订单回款单</el-button
      >
      <p v-else class="field-hint">回款原单需要订单查看权限；当前可核对工资快照。</p>
    </template>
  </el-dialog>
</template>
<script setup lang="ts">
import { displayCell, displayAmount as payrollMoney } from '@/utils/business-display'
import {
  commissionCollections,
  commissionDiagnosticFields,
  commissionDiagnosticValue,
  commissionOrderTimeField,
  commissionRole,
} from '@/utils/payroll-commission-detail'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { PayrollDetail } from '@/api/core/payroll'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'

import { loadPayrollProductUnits, payrollUnitName } from '@/utils/payroll-dictionaries'
import { payrollPerformanceMonth, commissionSettlementDate } from '@/utils/payroll-settlement'
defineProps<{ lines: PayrollDetail[] }>()
const selected = ref<PayrollDetail | null>(null)
const diagnosticRows = computed(() =>
  [...commissionDiagnosticFields, commissionOrderTimeField]
    .filter(({ key }) => key !== 'fullyPaidDate')
    .map(({ key, label }) => ({
      label,
      value: commissionDiagnosticValue(selected.value?.trace?.diagnostic, key),
    }))
    .filter(({ value }) => value !== '-'),
)
const router = useRouter()
const { can } = useSupplyPermissions()
function openReceipts() {
  if (!selected.value?.orderNo || !can('order:read')) return
  void router.push({
    path: '/supply-chain/order/sales-payments',
    query: { orderNo: selected.value.orderNo },
  })
  selected.value = null
}
onMounted(() => {
  void loadPayrollProductUnits()
})
</script>
