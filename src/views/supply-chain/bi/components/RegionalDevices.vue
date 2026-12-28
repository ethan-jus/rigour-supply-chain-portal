<template>
  <a
    v-if="auth.hasPermission('analytics:dashboard:read')"
    class="icon-button"
    aria-label="企微客户统计"
    title="企微客户统计"
    href="#/supply-chain/bi?panel=regional-contacts"
  >
    <DataAnalysis />
  </a>
  <button v-if="permitted" class="icon-button" aria-label="大屏设备" title="大屏设备" @click="open">
    <Monitor />
  </button>
  <el-dialog
    v-if="permitted"
    v-model="visible"
    title="大屏设备"
    width="min(92vw,600px)"
    append-to-body
    destroy-on-close
  >
    <div class="screen-devices">
      <p>
        在展示设备上打开
        <a href="/regional-screen/" target="_blank" rel="noopener noreferrer">区域经营大屏</a
        >，核对现场屏幕上的配对码后绑定。设备只能查看五区对比。
      </p>
      <a href="#/supply-chain/bi?panel=regional-contacts">企微客户统计与经营大区 →</a>
      <form @submit.prevent="bind">
        <el-input
          v-model="name"
          maxlength="60"
          aria-label="设备名称"
          placeholder="设备名称，如一楼展厅"
        />
        <el-input v-model="code" maxlength="30" aria-label="配对码" placeholder="屏幕上的配对码" />
        <el-button native-type="submit" type="primary" :loading="busy" :disabled="!valid"
          >绑定设备</el-button
        >
      </form>
      <div role="status" v-if="error" class="device-error">{{ error }}</div>
      <section v-for="item in devices" :key="item.code">
        <div>
          <strong>{{ item.name }}</strong>
          <small
            >尾号 {{ item.code.slice(-4) }} ·
            {{ item.lastSeen ? '最近连接 ' + seen(item.lastSeen) : '尚未连接' }}</small
          >
        </div>
        <el-popconfirm
          title="确认停用这台大屏？"
          confirm-button-text="停用"
          cancel-button-text="取消"
          @confirm="disable(item.code)"
        >
          <template #reference
            ><el-button type="danger" link :disabled="busy">停用</el-button></template
          >
        </el-popconfirm>
      </section>
      <p v-if="!busy && !devices.length && !error">暂未绑定大屏</p>
    </div>
  </el-dialog>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { DataAnalysis, Monitor } from '@element-plus/icons-vue'
import { apiClient } from '@/api/core/client'
import { useAuthStore } from '@/stores/auth'

interface Device {
  code: string
  name: string
  lastSeen: string | null
}
const endpoint = '/analytics/supply/dashboard/regional-devices'
const auth = useAuthStore()
const permitted = computed(() => auth.hasPermission('analytics:refresh:write'))
const visible = ref(false),
  busy = ref(false)
const name = ref(''),
  code = ref(''),
  error = ref('')
const devices = ref<Device[]>([])
const normalized = computed(() => code.value.replace(/[\s-]/g, '').toUpperCase())
const valid = computed(() => !!name.value.trim() && /^[A-F0-9]{20}$/.test(normalized.value))
function seen(time: string) {
  return new Date(time).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })
}
async function update(action?: 'bind' | 'disable', payload?: { code: string; name?: string }) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (action) {
      const ok = await apiClient.post<boolean>(endpoint + '/' + action, payload, {
        errorFeedback: 'inline',
      })
      if (!ok) {
        error.value =
          action === 'bind' ? '配对码无效或已使用，请重新核对。' : '设备已停用或不存在。'
      } else if (action === 'bind') {
        code.value = ''
        name.value = ''
      }
    }
    devices.value = await apiClient.get<Device[]>(endpoint, {
      cacheBypass: true,
      errorFeedback: 'inline',
    })
  } catch {
    error.value = '设备状态更新失败，请检查权限和网络后重新打开。'
  } finally {
    busy.value = false
  }
}
function open() {
  name.value = code.value = ''
  devices.value = []
  visible.value = true
  void update()
}
function bind() {
  if (valid.value) void update('bind', { name: name.value.trim(), code: normalized.value })
}
function disable(id: string) {
  void update('disable', { code: id })
}
</script>
<style scoped>
.screen-devices {
  display: grid;
  gap: 16px;
  line-height: 1.6;
}
.screen-devices p {
  margin: 0;
}
.screen-devices a {
  color: var(--el-color-primary);
}
.screen-devices form {
  display: grid;
  gap: 10px;
}
.screen-devices section {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1px solid var(--el-border-color-lighter);
  padding-top: 12px;
  overflow-wrap: anywhere;
}
.screen-devices small {
  display: block;
  color: var(--el-text-color-secondary);
}
.device-error {
  color: var(--el-color-danger);
}
</style>
