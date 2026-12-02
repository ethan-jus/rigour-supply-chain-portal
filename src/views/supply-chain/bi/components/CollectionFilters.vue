<template>
  <OrderRegisterFilterCard
    class="order-register-filter--compact collection-filter"
    :loading="loading"
    @search="apply"
    @reset="reset"
  >
    <template #primary>
      <label class="list-filter-group"
        >下单日期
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
      </label>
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
      <label class="list-filter-group"
        >回款录入统计至
        <el-date-picker
          v-model="form.through"
          aria-label="回款录入统计至"
          type="date"
          value-format="YYYY-MM-DD"
          :clearable="false"
          :disabled-date="disableThrough"
        />
      </label>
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
          :loading="ownersLoading"
          :no-data-text="ownersError || '暂无可选业务员'"
          @visible-change="retryOwners"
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
          v-model="form.level"
          class="list-filter-field list-filter-field--person"
          aria-label="风险等级"
        >
          <el-option label="全部认定风险" value="" />
          <el-option label="高风险" value="HIGH" />
          <el-option label="严重风险" value="SEVERE" />
        </el-select>
      </label>
    </template>
  </OrderRegisterFilterCard>
  <el-alert v-if="validation" type="warning" :closable="false" :title="validation" />
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import { getSupplyDashboardFilterOptions, type SupplyDashboardFilterOption } from '@/api/core/bi'
import { businessDate } from '@/utils/business-date'
import type { CollectionFilter } from '../collection-report'
import BiDepartmentFilters from './BiDepartmentFilters.vue'

const props = defineProps<{
  applied: CollectionFilter
  defaults: CollectionFilter
  loading: boolean
}>()
const emit = defineEmits<{
  query: [filters: CollectionFilter]
  ownersLoaded: [owners: SupplyDashboardFilterOption[]]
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
const validation = ref('')
const owners = ref<SupplyDashboardFilterOption[]>([])
const ownersLoading = ref(false)
const ownersError = ref('')
async function loadOwners() {
  ownersLoading.value = true
  try {
    owners.value = (await getSupplyDashboardFilterOptions()).salesOwners
    emit('ownersLoaded', owners.value)
    ownersError.value = ''
  } catch {
    ownersError.value = '业务员读取失败，请重新打开重试'
  } finally {
    ownersLoading.value = false
  }
}
void loadOwners()
function retryOwners(open: boolean) {
  if (open && ownersError.value && !ownersLoading.value) void loadOwners()
}
function disableRecognition(date: Date) {
  return pickerDay(date) >= businessDate(new Date())
}
function disableThrough(date: Date) {
  const day = pickerDay(date)
  return day < form.recognizedOn || day > businessDate(new Date())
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
  else if (!form.through || form.through < form.recognizedOn || form.through > today)
    validation.value = '回款录入统计截止日须在认定日至今天之间'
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
