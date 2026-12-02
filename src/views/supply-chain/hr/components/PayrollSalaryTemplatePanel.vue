<template>
  <el-dialog
    v-model="visible"
    title="批量设置薪资标准"
    width="min(1080px, 94vw)"
    :close-on-click-modal="false"
    :close-on-press-escape="!busy"
    :show-close="!busy"
  >
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon />
    <el-alert
      v-if="result"
      :title="`已新建 ${result.created} 人的薪资标准，已调整 ${result.updated} 人`"
      type="success"
      :closable="false"
      show-icon
    />

    <template v-if="draft">
      <h3 class="salary-template-heading">{{ previousId ? '发布模板新版本' : '新建模板' }}</h3>
      <p v-if="previousId" class="salary-template-note">
        模板新版用于后续应用，已设置的员工薪资标准需另行调整。
      </p>
      <el-form class="salary-template-fields" label-position="top" :disabled="saving">
        <el-form-item label="模板名称" required>
          <el-input v-model="draft.name" maxlength="120" aria-label="模板名称" />
        </el-form-item>
        <el-form-item label="人员身份" required>
          <el-select
            v-model="draft.role"
            aria-label="人员身份"
            :disabled="!!previousId"
            @change="changeRole"
          >
            <el-option v-for="role in payrollRoles" :key="role.value" v-bind="role" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="draft.role === 'SALES'" label="关联补贴方案">
          <el-select
            v-model="draftAllowanceSelection"
            aria-label="关联补贴方案"
            placeholder="沿用部门销售补贴"
            :loading="loadingAllowances"
            clearable
            filterable
            @visible-change="retryAllowances"
          >
            <el-option
              v-if="
                draftAllowanceId &&
                draftAllowanceSelection &&
                !availableAllowanceIds.has(draftAllowanceSelection)
              "
              :label="allowanceSummary(draftAllowanceId)"
              :value="draftAllowanceId"
              disabled
            />
            <el-option
              v-for="plan in availableAllowances"
              :key="plan.id"
              :label="allowancePlanLabel(plan)"
              :value="plan.id"
            />
          </el-select>
          <p v-if="allowanceError" class="salary-template-note" role="alert">
            {{ allowanceError }}
          </p>
          <p v-else class="salary-template-note">
            按所选月份采用同一方案的生效版本。员工已关联个人补贴时，优先保留个人方案。
          </p>
        </el-form-item>
      </el-form>
      <PayrollSalaryEditor v-model="draft" template-only :disabled="saving" />
    </template>
    <template v-else>
      <el-form class="salary-template-fields" label-position="top" :disabled="busy">
        <el-form-item label="城市部门" required>
          <el-tree-select
            :model-value="departmentId"
            :data="departmentOptions"
            :props="{ label: 'departmentName', children: 'children' }"
            node-key="id"
            filterable
            check-strictly
            aria-label="城市部门"
            @update:model-value="changeDepartment"
          />
        </el-form-item>
        <el-form-item label="薪资标准模板" required>
          <el-select
            :model-value="templateId"
            :disabled="!departmentId"
            :loading="loadingTemplates"
            placeholder="选择模板"
            aria-label="薪资标准模板"
            @update:model-value="chooseTemplate"
          >
            <el-option
              v-for="item in templates"
              :key="item.id"
              :label="`${item.name} · ${roleLabel(item.role)} · v${item.version}`"
              :value="item.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="生效月份" required>
          <el-date-picker
            :model-value="month"
            type="month"
            value-format="YYYY-MM"
            :clearable="false"
            aria-label="生效月份"
            @update:model-value="changeMonth"
          />
        </el-form-item>
      </el-form>

      <div class="salary-template-actions">
        <el-button :disabled="busy || !departmentId" @click="startEdit()">新建模板</el-button>
        <el-button :disabled="busy || !selectedTemplate" @click="startEdit(selectedTemplate)"
          >发布模板新版本</el-button
        >
        <el-button type="primary" :loading="previewing" :disabled="!canPreview" @click="runPreview">
          预检人员
        </el-button>
      </div>
      <p v-if="selectedTemplate" class="salary-template-note">
        {{ salarySummary(selectedTemplate.baseSalary, selectedTemplate.performanceBase) }}
      </p>
      <p v-if="selectedTemplate?.role === 'SALES'" class="salary-template-note">
        <strong>补贴</strong> {{ allowanceSummary(selectedTemplate.allowanceVersionId) }}。
        员工已有个人补贴时优先使用个人方案。
      </p>
      <p v-if="selectedTemplate?.role === 'SALES'" class="salary-template-note">
        试用期和结束后底薪比例均为 100%，仍按实际出勤折算。
      </p>
      <p
        v-if="departmentId && !loadingTemplates && !templates.length && !error"
        class="salary-template-note"
      >
        此部门还没有薪资标准模板，请先新建。
      </p>

      <template v-if="previewRows">
        <div class="salary-template-actions salary-template-preview">
          <span
            >可新建 {{ createCount }} 人 · 可调整 {{ updateCount }} 人 · 不可应用
            {{ blockedCount }} 人</span
          >
          <el-button
            :disabled="busy || selectionFull || !createCount"
            @click="selectByStatus('CREATE')"
          >
            勾选可新建
          </el-button>
          <el-button
            :disabled="busy || selectionFull || !updateCount"
            @click="selectByStatus('UPDATE')"
          >
            勾选可调整
          </el-button>
          <el-button :disabled="busy || !selectedCodes.size" @click="selectedCodes.clear()">
            清空勾选
          </el-button>
        </div>
        <p v-if="createCount + updateCount > selectionLimit" class="salary-template-note">
          每批最多应用 {{ selectionLimit }} 人。提交后可重新预检剩余人员。
        </p>
        <el-table
          :data="previewRows"
          row-key="employeeCode"
          max-height="380"
          empty-text="没有可预检的人员"
        >
          <el-table-column width="52">
            <template #default="{ row }">
              <el-checkbox
                :model-value="selectedCodes.has(row.employeeCode)"
                :disabled="
                  busy ||
                  row.status === 'BLOCKED' ||
                  (selectionFull && !selectedCodes.has(row.employeeCode))
                "
                :aria-label="`勾选${row.employeeName}（${row.employeeCode}）`"
                @change="toggleSelection(row.employeeCode, row.status, $event === true)"
              />
            </template>
          </el-table-column>
          <el-table-column prop="employeeName" label="员工" min-width="104" />
          <el-table-column prop="employeeCode" label="员工编号" min-width="150" />
          <el-table-column label="处理方式" width="104">
            <template #default="{ row }">{{
              actionLabel[row.status as PayrollSalaryTemplatePreviewRow['status']]
            }}</template>
          </el-table-column>
          <el-table-column label="当前薪资标准" min-width="180">
            <template #default="{ row }">{{
              salarySummary(row.currentBaseSalary, row.currentPerformanceBase)
            }}</template>
          </el-table-column>
          <el-table-column prop="message" label="说明" min-width="200" />
        </el-table>
      </template>
    </template>

    <template #footer>
      <template v-if="draft">
        <el-button :disabled="busy" @click="cancelEdit">返回</el-button>
        <el-button type="primary" :loading="saving" @click="saveTemplate">保存模板</el-button>
      </template>
      <template v-else>
        <span v-if="previewRows" class="salary-template-selection">
          已选 {{ selectedCodes.size }} 人（含调整 {{ selectedUpdates }} 人）
        </span>
        <el-button :disabled="busy" @click="visible = false">关闭</el-button>
        <el-button
          v-if="previewRows"
          type="primary"
          :disabled="busy || !selectedCodes.size"
          :loading="applying"
          @click="applySelection"
          >确认应用</el-button
        >
      </template>
    </template>
  </el-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { HrDepartmentOption } from '@/api/core/hr'
import { errorMessage } from '@/api/core/error'
import { getPayrollComponents } from '@/api/core/payroll-scheme/components'
import {
  applyPayrollSalaryTemplate,
  getPayrollSalaryTemplates,
  previewPayrollSalaryTemplate,
  savePayrollSalaryTemplate,
  type PayrollSalaryTemplate,
  type PayrollSalaryTemplateApplyResult,
  type PayrollSalaryTemplatePreviewRow,
} from '@/api/core/payroll-scheme/salary-templates'
import type { PayrollSchemeBaseSalary } from '@/api/core/payroll-scheme/models/PayrollSchemeBaseSalary'
import type { PayrollComponentVersionView } from '@/api/core/payroll-scheme/models/PayrollComponentVersionView'
import type { PayrollSchemeDefinition } from '@/api/core/payroll-scheme/models/PayrollSchemeDefinition'
import { businessMonth } from '@/utils/business-date'
import { departmentTree } from '@/utils/hr-department-tree'
import {
  allowancePlanLabel,
  allowanceVersionsForMonth,
  linkedAllowanceVersion,
} from '@/utils/payroll-component-versions'
import { copySharedSalaryFields, newPayrollScheme, payrollRoles } from '@/utils/payroll-scheme'
import { payrollMoney } from '@/utils/payroll-workflow'
import { randomId } from '@/utils/random-id'
import PayrollSalaryEditor from './PayrollSalaryEditor.vue'

const props = defineProps<{
  defaultDepartmentId: number | null
  departments: HrDepartmentOption[]
}>()
const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ applied: [] }>()
const departmentId = ref<number | null>(null)
const templateId = ref('')
const month = ref('')
const templates = ref<PayrollSalaryTemplate[]>([])
const draft = ref<PayrollSchemeDefinition | null>(null)
const draftAllowanceId = ref<string | null>(null)
const allowancePlans = ref<PayrollComponentVersionView[]>([])
const loadingAllowances = ref(false)
const allowanceError = ref('')
const previousId = ref<string>()
const error = ref('')
const loadingTemplates = ref(false)
const saving = ref(false)
const previewing = ref(false)
const applying = ref(false)
const previewRows = ref<PayrollSalaryTemplatePreviewRow[] | null>(null)
const result = ref<PayrollSalaryTemplateApplyResult | null>(null)
const selectedCodes = ref(new Set<string>())
const selectionLimit = 100
const actionLabel = { CREATE: '新建', UPDATE: '调整', BLOCKED: '不可应用' }
let loadSequence = 0
let allowanceRequest = 0
let allowancesLoaded = false
let lastAttempt: { selections: string; requestId: string } | null = null

const departmentOptions = computed(() =>
  departmentTree(
    props.departments.map((item) => ({ ...item, disabled: item.statusCode !== 'ACTIVE' })),
  ),
)
const selectedTemplate = computed(() =>
  templates.value.find((item) => item.id === templateId.value),
)
const needsAllowances = computed(
  () => draft.value?.role === 'SALES' || !!selectedTemplate.value?.allowanceVersionId,
)
const availableAllowances = computed(() => {
  const department = departmentId.value
  if (!month.value || department == null) return []
  return allowanceVersionsForMonth(allowancePlans.value, 'SALES', department, month.value)
})
const availableAllowanceIds = computed(
  () => new Set(availableAllowances.value.map((plan) => plan.id)),
)
const draftAllowanceSelection = computed({
  get: () => effectiveAllowance(draftAllowanceId.value)?.id ?? draftAllowanceId.value,
  set: (id?: string | null) => {
    if (!id || id !== draftAllowanceSelection.value) draftAllowanceId.value = id || null
  },
})
const busy = computed(
  () => loadingTemplates.value || saving.value || previewing.value || applying.value,
)
const canPreview = computed(() => !busy.value && !!selectedTemplate.value && !!month.value)
const selectionFull = computed(() => selectedCodes.value.size >= selectionLimit)
const createCount = computed(() => countStatus('CREATE'))
const updateCount = computed(() => countStatus('UPDATE'))
const blockedCount = computed(() => countStatus('BLOCKED'))
const selectedUpdates = computed(
  () =>
    previewRows.value?.filter(
      (row) => row.status === 'UPDATE' && selectedCodes.value.has(row.employeeCode),
    ).length ?? 0,
)

function countStatus(status: PayrollSalaryTemplatePreviewRow['status']) {
  return previewRows.value?.filter((row) => row.status === status).length ?? 0
}

function roleLabel(role: string) {
  return payrollRoles.find((item) => item.value === role)?.label ?? role
}

function salarySummary(
  base: PayrollSchemeBaseSalary | null | undefined,
  performance: number | null | undefined,
) {
  if (!base) return '—'
  if (base.mode === 'TIERS')
    return base.tiers
      .map(
        (tier) =>
          `${tier.name} ${payrollMoney(tier.amount)} / ${payrollMoney(tier.performanceBase)}`,
      )
      .join(' · ')
  return `底薪 ${payrollMoney(base.fixedAmount)} / 绩效基数 ${payrollMoney(performance)}`
}

function allowanceSummary(id?: string | null) {
  if (!id) return '沿用部门销售补贴'
  if (loadingAllowances.value) return '正在加载补贴方案'
  const effective = effectiveAllowance(id)
  if (effective) return allowancePlanLabel(effective)
  const anchor = allowancePlans.value.find((item) => item.id === id)
  return anchor ? `${anchor.definition.name}（所选月份需核对）` : '已关联补贴方案，资料暂不可用'
}

function effectiveAllowance(id?: string | null) {
  return linkedAllowanceVersion(allowancePlans.value, availableAllowances.value, id)
}

async function loadAllowances() {
  if (loadingAllowances.value || allowancesLoaded) return
  const request = ++allowanceRequest
  loadingAllowances.value = true
  allowanceError.value = ''
  try {
    const plans = await getPayrollComponents('ALLOWANCE')
    if (request !== allowanceRequest) return
    allowancePlans.value = plans
    allowancesLoaded = true
  } catch (cause) {
    if (request === allowanceRequest) allowanceError.value = errorMessage(cause, '补贴方案加载失败')
  } finally {
    if (request === allowanceRequest) loadingAllowances.value = false
  }
}

function retryAllowances(open: boolean) {
  if (open) void loadAllowances()
}

function resetPreview() {
  previewRows.value = null
  selectedCodes.value.clear()
  lastAttempt = null
  result.value = null
  error.value = ''
}

async function loadTemplates() {
  const request = ++loadSequence
  const department = departmentId.value
  templates.value = []
  templateId.value = ''
  resetPreview()
  loadingTemplates.value = !!department
  if (!department) return
  try {
    const rows = await getPayrollSalaryTemplates(department)
    if (request !== loadSequence) return
    templates.value = rows
    templateId.value = rows.length === 1 ? rows[0]!.id : ''
  } catch (cause) {
    if (request === loadSequence) error.value = errorMessage(cause, '薪资标准模板加载失败')
  } finally {
    if (request === loadSequence) loadingTemplates.value = false
  }
}

function changeDepartment(value: number | null) {
  departmentId.value = value
  void loadTemplates()
}

watch(
  visible,
  (open) => {
    if (!open) {
      loadSequence++
      allowanceRequest++
      allowancesLoaded = false
      allowancePlans.value = []
      loadingAllowances.value = false
      allowanceError.value = ''
      return
    }
    draft.value = null
    previousId.value = undefined
    month.value = businessMonth(new Date())
    changeDepartment(props.defaultDepartmentId)
  },
  { immediate: true },
)
watch([visible, needsAllowances], ([open, needed]) => {
  if (open && needed) void loadAllowances()
})

function chooseTemplate(id: string) {
  templateId.value = id
  resetPreview()
}

function changeMonth(value: string) {
  month.value = value
  resetPreview()
}

function startEdit(item?: PayrollSalaryTemplate) {
  previousId.value = item?.id
  draftAllowanceId.value = item?.allowanceVersionId ?? null
  const form = newPayrollScheme()
  if (item) Object.assign(form, copySharedSalaryFields(item), { name: item.name, role: item.role })
  error.value = ''
  result.value = null
  draft.value = form
}

function cancelEdit() {
  draft.value = null
  previousId.value = undefined
  error.value = ''
}

function changeRole(role: string) {
  if (draft.value) draft.value.baseSalary.mode = role === 'SALES' ? 'TIERS' : 'FIXED'
  if (role !== 'SALES') draftAllowanceId.value = null
}

async function saveTemplate() {
  const form = draft.value
  const department = departmentId.value
  if (busy.value || !form || !department) return
  const name = form.name.trim()
  if (!name) {
    error.value = '请填写模板名称'
    return
  }
  if (
    form.baseSalary.mode === 'FIXED' &&
    (form.baseSalary.fixedAmount == null || form.performanceBase == null)
  ) {
    error.value = '请填写固定底薪和绩效基数'
    return
  }
  if (
    form.baseSalary.mode === 'TIERS' &&
    form.baseSalary.tiers.some((tier) => tier.amount == null || tier.performanceBase == null)
  ) {
    error.value = '请填写每个档位的底薪和绩效基数'
    return
  }
  saving.value = true
  error.value = ''
  try {
    const replacedId = previousId.value
    const saved = await savePayrollSalaryTemplate({
      departmentId: department,
      name,
      role: form.role,
      baseSalary: form.baseSalary,
      performanceBase: form.performanceBase,
      proration: { ...form.proration, allowance: 'NONE' },
      allowanceVersionId: form.role === 'SALES' ? draftAllowanceId.value || null : null,
      previousId: replacedId,
    })
    templates.value = [...templates.value.filter((item) => item.id !== replacedId), saved]
    cancelEdit()
    chooseTemplate(saved.id)
  } catch (cause) {
    error.value = errorMessage(cause, '薪资标准模板保存失败')
  } finally {
    saving.value = false
  }
}

async function runPreview() {
  if (!canPreview.value) return
  resetPreview()
  previewing.value = true
  try {
    const response = await previewPayrollSalaryTemplate(templateId.value, month.value)
    previewRows.value = response.rows
    selectByStatus('CREATE')
  } catch (cause) {
    error.value = errorMessage(cause, '人员预检失败')
  } finally {
    previewing.value = false
  }
}

function selectByStatus(status: 'CREATE' | 'UPDATE') {
  for (const row of previewRows.value ?? []) {
    if (selectionFull.value) break
    if (row.status === status) selectedCodes.value.add(row.employeeCode)
  }
}

function toggleSelection(
  employeeCode: string,
  status: PayrollSalaryTemplatePreviewRow['status'],
  checked: boolean,
) {
  if (busy.value || status === 'BLOCKED') return
  if (checked && !selectionFull.value) selectedCodes.value.add(employeeCode)
  if (!checked) selectedCodes.value.delete(employeeCode)
}

async function applySelection() {
  if (busy.value || !previewRows.value?.length) return
  const selections = previewRows.value
    .filter((row) => row.status !== 'BLOCKED' && selectedCodes.value.has(row.employeeCode))
    .map((row) => ({
      employeeCode: row.employeeCode,
      expectedVersionId: row.currentVersionId ?? null,
    }))
  if (!selections.length) return
  const signature = JSON.stringify(selections)
  if (lastAttempt?.selections !== signature)
    lastAttempt = { selections: signature, requestId: randomId() }

  applying.value = true
  error.value = ''
  try {
    const response = await applyPayrollSalaryTemplate(templateId.value, {
      month: month.value,
      requestId: lastAttempt.requestId,
      selections,
    })
    resetPreview()
    result.value = response
    emit('applied')
  } catch (cause) {
    error.value = errorMessage(cause, '应用失败，请核对提示后重试')
  } finally {
    applying.value = false
  }
}
</script>

<style scoped>
.salary-template-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0 16px;
  margin-top: 12px;
}

.salary-template-fields :deep(.el-date-editor) {
  width: 100%;
}

.salary-template-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.salary-template-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.salary-template-preview {
  margin: 16px 0 8px;
}

.salary-template-selection {
  margin-right: 12px;
}

.salary-template-heading {
  margin: 12px 0 0;
}

.salary-template-note {
  margin: 8px 0;
}
</style>
