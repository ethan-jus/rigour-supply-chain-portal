<script setup lang="ts">
import { onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import type { ContactView } from '@/api/core/crm-store-contacts'
import { channelLabel, profile, safeAvatar, stateLabel, type Identity, type Status } from './wecom-status'

const props = defineProps<{ row?: Status; view: ContactView; storeId?: string }>()
const broken = ref(new Set<string>())
const detail = ref<Identity>()
const message = ref('')
const busy = ref(false)
let request: AbortController | undefined
let timer = 0, expires = 0
function clear() {
  request?.abort()
  window.clearTimeout(timer)
  detail.value = undefined
  message.value = ''
  busy.value = false
  expires = 0
}
watch(() => [props.row, props.view, props.storeId], () => { clear(); broken.value.clear() }, { flush: 'sync' })
onBeforeUnmount(clear)
onDeactivated(clear)
async function open(id: string) {
  clear()
  const current = new AbortController()
  request = current
  busy.value = true
  try {
    const result = await profile(id, props.view, props.storeId, current.signal)
    if (current.signal.aborted || document.hidden) return
    detail.value = result.item
    expires = result.until
    timer = window.setTimeout(clear, expires - Date.now())
  } catch { if (!current.signal.aborted) message.value = '资料已失效，请刷新后重试' }
  finally { if (!current.signal.aborted) busy.value = false }
}
async function copyId() {
  const current = detail.value
  if (!current?.profile.canCopy || !current.profile.externalUserId || Date.now() >= expires) return clear()
  try {
    await navigator.clipboard.writeText(current.profile.externalUserId)
    if (detail.value === current) message.value = '已复制客户企微 ID'
  } catch { if (detail.value === current) message.value = '复制失败，请手动选中上方 ID' }
}
</script>

<template>
  <div class="identity">
    <div v-for="person in row?.identities" :key="person.id" class="identity-line">
      <img v-if="safeAvatar(person.profile.avatarUrl) && !broken.has(person.id)"
        :src="safeAvatar(person.profile.avatarUrl)" referrerpolicy="no-referrer" alt="" @error="broken.add(person.id)" />
      <span v-else class="initial" aria-hidden="true">{{ person.profile.nickname?.slice(0,1) || '企' }}</span>
      <div>
        <button type="button" :disabled="busy" @click="open(person.id)">{{ person.profile.nickname || '查看企微资料' }}</button>
        <div class="muted">企微 ID · {{ person.profile.displayId }}</div>
      </div>
    </div>
    <span v-if="!detail && message" role="status">{{ message }}</span>
    <el-drawer v-if="detail" :model-value="true" title="企微客户资料" append-to-body size="min(440px, 95vw)" @close="clear">
      <div class="identity-body">
        <strong>{{ detail.profile.nickname }}</strong> · {{ stateLabel(detail.status) }}
        <p>客户企微 ID</p>
        <code>{{ detail.profile.canCopy ? detail.profile.externalUserId : detail.profile.displayId }}</code>
        <el-button v-if="detail.profile.canCopy && detail.profile.externalUserId" link type="primary" @click="copyId">复制 ID</el-button>
        <div role="status">{{ message }}</div>
        <p class="muted">完整同步 · {{ row?.syncedAt ? new Date(row.syncedAt).toLocaleString('zh-CN') : '待同步' }}</p>
        <p v-if="detail.observedAt" class="muted">{{ detail.source === 'SNAPSHOT' ? '存量核对' : '客户变更' }} · {{ new Date(detail.observedAt).toLocaleString('zh-CN') }}</p>
        <section v-for="(follow, index) in detail.followRows" :key="index">
          <strong>{{ follow.mine ? '我' : follow.employeeName }}</strong> · {{ new Date(follow.addedAt).toLocaleDateString('zh-CN') }} 添加
          <p v-if="follow.userid">员工企微账号 · {{ follow.userid }}</p>
          <p v-if="follow.addWay != null">添加渠道 · {{ channelLabel(follow.addWay) }}</p>
          <p v-if="follow.remark">备注 · {{ follow.remark }}</p>
          <p v-if="follow.description">说明 · {{ follow.description }}</p>
          <p v-if="follow.mobiles?.length">备注手机 · {{ follow.mobiles.join('、') }}</p>
          <p v-if="follow.tags">标签 · {{ follow.tags.join('、') || '暂无标签' }}</p>
        </section>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.identity-line { display:flex; align-items:center; gap:10px; margin:6px 0; }
.identity-line img,.initial { flex:none; width:36px; height:36px; object-fit:cover; border-radius:50%; }
.initial { display:grid; place-items:center; color:var(--el-color-primary); background:var(--el-color-primary-light-9); }
.identity-line button { cursor:pointer; border:0; background:none; padding:0; font:inherit; color:var(--el-color-primary); text-align:left; }
.identity-body,.identity-line { overflow-wrap:anywhere; line-height:1.6; }
.identity-body code { user-select:text; }
.identity-body section { border-top:1px solid var(--el-border-color-lighter); margin-top:16px; padding-top:16px; }
.muted { color:var(--el-text-color-secondary); font-size:12px; }
</style>
