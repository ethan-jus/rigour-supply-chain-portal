<template>
  <el-button
    text
    :icon="Download"
    aria-label="我的导出"
    title="我的导出"
    @click="showExports = true"
  >
    <span class="export-label">我的导出</span>
  </el-button>
  <el-drawer v-model="showExports" title="我的导出" size="min(480px, 100vw)" append-to-body>
    <div class="export-heading">
      <span>生成期间可离开页面，完成后请在 24 小时内下载。</span>
      <el-button link type="primary" :loading="loading" @click="refresh">刷新</el-button>
    </div>
    <p v-if="error" role="alert" class="warning">{{ error }}</p>
    <el-empty
      v-if="!rows.length && !error"
      :description="loading ? '正在获取任务' : '暂无导出任务'"
    />
    <article v-for="row in rows" :key="row.id" class="export-row">
      <div class="export-heading">
        <strong>{{ row.name }}</strong>
        <span :class="{ warning: row.state === 'FAILED', success: row.state === 'READY' }">{{
          labels[row.state]
        }}</span>
      </div>
      <div class="export-heading details">
        <span>{{ new Date(row.created).toLocaleString('zh-CN', { hour12: false }) }}</span>
        <span v-if="row.total"
          >{{ row.done.toLocaleString() }} / {{ row.total.toLocaleString() }} 行</span
        >
      </div>
      <el-progress
        v-if="row.state === 'RUNNING'"
        :percentage="row.total ? Math.min(99, Math.floor((100 * row.done) / row.total)) : 0"
        :indeterminate="!row.total"
        :show-text="false"
      />
      <p v-if="row.message" class="warning">{{ row.message }}</p>
      <div class="buttons">
        <el-button
          v-if="row.state === 'READY'"
          size="small"
          type="primary"
          :loading="busy === row.id"
          :disabled="!!busy"
          @click="act(row, 'download')"
          >下载 · {{ formatSize(row.bytes) }}</el-button
        >
        <el-button
          v-else-if="active(row)"
          size="small"
          :disabled="!!busy"
          @click="act(row, 'cancel')"
          >取消任务</el-button
        >
        <el-button
          v-else-if="retryExport(row.id)"
          size="small"
          :disabled="!!busy"
          @click="act(row, 'retry')"
          >重新导出</el-button
        >
      </div>
    </article>
  </el-drawer>
</template>
<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue'
import { Download } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import {
  cancelExport,
  downloadExport,
  myExports,
  type ExportDomain,
  type ExportStatus,
} from '@/api/core/export-tasks'
import {
  showExports,
  submitExport,
  exportRevision,
  retryExport,
  resetExports,
} from '@/utils/export-center'
import { downloadBlob } from '@/utils/file-download'
import { toast } from '@/utils/feedback'
type Row = ExportStatus & { source: ExportDomain }
const auth = useAuthStore()
const rows = ref<Row[]>([])
const error = ref(''),
  busy = ref(''),
  loading = ref(false)
const labels = {
  QUEUED: '排队中',
  RUNNING: '生成中',
  READY: '可下载',
  FAILED: '生成失败',
  CANCELLED: '已取消',
}
const active = (r: Row) => r.state === 'QUEUED' || r.state === 'RUNNING'
const formatSize = (n: number) =>
  n < 1048576 ? Math.ceil(n / 1024) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
let timer: ReturnType<typeof setTimeout> | undefined
let version = 0,
  owner = 0
function stop() {
  version++
  clearTimeout(timer)
  loading.value = false
}
function clear() {
  owner++
  stop()
  rows.value = []
  error.value = ''
  busy.value = ''
  resetExports()
}
watch(() => JSON.stringify([auth.user?.tenantId, auth.user?.id, auth.user?.permissions]), clear)
watch(
  [showExports, exportRevision],
  () => {
    if (showExports.value) void refresh()
    else stop()
  },
  { immediate: true },
)
onBeforeUnmount(clear)
async function refresh() {
  stop()
  const current = version
  loading.value = true
  const domains: ExportDomain[] = ['orders', 'sales']
  const result = await Promise.allSettled(
    domains.map(async (source) => (await myExports(source)).map((t) => ({ ...t, source }))),
  )
  if (version !== current) return
  rows.value = result
    .flatMap((x) => (x.status === 'fulfilled' ? x.value : []))
    .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
  error.value = result.some((x) => x.status === 'rejected')
    ? '部分任务暂时无法读取，请刷新重试。'
    : ''
  loading.value = false
  if (rows.value.some(active) && showExports.value) timer = setTimeout(refresh, 5000)
}
async function act(row: Row, operation: 'retry' | 'cancel' | 'download') {
  if (busy.value) return
  busy.value = row.id
  const current = owner
  try {
    if (operation === 'download') {
      const blob = await downloadExport(row.source, row.id)
      if (owner !== current) return
      if (!(blob instanceof Blob) || blob.size !== row.bytes)
        throw new Error('文件不完整，请重新下载')
      downloadBlob(blob, row.name.replace(/(\.[^.]+)$/, '-' + row.id.slice(0, 8) + '$1'))
    } else if (operation === 'cancel') {
      await cancelExport(row.source, row.id)
      if (current === owner && showExports.value) await refresh()
    } else {
      const submit = retryExport(row.id)
      if (submit) await submitExport(submit)
    }
  } catch (e) {
    if (current === owner) toast.error(e, '操作失败，请稍后重试')
  } finally {
    if (current === owner) busy.value = ''
  }
}
</script>
<style scoped>
.export-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  line-height: 1.6;
}
.export-heading strong {
  font-size: 15px;
  color: var(--el-text-color-primary);
}
.export-row {
  padding: 20px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.details {
  margin: 8px 0;
}
.buttons {
  display: flex;
  justify-content: flex-end;
  margin-top: 12px;
}
.warning {
  color: var(--el-color-danger);
  font-size: 13px;
}
.success {
  color: var(--el-color-success);
}
@media (max-width: 1200px) {
  .export-label {
    display: none;
  }
}
</style>
