<script setup lang="ts">
import { ref, watch } from 'vue'
import { toast } from '@/utils/feedback'
import { Refresh, Bell, WarningFilled } from '@element-plus/icons-vue'
import {
  wecomBroadcasts,
  type BroadcastBatchView,
  type BroadcastTaskView,
} from '@/api/core/wecom-customers'
import { formatDateTime } from './crm-format'

const props = defineProps<{
  modelValue: boolean
  initialBatchId?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  deletedDetected: [count: number]
}>()

const loadingList = ref(false)
const loadingDetail = ref(false)
const syncing = ref(false)
const remindingId = ref<string | null>(null)
const batches = ref<BroadcastBatchView[]>([])
const activeBatch = ref<BroadcastBatchView | null>(null)
const error = ref('')

function taskStatusLabel(status: string) {
  if (status === 'SENT') return '已发送'
  if (status === 'PENDING') return '待销售确认发送'
  if (status === 'SUBMIT_FAILED') return '下发失败'
  return status
}

function taskStatusTone(status: string) {
  if (status === 'SENT') return 'is-emerald'
  if (status === 'PENDING') return 'is-amber'
  return 'is-danger'
}

async function loadBatches(targetId?: string) {
  loadingList.value = true
  error.value = ''
  try {
    batches.value = await wecomBroadcasts.batches(30)
    const id = targetId || activeBatch.value?.id || batches.value[0]?.id
    if (id) await selectBatch(id)
    else activeBatch.value = null
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '读取群发记录失败'
  } finally {
    loadingList.value = false
  }
}

async function selectBatch(batchId: string) {
  loadingDetail.value = true
  error.value = ''
  try {
    activeBatch.value = await wecomBroadcasts.batchDetail(batchId)
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '读取群发详情失败'
  } finally {
    loadingDetail.value = false
  }
}

async function syncCurrentBatch() {
  if (!activeBatch.value) return
  syncing.value = true
  error.value = ''
  try {
    const updated = await wecomBroadcasts.syncBatch(activeBatch.value.id)
    activeBatch.value = updated
    batches.value = batches.value.map((b) =>
      b.id === updated.id ? { ...updated, tasks: [], deletedRecipients: [] } : b,
    )
    if (updated.newlyDetectedDeleted > 0) {
      toast.success(
        `已同步企微送达进度，新发现 ${updated.newlyDetectedDeleted} 位客户已删除我们，已同步标记至「已删除/流失」`,
      )
      emit('deletedDetected', updated.newlyDetectedDeleted)
    } else {
      toast.success('已从企业微信同步最新送达进度')
    }
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '刷新企微群发进度失败'
  } finally {
    syncing.value = false
  }
}

async function remind(task: BroadcastTaskView) {
  if (!activeBatch.value) return
  remindingId.value = task.id
  try {
    const res = await wecomBroadcasts.remindTask(activeBatch.value.id, task.id)
    if (res.errcode === 0) {
      toast.success(`已向 ${task.senderName || task.senderUserid} 发送企微催办提醒`)
      task.remindCount = res.remindCount
      task.lastRemindedAt = res.lastRemindedAt
    } else {
      toast.error(res.errmsg || '催办失败')
    }
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    toast.error(err?.response?.data?.message || err?.message || '催办失败')
  } finally {
    remindingId.value = null
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) void loadBatches(props.initialBatchId)
  },
)
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="批量私发消息记录与送达追踪"
    size="min(920px, 96vw)"
    class="crm-directory-drawer"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="b-drawer">
      <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon />

      <div v-if="loadingList && !batches.length" class="b-drawer__empty">正在加载群发记录…</div>
      <el-empty v-else-if="!batches.length" description="暂无批量私发消息记录" />

      <div v-else class="b-drawer__layout">
        <aside class="b-list">
          <button
            v-for="b in batches"
            :key="b.id"
            type="button"
            class="b-item"
            :class="{ 'is-active': activeBatch?.id === b.id }"
            @click="selectBatch(b.id)"
          >
            <div class="b-item__top">
              <strong>{{ b.title }}</strong>
              <span>{{ formatDateTime(b.createdAt) }}</span>
            </div>
            <div class="b-item__meta">
              {{ b.operatorName || '管理员' }} · {{ b.totalSenders }} 位销售 · {{ b.totalCustomers }} 位客户
            </div>
            <div class="b-item__nums">
              <span class="is-emerald">已发销售 {{ b.sentSenders }}/{{ b.acceptedSenders }}</span>
              <span class="is-blue">送达 {{ b.deliveredCustomers }}</span>
              <span v-if="b.deletedCustomers > 0" class="is-danger">
                已删除 {{ b.deletedCustomers }}
              </span>
            </div>
          </button>
        </aside>

        <section v-if="activeBatch" class="b-detail" v-loading="loadingDetail">
          <header class="b-detail__head">
            <div>
              <h4>{{ activeBatch.title }}</h4>
              <div class="b-detail__sub">
                送达 {{ activeBatch.deliveredCustomers }} · 未发送
                {{ activeBatch.undeliveredCustomers }} · 已被客户删除
                <strong :class="{ 'is-danger': activeBatch.deletedCustomers > 0 }">
                  {{ activeBatch.deletedCustomers }}
                </strong>
                · 达接收上限 {{ activeBatch.limitCustomers }}
              </div>
            </div>
            <el-button
              type="primary"
              size="small"
              :icon="Refresh"
              :loading="syncing"
              @click="syncCurrentBatch"
            >
              刷新企微送达进度
            </el-button>
          </header>

          <div class="b-content-card">
            <div v-if="activeBatch.textContent" class="b-content-card__text">
              {{ activeBatch.textContent }}
            </div>
            <div class="b-content-card__tags">
              <span v-if="activeBatch.imageFilename" class="b-pill is-blue">
                海报附件：{{ activeBatch.imageFilename }}
              </span>
              <span v-if="activeBatch.linkTitle" class="b-pill is-blue">
                链接卡片：{{ activeBatch.linkTitle }}
              </span>
              <span class="b-pill is-slate">发起人：{{ activeBatch.operatorName || '管理员' }}</span>
            </div>
          </div>

          <div v-if="activeBatch.deletedRecipients.length > 0" class="b-deleted-alert">
            <div class="b-deleted-alert__head">
              <el-icon><WarningFilled /></el-icon>
              <span>
                本次群发检测到 {{ activeBatch.deletedRecipients.length }} 位客户已将销售删除（非好友发送失败），已自动同步至「已删除/流失」列表：
              </span>
            </div>
            <div class="b-deleted-alert__list">
              <span
                v-for="r in activeBatch.deletedRecipients.slice(0, 24)"
                :key="r.id"
                class="b-deleted-chip"
              >
                {{ r.customerName || '企微客户' }}
                <small>{{ r.displayId }}</small>
              </span>
            </div>
          </div>

          <el-table :data="activeBatch.tasks" size="small" max-height="56vh">
            <el-table-column label="跟进销售" min-width="136">
              <template #default="{ row }">
                <div class="b-sender-cell">
                  <strong>{{ row.senderName || row.senderUserid }}</strong>
                  <small v-if="row.senderDepartmentName">{{ row.senderDepartmentName }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="执行状态" min-width="148">
              <template #default="{ row }">
                <span class="b-pill" :class="taskStatusTone(row.sendStatus)">
                  {{ taskStatusLabel(row.sendStatus) }}
                </span>
                <div v-if="row.submitErrcode !== 0 && row.submitErrmsg" class="b-err-msg">
                  {{ row.submitErrmsg }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="客户数" width="68" align="right" prop="customerCount" />
            <el-table-column label="已送达" width="68" align="right" prop="deliveredCount" />
            <el-table-column label="非好友/已删" width="90" align="right">
              <template #default="{ row }">
                <span :class="{ 'is-danger-num': row.deletedCount > 0 }">
                  {{ row.deletedCount }}
                </span>
              </template>
            </el-table-column>
            <el-table-column label="催办" width="110" align="center">
              <template #default="{ row }">
                <el-button
                  v-if="row.sendStatus === 'PENDING' && row.msgid"
                  link
                  type="primary"
                  size="small"
                  :icon="Bell"
                  :loading="remindingId === row.id"
                  @click="remind(row as BroadcastTaskView)"
                >
                  催办{{ row.remindCount ? `(${row.remindCount}/3)` : '' }}
                </el-button>
                <span v-else class="b-muted">—</span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped lang="scss">
.b-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  min-height: 100%;
  background: #f8fafc;

  &__empty {
    padding: 40px;
    text-align: center;
    color: #64748b;
    font-size: 13px;
  }

  &__layout {
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
}

.b-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.b-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  text-align: left;
  cursor: pointer;

  &.is-active {
    border-color: #2563eb;
    background: #eff6ff;
  }

  &__top {
    display: flex;
    justify-content: space-between;
    gap: 6px;
    font-size: 12.5px;
    color: #0f172a;

    strong {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    span {
      flex: none;
      font-size: 11px;
      color: #64748b;
      font-variant-numeric: tabular-nums;
    }
  }

  &__meta {
    font-size: 11.5px;
    color: #64748b;
  }

  &__nums {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;

    .is-emerald { color: #047857; }
    .is-blue { color: #1d4ed8; }
    .is-danger { color: #b91c1c; }
  }
}

.b-detail {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;

    h4 {
      margin: 0;
      font-size: 14.5px;
      color: #0f172a;
    }
  }

  &__sub {
    margin-top: 3px;
    font-size: 12px;
    color: #64748b;
    font-variant-numeric: tabular-nums;

    strong.is-danger {
      color: #b91c1c;
    }
  }
}

.b-content-card {
  padding: 10px 12px;
  border-radius: 8px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__text {
    font-size: 12.5px;
    color: #334155;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
}

.b-deleted-alert {
  padding: 10px 12px;
  border-radius: 8px;
  background: #fef2f2;
  border: 1px solid #fecaca;
  color: #991b1b;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__head {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.45;
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
}

.b-deleted-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  background: #ffffff;
  border: 1px solid #fca5a5;
  color: #991b1b;
  font-size: 11.5px;

  small {
    color: #b91c1c;
    opacity: 0.8;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
}

.b-sender-cell {
  display: flex;
  flex-direction: column;
  gap: 1px;

  strong {
    font-size: 12.5px;
    color: #0f172a;
  }

  small {
    font-size: 11px;
    color: #64748b;
  }
}

.b-err-msg {
  margin-top: 2px;
  font-size: 11px;
  color: #b91c1c;
  line-height: 1.35;
}

.b-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 500;

  &.is-emerald { background: #ecfdf5; color: #047857; }
  &.is-amber { background: #fffbeb; color: #b45309; }
  &.is-blue { background: #eff6ff; color: #1d4ed8; }
  &.is-danger { background: #fef2f2; color: #b91c1c; }
  &.is-slate { background: #f1f5f9; color: #475569; }
}

.is-danger-num {
  color: #b91c1c;
  font-weight: 700;
}

.b-muted {
  color: #94a3b8;
  font-size: 12px;
}

@media (max-width: 780px) {
  .b-drawer__layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
