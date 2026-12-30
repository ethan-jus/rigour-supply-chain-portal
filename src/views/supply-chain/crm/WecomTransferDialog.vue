<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from '@/utils/feedback'
import { WarningFilled } from '@element-plus/icons-vue'
import {
  wecomTransfers,
  type Customer,
  type DepartedOwner,
  type DepartmentNode,
  type TakeoverAccount,
  type TransferBatchView,
} from '@/api/core/wecom-customers'
import { formatShortDate } from './crm-format'

interface DepartmentTreeOption {
  id: string
  name: string
  parentId?: string | null
  children: DepartmentTreeOption[]
}

const props = defineProps<{
  modelValue: boolean
  mode: 'SELECTED' | 'BY_DEPARTED'
  selectedRows: Customer[]
  initialHandoverUserid?: string
  departedOwners: DepartedOwner[]
  takeoverAccounts: TakeoverAccount[]
  departments: DepartmentNode[]
  departmentTree: DepartmentTreeOption[]
  defaultExpandedDepartmentIds: string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submitted: [batch: TransferBatchView]
}>()

const activeMode = ref<'SELECTED' | 'BY_DEPARTED'>('SELECTED')
const handoverUserid = ref<string>('')
const skipExistingSales = ref(true)
const deptFilterId = ref<string | undefined>(undefined)
const selectedTakeoverUids = ref<string[]>([])
const submitting = ref(false)
const submitError = ref('')

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    submitError.value = ''
    activeMode.value = props.mode
    handoverUserid.value =
      props.initialHandoverUserid || props.departedOwners[0]?.handoverUserid || ''
    skipExistingSales.value = true
    deptFilterId.value = undefined
    selectedTakeoverUids.value = []
  },
)

const currentDeparted = computed(() =>
  props.departedOwners.find((d) => d.handoverUserid === handoverUserid.value),
)

const subtreeDeptIds = computed<Set<string>>(() => {
  const root = deptFilterId.value
  if (!root) return new Set()
  const children = new Map<string, string[]>()
  for (const d of props.departments) {
    if (d.parentId) {
      const list = children.get(d.parentId) ?? []
      list.push(d.id)
      children.set(d.parentId, list)
    }
  }
  const result = new Set<string>([root])
  const queue = [root]
  while (queue.length) {
    const cur = queue.shift()!
    for (const child of children.get(cur) ?? []) {
      if (!result.has(child)) {
        result.add(child)
        queue.push(child)
      }
    }
  }
  return result
})

const filteredTakeovers = computed(() => {
  const list = props.takeoverAccounts
  if (!deptFilterId.value) return list
  const allowed = subtreeDeptIds.value
  return list.filter((a) => a.departmentId && allowed.has(a.departmentId))
})

const estimatedCount = computed(() => {
  if (activeMode.value === 'SELECTED') return props.selectedRows.length
  const d = currentDeparted.value
  if (!d) return 0
  const base = skipExistingSales.value ? d.pureCount : d.totalCount
  return Math.max(0, base - d.inProgressCount)
})

const distributionPreview = computed(() => {
  const total = estimatedCount.value
  const takeovers = selectedTakeoverUids.value
    .map((uid) => props.takeoverAccounts.find((a) => a.userid === uid))
    .filter((a): a is TakeoverAccount => Boolean(a))
  if (!takeovers.length || total <= 0) return []
  const base = Math.floor(total / takeovers.length)
  const remainder = total % takeovers.length
  return takeovers.map((acc, index) => ({
    account: acc,
    count: base + (index < remainder ? 1 : 0),
  }))
})

const canSubmit = computed(() => {
  if (submitting.value || !selectedTakeoverUids.value.length) return false
  if (activeMode.value === 'SELECTED') return props.selectedRows.length > 0
  return Boolean(handoverUserid.value) && estimatedCount.value > 0
})

function selectAllPrimaryInDepartment() {
  const primaries = filteredTakeovers.value.filter((a) => a.primary).map((a) => a.userid)
  const set = new Set([...selectedTakeoverUids.value, ...primaries])
  selectedTakeoverUids.value = Array.from(set).slice(0, 50)
}

async function confirmTransfer() {
  if (!canSubmit.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const batch = await wecomTransfers.submit({
      mode: activeMode.value,
      identityIds:
        activeMode.value === 'SELECTED'
          ? props.selectedRows.map((r) => r.identityId)
          : undefined,
      handoverUserid:
        activeMode.value === 'BY_DEPARTED'
          ? handoverUserid.value
          : props.initialHandoverUserid || undefined,
      takeoverUserids: selectedTakeoverUids.value,
      skipExistingSales: skipExistingSales.value,
    })
    toast.success(
      `已提交 ${batch.totalCount} 位客户：成功 ${batch.acceptedCount} 位${batch.failedCount ? `，失败 ${batch.failedCount} 位` : ''}`,
    )
    emit('submitted', batch)
    emit('update:modelValue', false)
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    submitError.value =
      err?.response?.data?.message || err?.message || '提交离职客户分配失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="分配离职待分配客户"
    width="min(640px, 94vw)"
    :close-on-click-modal="!submitting"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="transfer-dialog">
      <div class="transfer-dialog__modes" role="tablist" aria-label="分配方式">
        <button
          type="button"
          role="tab"
          class="transfer-dialog__mode"
          :class="{ 'is-active': activeMode === 'SELECTED' }"
          :disabled="!selectedRows.length"
          @click="activeMode = 'SELECTED'"
        >
          分配所选客户（{{ selectedRows.length }}）
        </button>
        <button
          type="button"
          role="tab"
          class="transfer-dialog__mode"
          :class="{ 'is-active': activeMode === 'BY_DEPARTED' }"
          @click="activeMode = 'BY_DEPARTED'"
        >
          按原离职员工整包 / 均分
        </button>
      </div>

      <section class="transfer-block">
        <div class="transfer-block__title">1. 确认待分配客户范围</div>

        <template v-if="activeMode === 'SELECTED'">
          <div class="transfer-summary">
            已勾选 <strong>{{ selectedRows.length }}</strong> 位待分配客户
            <span v-if="initialHandoverUserid">（限定当前筛选的原离职员工）</span>
          </div>
        </template>

        <template v-else>
          <el-select
            v-model="handoverUserid"
            placeholder="选择原离职员工"
            aria-label="原离职员工"
            filterable
            class="transfer-full"
          >
            <el-option
              v-for="owner in departedOwners"
              :key="owner.handoverUserid"
              :value="owner.handoverUserid"
              :label="`${owner.handoverName}${owner.departmentName ? ' · ' + owner.departmentName : ''}（待分配 ${owner.totalCount} / 纯待分配 ${owner.pureCount}）`"
            >
              <div class="departed-opt">
                <span class="departed-opt__name">
                  {{ owner.handoverName }}
                  <em v-if="owner.departmentName">{{ owner.departmentName }}</em>
                </span>
                <span class="departed-opt__meta">
                  共 {{ owner.totalCount }} · 纯待分配 {{ owner.pureCount }} · 离职
                  {{ formatShortDate(new Date(owner.dimissionTime).toISOString()) }}
                </span>
              </div>
            </el-option>
          </el-select>

          <div v-if="currentDeparted" class="transfer-departed-stats">
            <span>总待分配 <strong>{{ currentDeparted.totalCount }}</strong></span>
            <span>无在岗销售 <strong>{{ currentDeparted.pureCount }}</strong></span>
            <span>已在接替中 <strong>{{ currentDeparted.inProgressCount }}</strong></span>
            <span>本次预计提交 <strong>{{ estimatedCount }}</strong></span>
          </div>
        </template>

        <div class="transfer-skip-row">
          <el-checkbox v-model="skipExistingSales">
            自动跳过已有在岗销售跟进的客户（推荐，避免重复打扰客户）
          </el-checkbox>
        </div>
      </section>

      <section class="transfer-block">
        <div class="transfer-block__head">
          <div class="transfer-block__title">2. 选择接替的在岗销售（选 1 人整包，选多人自动轮询均分）</div>
          <div class="transfer-block__tools">
            <el-button
              v-if="deptFilterId && filteredTakeovers.length"
              link
              type="primary"
              size="small"
              @click="selectAllPrimaryInDepartment"
            >
              全选本部门主号
            </el-button>
            <el-button
              v-if="selectedTakeoverUids.length"
              link
              size="small"
              @click="selectedTakeoverUids = []"
            >
              清空已选
            </el-button>
          </div>
        </div>

        <div class="transfer-takeover-filters">
          <el-tree-select
            v-if="departmentTree.length"
            v-model="deptFilterId"
            :data="departmentTree"
            :props="{ label: 'name', children: 'children' }"
            node-key="id"
            check-strictly
            :render-after-expand="false"
            :default-expanded-keys="defaultExpandedDepartmentIds"
            placeholder="按部门筛选接替销售"
            aria-label="筛选接替部门"
            filterable
            clearable
            popper-class="order-register-tree-popper"
            class="transfer-dept-select"
          />
          <el-select
            v-model="selectedTakeoverUids"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            :max-collapse-tags="3"
            placeholder="选择一位或多位在岗销售（支持姓名/部门搜索）"
            aria-label="在岗接替销售"
            class="transfer-takeover-select"
          >
            <el-option
              v-for="acc in filteredTakeovers"
              :key="acc.userid"
              :value="acc.userid"
              :label="`${acc.employeeName}${acc.departmentName ? ' · ' + acc.departmentName : ''}${acc.primary ? '' : '（副号）'}`"
            >
              <div class="takeover-opt">
                <span>
                  {{ acc.employeeName }}
                  <span v-if="!acc.primary" class="takeover-opt__sub">副号 {{ acc.userid }}</span>
                </span>
                <span v-if="acc.departmentName" class="takeover-opt__dept">
                  {{ acc.departmentName }}
                </span>
              </div>
            </el-option>
          </el-select>
        </div>

        <div v-if="distributionPreview.length" class="transfer-preview">
          <span class="transfer-preview__label">分配预览：</span>
          <span
            v-for="item in distributionPreview"
            :key="item.account.userid"
            class="transfer-preview__chip"
          >
            {{ item.account.employeeName }}
            <small v-if="item.account.departmentName">{{ item.account.departmentName }}</small>
            <strong>{{ item.count }} 人</strong>
          </span>
        </div>
      </section>

      <div class="transfer-notice">
        <el-icon class="transfer-notice__icon"><WarningFilled /></el-icon>
        <div>
          提交后将通过企业微信官方离职继承接口下发分配，客户微信侧会收到服务变更通知，<strong>24 小时内未拒绝将自动完成接替</strong>。发起后无法通过接口撤回，请核对接收销售后再提交。
        </div>
      </div>

      <el-alert v-if="submitError" :title="submitError" type="error" :closable="false" show-icon />
    </div>

    <template #footer>
      <el-button :disabled="submitting" @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" :disabled="!canSubmit" @click="confirmTransfer">
        确认分配{{ estimatedCount > 0 ? `（预计 ${estimatedCount} 人）` : '' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.transfer-dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.transfer-dialog__modes {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  background: #f1f5f9;
  border-radius: 8px;
  align-self: flex-start;
}

.transfer-dialog__mode {
  border: 0;
  background: transparent;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
  cursor: pointer;

  &.is-active {
    background: #ffffff;
    color: #0f172a;
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
}

.transfer-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__title {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
  }

  &__tools {
    display: flex;
    align-items: center;
    gap: 8px;
  }
}

.transfer-full {
  width: 100%;
}

.transfer-summary {
  font-size: 13px;
  color: #334155;

  strong {
    color: #2563eb;
    font-size: 15px;
  }
}

.transfer-departed-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12.5px;
  color: #64748b;
  font-variant-numeric: tabular-nums;

  strong {
    color: #0f172a;
    margin-left: 3px;
  }
}

.transfer-skip-row {
  padding-top: 2px;
}

.transfer-takeover-filters {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.transfer-dept-select {
  width: 190px;
  flex: 0 0 auto;
}

.transfer-takeover-select {
  flex: 1 1 260px;
  min-width: 0;
}

.departed-opt,
.takeover-opt {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.departed-opt__name em {
  font-style: normal;
  margin-left: 6px;
  font-size: 12px;
  color: #64748b;
}

.departed-opt__meta,
.takeover-opt__dept {
  font-size: 12px;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.takeover-opt__sub {
  margin-left: 6px;
  font-size: 11.5px;
  color: #b45309;
}

.transfer-preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 12px;

  &__label {
    color: #64748b;
  }

  &__chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 999px;
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;

    small {
      color: #64748b;
    }

    strong {
      font-variant-numeric: tabular-nums;
    }
  }
}

.transfer-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #fffbeb;
  border: 1px solid #fde68a;
  color: #92400e;
  font-size: 12.5px;
  line-height: 1.55;

  &__icon {
    margin-top: 2px;
    flex: none;
    color: #d97706;
  }
}
</style>
