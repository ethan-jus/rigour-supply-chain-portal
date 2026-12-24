<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { apiClient } from '@/api/core/client'

interface SceneIssue { id: string; phase: string; reason: string | null; attempts: number; delay: number; revision: number }
interface SceneSummary { occupied: number; limit: number; backlog: number; unknown: number; issues: SceneIssue[]; retry: boolean }
const props = defineProps<{ scope: string }>()
const pinia = getActivePinia()
const auth = pinia ? useAuthStore(pinia) : null
const visible = computed(() => !!props.scope && !!auth?.hasPermission('integration:wecom-scene:read'))
const retry = computed(() => !!auth?.hasPermission('integration:wecom-scene:retry') && summary.value?.retry)
const summary = ref<SceneSummary>()
const busy = ref(false)
const error = ref(false)
const root = '/integration/wecom/scenes'
const names: Record<string, string> = {
  UNKNOWN: '创建结果待核查', CREATING: '正在创建', READY: '待回收', WORKING: '正在回收', DEAD: '回收暂停',
}
let version = 0
async function load(issue?: SceneIssue) {
  if (busy.value || !visible.value || (issue && (!retry.value || issue.phase !== 'DEAD'))) return
  const scopeId = props.scope
  const current = ++version
  busy.value = true
  error.value = false
  try {
    if (issue) {
      await apiClient.post(root + '/' + issue.id + '/retry', { scopeId, revision: issue.revision })
      if (current !== version) return
    }
    const report = await apiClient.get<SceneSummary>(root, { params: { scopeId }, stayOnUnauthorized: true })
    if (current === version) summary.value = report
  } catch {
    if (current === version) {
      summary.value = undefined
      error.value = true
    }
  } finally {
    if (current === version) busy.value = false
  }
}
watch(() => [props.scope, auth?.user?.tenantId, auth?.user?.id, auth?.user?.permissions?.join(','), visible.value], () => {
  version++
  summary.value = undefined
  busy.value = error.value = false
  if (visible.value) void load()
}, { immediate: true, flush: 'sync' })
onBeforeUnmount(() => { version++ })
</script>

<template>
  <section v-if="visible" class="scene" aria-label="拜访场景码运维">
    <div class="heading">
      <strong>拜访场景码</strong>
      <span v-if="summary">应用占用 {{ summary.occupied }} / {{ summary.limit }}　当前范围待回收 {{ summary.backlog }}　待核查 {{ summary.unknown }}</span>
      <el-button link type="primary" :loading="busy" @click="load()">刷新场景码</el-button>
    </div>
    <el-alert v-if="error" type="warning" title="暂时无法读取场景码，请刷新并检查权限" :closable="false" />
    <template v-if="summary">
      <el-alert v-if="summary.unknown" type="warning" :closable="false"
        title="创建结果不明的配置仍占用额度。请核对企微后台，系统不会自动补建。" />
      <el-table v-if="summary.issues.length" :data="summary.issues" max-height="270" size="small">
        <el-table-column label="本地场景号" min-width="180">
          <template #default="{ row }">{{ row.id.slice(0, 8) }}</template>
        </el-table-column>
        <el-table-column label="处理状态" min-width="160">
          <template #default="{ row }">{{ names[row.phase] || '待核查' }}</template>
        </el-table-column>
        <el-table-column label="距申请" min-width="106">
          <template #default="{ row }">{{ Math.floor(row.delay / 1000) }} 秒</template>
        </el-table-column>
        <el-table-column prop="attempts" label="尝试次数" />
        <el-table-column label="原因" min-width="156">
          <template #default="{ row }">{{ row.reason === 'DELETE_UNVERIFIED' ? '未能确认删除结果' : '—' }}</template>
        </el-table-column>
        <el-table-column v-if="retry" label="操作" width="120">
          <template #default="{ row }">
            <el-button v-if="row.phase === 'DEAD'" link type="primary" :disabled="busy" @click="load(row as SceneIssue)">重试回收</el-button>
          </template>
        </el-table-column>
      </el-table>
      <small v-if="summary.issues.length >= 100">优先展示暂停回收及最早申请的 100 条记录</small>
    </template>
  </section>
</template>

<style scoped>
.scene { padding: 12px 16px; background: var(--el-bg-color); border: 1px solid var(--el-border-color-light); border-radius: 8px; }
.heading { display: flex; gap: 16px; align-items: center; flex-wrap: wrap; font-size: 14px; }
.heading span, small { color: var(--el-text-color-secondary); }
</style>
