<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from '@/utils/feedback'
import { CopyDocument, CircleCheckFilled, InfoFilled } from '@element-plus/icons-vue'
import {
  wecomGroups,
  type Customer,
  type GroupInviteView,
  type GroupMemberOption,
} from '@/api/core/wecom-customers'

const props = defineProps<{
  modelValue: boolean
  selectedRows: Customer[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  created: [invite: GroupInviteView]
}>()

const loadingMembers = ref(false)
const currentOperator = ref<GroupMemberOption | null>(null)
const members = ref<GroupMemberOption[]>([])
const selectedSalesUserid = ref<string>('')
const extraMemberUserids = ref<string[]>([])
const groupName = ref('')
const submitting = ref(false)
const submitError = ref('')
const createdInvite = ref<GroupInviteView | null>(null)

const activeSalesCandidates = computed(() => {
  // 不限销售：把客户当前有效跟进人排在最前面，其余所有企微有效成员也全部可选
  const names = new Set<string>()
  for (const row of props.selectedRows) {
    for (const f of row.visibleFollowSummary) {
      if (f.state !== 'UNASSIGNED' && f.employeeName) names.add(f.employeeName)
    }
  }
  const matched = members.value.filter((m) => names.has(m.name))
  const rest = members.value.filter((m) => !names.has(m.name))
  return [...matched, ...rest]
})

const mergedMemberUids = computed(() => {
  const set = new Set<string>()
  if (selectedSalesUserid.value) set.add(selectedSalesUserid.value)
  if (currentOperator.value?.userid) set.add(currentOperator.value.userid)
  for (const uid of extraMemberUserids.value) set.add(uid)
  return Array.from(set)
})

const totalGroupSize = computed(() => mergedMemberUids.value.length + props.selectedRows.length)

const defaultGroupName = computed(() => {
  const first = props.selectedRows[0]?.profile?.nickname?.trim() || '客户'
  if (props.selectedRows.length <= 1) return `瑞盖服务群-${first}`
  return `瑞盖服务群-${first}等${props.selectedRows.length}位`
})

const canSubmit = computed(
  () =>
    !submitting.value &&
    props.selectedRows.length > 0 &&
    props.selectedRows.length <= 35 &&
    totalGroupSize.value <= 40,
)

async function loadMembers() {
  loadingMembers.value = true
  try {
    const ctx = await wecomGroups.members()
    currentOperator.value = ctx.currentOperator ?? null
    members.value = ctx.members ?? []
    // 自动匹配客户当前任意有效对接人（不限销售，包含其他企微账号）
    const firstOwnerName = props.selectedRows
      .flatMap((r) => r.visibleFollowSummary)
      .find((f) => f.state !== 'UNASSIGNED' && f.employeeName)?.employeeName
    if (firstOwnerName) {
      const hit = members.value.find((m) => m.name === firstOwnerName && m.primary)
        ?? members.value.find((m) => m.name === firstOwnerName)
      selectedSalesUserid.value = hit?.userid ?? ''
    } else {
      selectedSalesUserid.value = currentOperator.value?.userid ?? ''
    }
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    submitError.value = err?.response?.data?.message || err?.message || '读取企微成员列表失败'
  } finally {
    loadingMembers.value = false
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    submitError.value = ''
    createdInvite.value = null
    extraMemberUserids.value = []
    groupName.value = defaultGroupName.value
    void loadMembers()
  },
)

async function submitInvite() {
  if (!canSubmit.value) return
  submitting.value = true
  submitError.value = ''
  try {
    const invite = await wecomGroups.invite({
      identityIds: props.selectedRows.map((r) => r.identityId),
      salesUserid: selectedSalesUserid.value || undefined,
      memberUserids: mergedMemberUids.value,
      groupName: groupName.value.trim() || defaultGroupName.value,
    })
    createdInvite.value = invite
    if (invite.status === 'NOTIFIED') {
      toast.success(`已向客户对接人 ${invite.salesName || invite.salesUserid} 推送企微一键建群卡片`)
    } else {
      toast.error(invite.notifyErrmsg || '拉群任务已生成，但推送企微卡片失败，请复制链接发送给对接人')
    }
    emit('created', invite)
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    submitError.value = err?.response?.data?.message || err?.message || '发起一键拉群失败'
  } finally {
    submitting.value = false
  }
}

async function copyLaunchUrl() {
  if (!createdInvite.value) return
  try {
    await navigator.clipboard.writeText(createdInvite.value.launchUrl)
    toast.success('已复制建群链接，发给对接销售在企业微信中点开即可建群')
  } catch {
    toast.error('复制失败，请手动选中链接复制')
  }
}

function openLaunchUrl() {
  if (!createdInvite.value) return
  window.open(createdInvite.value.launchUrl, '_blank', 'noopener')
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="一键拉群（自动建群并命名）"
    width="min(650px, 95vw)"
    :close-on-click-modal="!submitting"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-if="createdInvite" class="g-result">
      <div class="g-result__head">
        <el-icon class="g-result__icon"><CircleCheckFilled /></el-icon>
        <div>
          <h4>{{ createdInvite.status === 'NOTIFIED' ? '已发送企微建群卡片' : '拉群任务已创建' }}</h4>
          <p>{{ createdInvite.notifyErrmsg }}</p>
        </div>
      </div>

      <div class="g-result__card">
        <div class="g-kv">
          <span>群聊名称</span>
          <strong>{{ createdInvite.groupName }}</strong>
        </div>
        <div class="g-kv">
          <span>建群执行人（客户对接人）</span>
          <strong>
            {{ createdInvite.salesName }}
            <small v-if="createdInvite.salesDepartmentName">
              · {{ createdInvite.salesDepartmentName }}
            </small>
          </strong>
        </div>
        <div class="g-kv">
          <span>自动拉入内部成员</span>
          <div class="g-tags">
            <span v-for="name in createdInvite.memberNames" :key="name" class="g-chip is-blue">
              {{ name }}
            </span>
          </div>
        </div>
        <div class="g-kv">
          <span>自动拉入外部客户（{{ createdInvite.customerCount }} 位）</span>
          <div class="g-tags">
            <span v-for="c in createdInvite.customers" :key="c.identityId" class="g-chip is-emerald">
              {{ c.name }}
            </span>
          </div>
        </div>
        <div class="g-kv">
          <span>企微专属建群链接</span>
          <div class="g-url-row">
            <code>{{ createdInvite.launchUrl }}</code>
            <el-button size="small" :icon="CopyDocument" @click="copyLaunchUrl">复制</el-button>
          </div>
        </div>
      </div>
    </div>

    <div v-else v-loading="loadingMembers" class="g-form">
      <section class="g-block">
        <div class="g-block__title">1. 已选外部客户（{{ selectedRows.length }} 位）</div>
        <div class="g-tags">
          <span v-for="row in selectedRows.slice(0, 12)" :key="row.identityId" class="g-chip is-emerald">
            {{ row.profile?.nickname || '企微客户' }}
            <small>{{ row.profile?.displayId }}</small>
          </span>
          <span v-if="selectedRows.length > 12" class="g-muted">
            等共 {{ selectedRows.length }} 位客户
          </span>
        </div>
      </section>

      <section class="g-block">
        <div class="g-block__title">2. 客户对接人（自动匹配，接收企微卡片并建群）</div>
        <el-select
          v-model="selectedSalesUserid"
          filterable
          clearable
          placeholder="默认自动匹配客户当前企微对接人（不限岗位）"
          class="g-full"
        >
          <el-option
            v-for="m in activeSalesCandidates"
            :key="m.userid"
            :value="m.userid"
            :label="`${m.name}${m.departmentName ? ' · ' + m.departmentName : ''}${m.primary ? '' : '（副号）'}`"
          />
        </el-select>
      </section>

      <section class="g-block">
        <div class="g-block__head">
          <span class="g-block__title">3. 群内内部成员（自动含对接人与已关联企微的登录人，可不选）</span>
          <span class="g-quota" :class="{ 'is-over': totalGroupSize > 40 }">
            群成员合计 {{ totalGroupSize }} / 40 人
          </span>
        </div>
        <div v-if="currentOperator" class="g-auto-members">
          <span class="g-chip is-blue">
            拉群人：{{ currentOperator.name }}（已自动加入）
          </span>
        </div>
        <el-select
          v-model="extraMemberUserids"
          multiple
          filterable
          collapse-tags
          collapse-tags-tooltip
          :max-collapse-tags="4"
          placeholder="选填：可追加其他内部协同成员（管理员可不选直接建群）"
          class="g-full"
        >
          <el-option
            v-for="m in members"
            :key="m.userid"
            :value="m.userid"
            :label="`${m.name}${m.departmentName ? ' · ' + m.departmentName : ''}`"
          />
        </el-select>
      </section>

      <section class="g-block">
        <div class="g-block__title">4. 自动群聊名称</div>
        <el-input
          v-model="groupName"
          maxlength="60"
          show-word-limit
          placeholder="自动创建的群聊名称"
        />
      </section>

      <div class="g-tip">
        <el-icon class="g-tip__icon"><InfoFilled /></el-icon>
        <div>
          按照企业微信官方合规规则，后台将立刻向<strong>客户对接人</strong>推送一张企微建群卡片；对接人在企微点击卡片后，将自动唤起 <strong>企微一键建群</strong> 并预填好上述内部成员、外部客户与群聊名称，一步完成建群。
        </div>
      </div>

      <el-alert v-if="submitError" :title="submitError" type="error" :closable="false" show-icon />
    </div>

    <template #footer>
      <template v-if="createdInvite">
        <el-button @click="openLaunchUrl">打开建群页</el-button>
        <el-button type="primary" @click="emit('update:modelValue', false)">完成</el-button>
      </template>
      <template v-else>
        <el-button :disabled="submitting" @click="emit('update:modelValue', false)">取消</el-button>
        <el-button type="primary" :loading="submitting" :disabled="!canSubmit" @click="submitInvite">
          发送一键拉群卡片
        </el-button>
      </template>
    </template>
  </el-dialog>
</template>

<style scoped lang="scss">
.g-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.g-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 11px 13px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__title {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
  }
}

.g-full {
  width: 100%;
}

.g-quota {
  font-size: 12px;
  font-weight: 600;
  color: #047857;
  font-variant-numeric: tabular-nums;

  &.is-over {
    color: #b91c1c;
  }
}

.g-auto-members,
.g-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.g-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;

  small {
    opacity: 0.75;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  &.is-blue { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
  &.is-emerald { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
  &.is-slate { background: #f1f5f9; color: #475569; }
}

.g-muted {
  font-size: 12px;
  color: #64748b;
}

.g-tip {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #eff6ff;
  border: 1px solid #bfdbfe;
  color: #1e40af;
  font-size: 12px;
  line-height: 1.5;

  &__icon {
    margin-top: 2px;
    flex: none;
  }
}

.g-result {
  display: flex;
  flex-direction: column;
  gap: 14px;

  &__head {
    display: flex;
    align-items: flex-start;
    gap: 10px;

    h4 {
      margin: 0;
      font-size: 15px;
      color: #0f172a;
    }

    p {
      margin: 4px 0 0;
      font-size: 12.5px;
      color: #64748b;
    }
  }

  &__icon {
    font-size: 26px;
    color: #10b981;
    flex: none;
  }

  &__card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: 8px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
  }
}

.g-kv {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12.5px;

  > span {
    color: #64748b;
    font-size: 11.5px;
  }

  strong {
    color: #0f172a;

    small {
      font-weight: 400;
      color: #64748b;
    }
  }
}

.g-url-row {
  display: flex;
  align-items: center;
  gap: 8px;

  code {
    flex: 1 1 auto;
    min-width: 0;
    padding: 5px 8px;
    border-radius: 6px;
    background: #ffffff;
    border: 1px solid #cbd5e1;
    font-size: 11.5px;
    color: #334155;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
