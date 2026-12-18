<template>
  <el-select
    v-model="code"
    v-clear-filter-on-empty-input="clear"
    :aria-label="label"
    clearable
    filterable
    :placeholder="'搜索' + label"
    :filter-method="search"
    :loading="loading"
    :fit-input-width="false"
    @visible-change="resetOnClose"
    @clear="clear"
  >
    <template #header>
      <span class="register-person__hint">输入姓名、工号或“离职”</span>
    </template>
    <el-option
      v-for="item in options"
      :key="item.employeeCode"
      :label="item.employeeName + (item.employmentStatus === 'LEFT' ? '（离职）' : '')"
      :value="item.employeeCode"
    >
      <span class="register-person">
        <span>{{ item.employeeName }}</span>
        <el-tag v-if="item.employmentStatus === 'LEFT'" type="info" size="small">离职</el-tag>
        <span v-if="item.historicalNames?.length" class="register-person__hint">
          曾用名 {{ item.historicalNames.join('、') }}
        </span>
        <span v-if="item.employeeCode !== item.employeeName" class="register-person__code">{{ item.employeeCode }}</span>
      </span>
    </el-option>
  </el-select>
</template>

<script setup lang="ts">
import type { RegisterEmployee } from '@/api/core/payment-filter-options'
import { vClearFilterOnEmptyInput } from '@/utils/filter-select-clear'

const code = defineModel<string>({ required: true })
const props = defineProps<{
  label: '业务员' | '回款人'
  loading: boolean
  options: RegisterEmployee[]
  search: (keyword: string) => void
}>()

function clear() {
  code.value = ''
  props.search('')
}
function resetOnClose(visible: boolean) {
  if (!visible) props.search('')
}
</script>

<style scoped>
.register-person {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 220px;
}
.register-person__hint,
.register-person__code {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 400;
}
.register-person__code {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
</style>
