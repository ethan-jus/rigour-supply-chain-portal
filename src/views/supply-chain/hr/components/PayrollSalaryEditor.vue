<template>
  <el-form label-position="top" :disabled="disabled">
    <el-form-item v-if="templateDepartment != null" label="从本部门模板填入">
      <el-select
        :model-value="filledTemplateId"
        :loading="templatesLoading"
        aria-label="从本部门模板填入"
        placeholder="选择与当前身份一致的模板"
        no-data-text="该部门暂无此身份的模板"
        filterable
        @visible-change="loadTemplates"
        @update:model-value="fillFromTemplate"
      >
        <el-option
          v-for="template in eligibleTemplates"
          :key="template.id"
          :label="`${template.name} · v${template.version}`"
          :value="template.id"
        />
      </el-select>
      <p v-if="templateError" class="field-hint" role="alert">{{ templateError }}</p>
    </el-form-item>
    <div class="scheme-grid">
      <el-form-item label="薪资标准方式" required
        ><el-select v-model="form.baseSalary.mode" @change="ensureSalaryTiers"
          ><el-option label="固定底薪" value="FIXED" /><el-option
            label="按金银铜牌档位"
            value="TIERS" /></el-select
      ></el-form-item>
      <el-form-item v-if="form.baseSalary.mode === 'FIXED'" label="底薪（元/月）" required
        ><el-input-number v-model="form.baseSalary.fixedAmount" :min="0" :precision="2"
      /></el-form-item>
    </div>
    <template v-if="form.baseSalary.mode === 'TIERS'">
      <p class="field-hint">
        每个档位分别维护底薪和绩效基数，回款区间在绩效规则设置。系统按当月档位同时取两个金额，再计算绩效。
      </p>
      <el-table :data="form.baseSalary.tiers" border
        ><el-table-column prop="name" label="档位" :formatter="displayCell" /><el-table-column
          label="底薪（元/月）"
          ><template #default="{ row }"
            ><el-input-number
              v-model="row.amount"
              :min="0"
              :precision="2" /></template></el-table-column
        ><el-table-column label="绩效基数（元/月）"
          ><template #default="{ row }"
            ><el-input-number v-model="row.performanceBase" :min="0" :precision="2" /></template
        ></el-table-column>
        <el-table-column label="底薪＋满额绩效（元）"
          ><template #default="{ row }">{{
            row.amount == null || row.performanceBase == null
              ? '待填写'
              : (Number(row.amount) + Number(row.performanceBase)).toFixed(2)
          }}</template></el-table-column
        >
      </el-table>
      <el-form-item label="入职首个自然月薪资档位"
        ><el-select v-model="form.baseSalary.firstMonthTier"
          ><el-option
            v-for="tier in form.baseSalary.tiers"
            :key="tier.code"
            :label="tier.name"
            :value="tier.code" /></el-select
      ></el-form-item>
    </template>
    <template v-if="form.baseSalary.mode === 'FIXED'">
      <el-divider content-position="left">绩效基数</el-divider>
      <el-form-item label="月度绩效基数（元）" required
        ><el-input-number v-model="form.performanceBase" :min="0" :precision="2" /><span
          class="field-hint"
          >考核前的绩效金额，实际发放金额由绩效规则计算。</span
        ></el-form-item
      >
    </template>
    <el-divider content-position="left">入离职及出勤折算</el-divider>
    <p v-if="form.role === 'SALES'" class="field-hint">
      <template v-if="templateOnly">试用期和结束后底薪比例均为 100%。</template>
      销售底薪按整月应出勤和实际出勤折算；补贴按“月补贴标准÷部门整月应出勤天数×员工实际出勤天数”计算，入职当月也使用部门整月分母。绩效按原绩效规则核算。
    </p>
    <div v-if="form.role !== 'SALES'" class="scheme-grid">
      <el-form-item v-for="item in fields" :key="item.key" :label="item.label"
        ><el-select v-model="form.proration[item.key]"
          ><el-option
            v-for="option in prorationOptions"
            :key="option.value"
            v-bind="option" /></el-select
      ></el-form-item>
    </div>
    <PayrollPersonalPolicyEditor
      v-if="!templateOnly"
      ref="personalEditor"
      v-model="form"
      :disabled="disabled"
      :employee-code="employeeCode"
    />
  </el-form>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { errorMessage } from '@/api/core/error'
import { displayCell } from '@/utils/business-display'
import {
  getPayrollSalaryTemplates,
  type PayrollSalaryTemplate,
} from '@/api/core/payroll-scheme/salary-templates'
import type { PayrollSchemeDefinition } from '@/api/core/payroll-scheme/models/PayrollSchemeDefinition'
import PayrollPersonalPolicyEditor from './PayrollPersonalPolicyEditor.vue'
import { copySharedSalaryFields, newPayrollScheme, prorationOptions } from '@/utils/payroll-scheme'
const props = defineProps<{ disabled?: boolean; employeeCode?: string; templateOnly?: boolean }>()
const form = defineModel<PayrollSchemeDefinition>({ required: true })
const personalEditor = ref<InstanceType<typeof PayrollPersonalPolicyEditor>>()
defineExpose({ validate: () => personalEditor.value?.validate() ?? null })
const templates = ref<PayrollSalaryTemplate[]>([])
const templatesLoading = ref(false)
const templateError = ref('')
const filledTemplateId = ref<string>()
let templateRequest = 0
const templateDepartment = computed(() =>
  props.disabled || !props.employeeCode || props.templateOnly
    ? null
    : (personalEditor.value?.templateDepartment ?? null),
)
const eligibleTemplates = computed(() =>
  templates.value.filter((template) => template.role === form.value.role),
)
watch(templateDepartment, () => {
  templateRequest++
  templates.value = []
  templatesLoading.value = false
  templateError.value = ''
  filledTemplateId.value = undefined
})
watch(
  () => form.value.role,
  () => (filledTemplateId.value = undefined),
)

async function loadTemplates(open: boolean) {
  const department = templateDepartment.value
  if (!open || department == null || templatesLoading.value) return
  const request = ++templateRequest
  templatesLoading.value = true
  templates.value = []
  templateError.value = ''
  try {
    const result = await getPayrollSalaryTemplates(department)
    if (request === templateRequest) templates.value = result
  } catch (cause) {
    if (request === templateRequest)
      templateError.value = errorMessage(cause, '薪资标准模板加载失败')
  } finally {
    if (request === templateRequest) templatesLoading.value = false
  }
}

function fillFromTemplate(id: string) {
  const template = eligibleTemplates.value.find((item) => item.id === id)
  if (!template || template.departmentId !== templateDepartment.value) return
  if (
    template.role === 'SALES' &&
    template.allowanceVersionId &&
    !personalEditor.value?.fillTemplateAllowance(template.allowanceVersionId)
  ) {
    templateError.value = '模板补贴方案在所选月份不可用，请核对补贴规则或单独维护。'
    return
  }
  templateError.value = ''
  Object.assign(form.value, copySharedSalaryFields(template))
  if (template.role === 'SALES' && form.value.personalPolicy) {
    form.value.personalPolicy.probationBasePercent = 100
    form.value.personalPolicy.postProbationBasePercent = 100
  }
  filledTemplateId.value = id
}

function ensureSalaryTiers(mode: string) {
  if (mode !== 'TIERS' || form.value.baseSalary.tiers?.length) return
  const defaults = newPayrollScheme().baseSalary
  form.value.baseSalary.tiers = defaults.tiers
  form.value.baseSalary.firstMonthTier = defaults.firstMonthTier
}

const fields = [
  { key: 'base', label: '底薪折算' },
  { key: 'performance', label: '绩效折算' },
] as const
</script>
