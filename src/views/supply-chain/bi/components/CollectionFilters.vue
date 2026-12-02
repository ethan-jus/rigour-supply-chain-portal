<template>
  <OrderRegisterFilterCard
    class="order-register-filter--compact collection-filter"
    :loading="loading"
    @search="apply"
    @reset="reset"
  >
    <template #primary>
      <div class="list-filter-group" role="group" aria-label="下单日期">
        <span>下单日期</span>
        <span class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="range"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="下单起日"
            end-placeholder="下单止日"
            :clearable="false"
          />
        </span>
      </div>
      <label class="list-filter-group"
        >风险认定日
        <el-date-picker
          v-model="form.recognizedOn"
          aria-label="风险认定日"
          type="date"
          value-format="YYYY-MM-DD"
          :clearable="false"
          :disabled-date="disableRecognition"
        />
      </label>
      <div class="list-filter-group" role="group" aria-label="回款录入日期">
        <el-tooltip
          :content="
            '按系统录入时间，可选 ' +
            (form.recognizedOn ? dayAfter(form.recognizedOn) : '认定次日') +
            ' 至 ' +
            businessDate(new Date()) +
            '。认定日及以前的回款已计入认定未收。'
          "
          placement="top"
        >
          <span tabindex="0">回款录入日期</span>
        </el-tooltip>
        <span class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="receiptRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="录入起日"
            end-placeholder="录入止日"
            :clearable="false"
            :disabled-date="disableReceiptDay"
          />
        </span>
      </div>
    </template>
    <template #extra>
      <BiDepartmentFilters light :selection="form" @change="(key, code) => (form[key] = code)" />
      <label class="list-filter-group"
        >业务员
        <el-select
          v-model="form.ownerStaffCode"
          class="list-filter-field list-filter-field--person"
          aria-label="业务员"
          filterable
          clearable
          value-on-clear=""
          placeholder="全部业务员"
          no-data-text="暂无可选业务员"
        >
          <el-option
            v-for="owner in owners"
            :key="owner.optionValue"
            :value="owner.optionValue"
            :label="owner.optionLabel"
          />
        </el-select>
      </label>
      <label class="list-filter-group"
        >风险等级
        <el-select
          v-model="form.levels"
          multiple
          collapse-tags
          collapse-tags-tooltip
          clearable
          class="list-filter-field list-filter-field--select"
          aria-label="风险等级"
          placeholder="全部风险等级"
        >
          <el-option
            v-for="grade in grades.filter((g) => g.enabled)"
            :key="grade.key"
            :value="grade.key"
            :label="grade.name"
          />
        </el-select>
      </label>
    </template>
  </OrderRegisterFilterCard>
  <el-alert v-if="validation" type="warning" :closable="false" :title="validation" />
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import type { SupplyDashboardFilterOption } from '@/api/core/bi'
import { businessDate } from '@/utils/business-date'
import { dayAfter, type CollectionFilter } from '../collection-report'
import type { RiskGrade } from '../payment-risk-model'
import BiDepartmentFilters from './BiDepartmentFilters.vue'

const props = defineProps<{
  owners: SupplyDashboardFilterOption[]
  grades: RiskGrade[]
  applied: CollectionFilter
  defaults: CollectionFilter
  loading: boolean
}>()
const emit = defineEmits<{
  query: [filters: CollectionFilter]
}>()
const form = reactive({ ...props.applied })
watch(
  () => props.applied,
  (value) => Object.assign(form, value),
)
const range = computed<[string, string]>({
  get: (): [string, string] => [form.orderFrom, form.orderTo],
  set: (dates) => {
    form.orderFrom = dates?.[0] || ''
    form.orderTo = dates?.[1] || ''
  },
})
const receiptRange = computed<[string, string]>({
  get: (): [string, string] => [form.receiptFrom, form.through],
  set: (dates) => {
    form.receiptFrom = dates?.[0] || ''
    form.through = dates?.[1] || ''
  },
})
watch(
  () => form.recognizedOn,
  (day, previous) => {
    if (!day || !previous) return
    if (form.receiptFrom === dayAfter(previous) || form.receiptFrom <= day)
      form.receiptFrom = dayAfter(day)
    if (form.through < form.receiptFrom) form.through = form.receiptFrom
  },
)
const validation = ref('')
function disableRecognition(date: Date) {
  return pickerDay(date) >= businessDate(new Date())
}
function disableReceiptDay(date: Date) {
  const day = pickerDay(date)
  return day <= form.recognizedOn || day > businessDate(new Date())
}
// The date picker supplies a local calendar day even in a non-Shanghai browser.
function pickerDay(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
function apply() {
  const today = businessDate(new Date())
  if (!form.orderFrom || !form.orderTo || form.orderFrom > form.orderTo)
    validation.value = '请选择完整的下单日期范围'
  else if (!form.recognizedOn || form.recognizedOn >= today)
    validation.value = '风险认定日请选择已结束的日期'
  else if (
    !form.receiptFrom ||
    !form.through ||
    form.receiptFrom <= form.recognizedOn ||
    form.receiptFrom > form.through ||
    form.through > today
  )
    validation.value = '回款录入区间须在认定次日至今天之间，且起日不能晚于止日'
  else {
    validation.value = ''
    emit('query', { ...form })
  }
}
function reset() {
  Object.assign(form, props.defaults)
  apply()
}
</script>
<style scoped>
.collection-filter {
  margin: 0;
}
.list-filter-group {
  height: 34px;
  font-size: 13px;
  white-space: nowrap;
}
.list-filter-group :deep(.el-date-editor--date) {
  width: 132px;
}
</style>
