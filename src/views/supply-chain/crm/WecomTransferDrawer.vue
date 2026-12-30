<script setup lang="ts">
import { ref, watch } from 'vue'
import { toast } from '@/utils/feedback'
import { Refresh } from '@element-plus/icons-vue'
import {
  wecomTransfers,
  type TransferBatchView,
  type TransferItemView,
} from '@/api/core/wecom-customers'
import { formatDateTime } from './crm-format'

const props = defineProps<{
  modelValue: boolean
  initialBatchId?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  reassign: [item: TransferItemView]
}>()

const loadingList = ref(false)
const loadingDetail = ref(false)
const syncing = ref(false)
const batches = ref<TransferBatchView[]>([])
const activeBatch = ref<TransferBatchView | null>(null)
const error = ref('')

const statusLabels: Record<string, string> = {
  SUBMITTED: '已提交待接替',
  WAITING: '等待客户接替',
  COMPLETED: '已接替完成',
  REJECTED: '客户拒绝',
  LIMIT_EXCEEDED: '接替人达上限',
  SUBMIT_FAILED: '提交失败',
}

function statusTone(status: string) {
  if (status === 'COMPLETED') return 'is-emerald'
  if (status === 'SUBMITTED' || status === 'WAITING') return 'is-blue'
  if (status === 'REJECTED' || status === 'LIMIT_EXCEEDED' || status === 'SUBMIT_FAILED')
    return 'is-danger'
  return 'is-slate'
}

async function loadBatches(targetId?: string) {
  loadingList.value = true
  error.value = ''
  try {
    batches.value = await wecomTransfers.batches(30)
    const id = targetId || activeBatch.value?.id || batches.value[0]?.id
    if (id) await selectBatch(id)
    else activeBatch.value = null
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '读取分配记录失败'
  } finally {
    loadingList.value = false
  }
}

async function selectBatch(batchId: string) {
  loadingDetail.value = true
  error.value = ''
  try {
    activeBatch.value = await wecomTransfers.batchDetail(batchId)
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '读取批次详情失败'
  } finally {
    loadingDetail.value = false
  }
}

async function syncCurrentBatch() {
  if (!activeBatch.value) return
  syncing.value = true
  error.value = ''
  try {
    const updated = await wecomTransfers.syncBatch(activeBatch.value.id)
    activeBatch.value = updated
    batches.value = batches.value.map((b) => (b.id === updated.id ? { ...updated, items: [] } : b))
    toast.success('已从企业微信同步最新接替状态')
  } catch (e: unknown) {
    const err = e as { response?: { data?: { message?: string } }; message?: string }
    error.value = err?.response?.data?.message || err?.message || '刷新企微接替状态失败'
  } finally {
    syncing.value = false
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
    title="离职客户分配记录与接替状态"
    size="min(860px, 96vw)"
    class="crm-directory-drawer"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="transfer-drawer">
      <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon />

      <div v-if="loadingList && !batches.length" class="transfer-drawer__empty">正在加载分配记录…</div>
      <el-empty v-else-if="!batches.length" description="暂无离职客户分配记录" />

      <div v-else class="transfer-drawer__layout">
        <aside class="transfer-batch-list">
          <button
            v-for="b in batches"
            :key="b.id"
            type="button"
            class="transfer-batch-card"
            :class="{ 'is-active': activeBatch?.id === b.id }"
            @click="selectBatch(b.id)"
          >
            <div class="transfer-batch-card__top">
              <strong>{{ b.mode === 'BY_DEPARTED' ? '按离职员工分配' : '勾选批量分配' }}</strong>
              <span class="transfer-batch-card__time">{{ formatDateTime(b.createdAt) }}</span>
            </div>
            <div class="transfer-batch-card__meta">
              操作人：{{ b.operatorName || '管理员' }} · 共 {{ b.totalCount }} 人
            </div>
            <div class="transfer-batch-card__nums">
              <span class="is-emerald">已接替 {{ b.completedCount }}</span>
              <span class="is-blue">待接替 {{ b.waitingCount }}</span>
              <span v-if="b.rejectedCount + b.failedCount > 0" class="is-danger">
                异常 {{ b.rejectedCount + b.failedCount }}
              </span>
            </div>
          </button>
        </aside>

        <section v-if="activeBatch" class="transfer-batch-detail" v-loading="loadingDetail">
          <header class="transfer-detail-head">
            <div>
              <h4>
                批次 #{{ activeBatch.id.slice(-6) }} · 共 {{ activeBatch.totalCount }} 位客户
              </h4>
              <div class="transfer-detail-head__sub">
                提交成功 {{ activeBatch.acceptedCount }} · 已接替 {{ activeBatch.completedCount }} ·
                等待接替 {{ activeBatch.waitingCount }} · 拒绝/达上限 {{ activeBatch.rejectedCount }} ·
                提交失败 {{ activeBatch.failedCount }}
              </div>
            </div>
            <el-button
              type="primary"
              size="small"
              :icon="Refresh"
              :loading="syncing"
              @click="syncCurrentBatch"
            >
              刷新企微接替状态
            </el-button>
          </header>

          <el-table :data="activeBatch.items" size="small" class="transfer-detail-table" max-height="68vh">
            <el-table-column label="客户" min-width="135">
              <template #default="{ row }">
                <div class="td-cust">
                  <strong>{{ row.customerName || '待分配客户' }}</strong>
                  <small>{{ row.displayId }}</small>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="原离职员工" min-width="126">
              <template #default="{ row }">
                <div>{{ row.handoverName || row.handoverUserid }}</div>
                <small v-if="row.handoverDepartmentName" class="td-muted">
                  {{ row.handoverDepartmentName }}
                </small>
              </template>
            </el-table-column>
            <el-table-column label="接替销售" min-width="126">
              <template #default="{ row }">
                <div>{{ row.takeoverName || row.takeoverUserid }}</div>
                <small v-if="row.takeoverDepartmentName" class="td-muted">
                  {{ row.takeoverDepartmentName }}
                </small>
              </template>
            </el-table-column>
            <el-table-column label="接替状态" min-width="165">
              <template #default="{ row }">
                <span class="status-pill" :class="statusTone(row.status)">
                  {{ statusLabels[row.status] ?? row.status }}
                </span>
                <div v-if="row.errmsg" class="td-msg">{{ row.errmsg }}</div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="70" align="center">
              <template #default="{ row }">
                <el-button
                  v-if="['REJECTED', 'LIMIT_EXCEEDED', 'SUBMIT_FAILED'].includes(row.status)"
                  link
                  type="primary"
                  size="small"
                  @click="emit('reassign', row)"
                >
                  改派
                </el-button>
                <span v-else class="td-muted">—</span>
              </template>
            </el-table-column>
          </el-table>
        </section>
      </div>
    </div>
  </el-drawer>
</template>

<style scoped lang="scss">
.transfer-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  min-height: 100%;
  background: #f8fafc;
}

.transfer-drawer__empty {
  padding: 40px;
  text-align: center;
  color: #64748b;
  font-size: 13px;
}

.transfer-drawer__layout {
  display: grid;
  grid-template-columns: 240px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.transfer-batch-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.transfer-batch-card {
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
  }

  &__time {
    font-size: 11px;
    color: #64748b;
    font-variant-numeric: tabular-nums;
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

.transfer-batch-detail {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 12px;
  min-width: 0;
}

.transfer-detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;

  h4 {
    margin: 0;
    font-size: 14px;
    color: #0f172a;
  }

  &__sub {
    margin-top: 2px;
    font-size: 12px;
    color: #64748b;
    font-variant-numeric: tabular-nums;
  }
}

.td-cust {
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
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
}

.td-muted {
  font-size: 11.5px;
  color: #64748b;
}

.td-msg {
  margin-top: 2px;
  font-size: 11px;
  color: #64748b;
  line-height: 1.35;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 500;

  &.is-emerald { background: #ecfdf5; color: #047857; }
  &.is-blue { background: #eff6ff; color: #1d4ed8; }
  &.is-danger { background: #fef2f2; color: #b91c1c; }
  &.is-slate { background: #f1f5f9; color: #475569; }
}

@media (max-width: 780px) {
  .transfer-drawer__layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
