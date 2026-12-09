<template>
  <section class="device-case">
    <strong>打卡设备对照</strong>
    <dl><dt>本次设备</dt><dd>{{ evidence.deviceNumber }}</dd><dt>打卡时常用设备</dt><dd>{{ evidence.usualNumber || '尚未建立' }}</dd></dl>
    <p v-if="evidence.sharedToday">这台设备在同一工作日为多个账号打过卡。</p>
    <el-alert v-if="failed" title="关联打卡读取失败" type="warning" :closable="false" />
    <el-button v-if="failed" link type="primary" @click="retry++">重新读取</el-button>
    <div v-if="comparison" class="punches">
      <div v-for="(p,index) in punches" :key="p.punchId" class="punch">
        <strong>{{ index ? (kind === 'DEVICE_OTHER_OWNER' ? '常用人打卡' : '同设备打卡') : '本次打卡' }} · {{ p.employeeName || '员工' }}</strong>
        <span>{{ deviceEventLabel(p.action) }} · {{ displayDateTime(p.occurredAt || p.receivedAt) }}</span>
        <small v-if="p.longitude != null && p.latitude != null">{{ p.longitude }}, {{ p.latitude }}</small>
        <FieldPhotoThumbnail v-if="p.photoAvailable" :label="index ? '关联打卡照片' : '本次打卡照片'" :source="{profileId:p.profileId,punchId:p.punchId}" />
      </div>
      <small v-if="comparison.relatedRestricted">关联人员在当前查看范围之外。</small>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { compareDevices, deviceEventLabel, type DeviceComparison, type RelatedPunch } from '@/api/core/sales-fieldwork-evidence'
import { displayDateTime } from '@/utils/business-date'
import FieldPhotoThumbnail from './FieldPhotoThumbnail.vue'
const props = defineProps<{profile: string; kind: string; evidence: {punchId:string; deviceNumber:string; usualNumber:string|null; sharedToday:boolean}}>()
const auth = useAuthStore(), comparison = ref<DeviceComparison|null>(null), failed = ref(false), retry = ref(0)
const punches = computed(() => [comparison.value?.subject,comparison.value?.related].filter((p):p is RelatedPunch => !!p))
watch(() => [props.profile,props.evidence.punchId,auth.user?.id,auth.user?.tenantId,auth.user?.permissions,retry.value], async (_,__,onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  comparison.value=null
  failed.value=false
  if (!auth.hasPermission('sales:risk:read')) return
  try {
    const result=await compareDevices(props.profile,props.evidence.punchId,request.signal)
    if (!request.signal.aborted) comparison.value=result
  } catch { if (!request.signal.aborted) failed.value=true }
}, { immediate:true })
</script>
<style scoped>
.device-case{display:grid;gap:10px;margin-top:12px}.device-case dl{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:0}.device-case dt,.punch small{color:var(--el-text-color-secondary)}.device-case dd,.device-case p{margin:0}.device-case dd{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.punches{display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:12px}.punch{display:grid;align-content:start;gap:6px;padding:10px;background:var(--el-fill-color-light);border-radius:5px}
</style>
