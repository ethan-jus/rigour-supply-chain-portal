<script setup lang="ts">
import { ref, watch } from 'vue'
import { toast } from '@/utils/feedback'
import { CopyDocument, Refresh } from '@element-plus/icons-vue'
import { wecomGroups, type GroupInviteView } from '@/api/core/wecom-customers'
import { formatDateTime } from './crm-format'

const props = defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const loading = ref(false)
const invites = ref<GroupInviteView[]>([])
const error = ref('')

function statusLabel(status: string) {
  if (status === 'CREATED') return '已建群'
  if (status === 'NOTIFIED') return '已推卡片待建群'
  if (status === 'NOTIFY_FAILED') return '卡片推送失败'
  return status
}

function statusTone(status: string) {
  if (status === 'CREATED') return 'is-emerald'
  if (status === 'NOTIFIED') return 'is-blue'
  return 'is-danger'
}

async function loadInvites() {
  loading.value = true
  error.value = ''
  try {
    invites.value = await wecomGroups.invites(30)
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '读取拉群记录失败'
  } finally {
    loading.value = false
  }
}

async function copyUrl(url: string) {
  try {
    await navigator.clipboard.writeText(url)
    toast.success('已复制企微建群链接')
  } catch {
    toast.error('复制失败，请手动复制')
  }
}

function openUrl(url: string) {
  window.open(url, '_blank', 'noopener')
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) void loadInvites()
  },
)
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="一键拉群记录"
    size="min(820px, 96vw)"
    class="crm-directory-drawer"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="gd-wrap">
      <div class="gd-head">
        <span class="gd-head__desc">共 {{ invites.length }} 条近期拉群记录</span>
        <el-button size="small" :icon="Refresh" :loading="loading" @click="loadInvites">
          刷新
        </el-button>
      </div>

      <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon />
      <el-empty v-else-if="!loading && !invites.length" description="暂无一键拉群记录" />

      <div v-else v-loading="loading" class="gd-list">
        <article v-for="item in invites" :key="item.id" class="gd-card">
          <div class="gd-card__top">
            <div class="gd-card__title">
              <strong>{{ item.groupName }}</strong>
              <span class="gd-pill" :class="statusTone(item.status)">
                {{ statusLabel(item.status) }}
              </span>
            </div>
            <span class="gd-time">{{ formatDateTime(item.createdAt) }}</span>
          </div>

          <div class="gd-meta">
            <span>
              对接销售：<b>{{ item.salesName || item.salesUserid }}</b>
              <small v-if="item.salesDepartmentName">（{{ item.salesDepartmentName }}）</small>
            </span>
            <span>发起人：<b>{{ item.creatorName || '管理员' }}</b></span>
            <span v-if="item.completedAt">
              建群时间：<b>{{ formatDateTime(item.completedAt) }}</b>
            </span>
          </div>

          <div class="gd-row">
            <span class="gd-label">内部成员</span>
            <div class="gd-chips">
              <span v-for="n in item.memberNames" :key="n" class="gd-chip is-blue">{{ n }}</span>
            </div>
          </div>

          <div class="gd-row">
            <span class="gd-label">外部客户 ({{ item.customerCount }})</span>
            <div class="gd-chips">
              <span
                v-for="c in item.customers.slice(0, 8)"
                :key="c.identityId"
                class="gd-chip is-emerald"
              >
                {{ c.name }}
              </span>
              <span v-if="item.customers.length > 8" class="gd-muted">
                等 {{ item.customers.length }} 位
              </span>
            </div>
          </div>

          <div v-if="item.notifyErrcode !== 0 && item.notifyErrmsg" class="gd-err">
            {{ item.notifyErrmsg }}
          </div>

          <div class="gd-actions">
            <el-button size="small" :icon="CopyDocument" @click="copyUrl(item.launchUrl)">
              复制建群链接
            </el-button>
            <el-button
              v-if="item.status !== 'CREATED'"
              size="small"
              type="primary"
              plain
              @click="openUrl(item.launchUrl)"
            >
              打开建群页
            </el-button>
          </div>
        </article>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped lang="scss">
.gd-wrap {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 100%;
  background: #f8fafc;
}

.gd-head {
  display: flex;
  align-items: center;
  justify-content: space-between;

  &__desc {
    font-size: 12.5px;
    color: #64748b;
  }
}

.gd-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gd-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 9px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__title {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    color: #0f172a;
  }
}

.gd-time {
  font-size: 12px;
  color: #64748b;
  font-variant-numeric: tabular-nums;
}

.gd-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  font-size: 12px;
  color: #64748b;

  b {
    color: #334155;
    font-weight: 600;
  }

  small {
    color: #64748b;
  }
}

.gd-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.gd-label {
  flex: 0 0 76px;
  font-size: 12px;
  color: #64748b;
  line-height: 22px;
}

.gd-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.gd-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;

  &.is-blue { background: #eff6ff; color: #1d4ed8; }
  &.is-emerald { background: #ecfdf5; color: #047857; }
}

.gd-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 500;

  &.is-emerald { background: #ecfdf5; color: #047857; }
  &.is-blue { background: #eff6ff; color: #1d4ed8; }
  &.is-danger { background: #fef2f2; color: #b91c1c; }
}

.gd-err {
  font-size: 12px;
  color: #b91c1c;
  background: #fef2f2;
  padding: 6px 10px;
  border-radius: 6px;
}

.gd-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
  border-top: 1px solid #f1f5f9;
}

.gd-muted {
  font-size: 12px;
  color: #64748b;
  line-height: 22px;
}
</style>
