<template>
  <section v-if="entries.length || error || loading" aria-label="临时打卡历史记录">
    <h4>临时打卡历史记录<span v-if="entries.length">（{{ entries.length }} 条）</span></h4>
    <p v-if="loading">正在读取历史打卡…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <el-timeline>
      <el-timeline-item v-for="entry in entries" :key="entry.id" :timestamp="'提交时间 ' + formatTime(entry.submittedAt)">
        <strong>{{ entry.salespersonName }}</strong> · {{ entry.employeeCode }}
        <p v-if="entry.locatedAt">现场定位时间 {{ formatTime(entry.locatedAt) }}</p>
        <p v-if="entry.result">{{ entry.result }}</p>
        <div v-for="(file, index) in entry.attachments" :key="file.id">
          <el-button v-if="permitted(file.type)" link type="primary" @click="open(entry.id, file)">
            {{ labels[file.type] }} {{ index + 1 }}
          </el-button>
          <span v-else>{{ labels[file.type] }} {{ index + 1 }}</span>
        </div>
      </el-timeline-item>
    </el-timeline>
    <el-dialog v-model="show" :title="mediaTitle" append-to-body destroy-on-close @closed="clear">
      <p v-if="mediaError" role="alert">{{ mediaError }}</p>
      <p v-else-if="!url">正在读取附件…</p>
      <audio v-else-if="audio" :src="url" controls preload="metadata" @error="mediaError = '录音无法播放，请检查原始文件'" />
      <img v-else :src="url" alt="临时打卡历史附件" style="max-width:100%" @error="mediaError = '图片未能加载，请检查原始文件'" />
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { apiClient } from '@/api/core/client'
type Kind = 'PHOTO' | 'WECHAT' | 'AUDIO'
interface FileRef { id: string; type: Kind }
interface Entry { id: string; salespersonName: string; employeeCode: string; submittedAt: string; locatedAt: string | null; result: string | null; attachments: FileRef[] }
const props = defineProps<{ store: string; view: string; permissions: string[] }>()
const entries = ref<Entry[]>([]), error = ref(''), loading = ref(false)
const show = ref(false), audio = ref(false), url = ref(''), mediaTitle = ref(''), mediaError = ref('')
const labels = { PHOTO: '门头或现场照片', WECHAT: '微信截图', AUDIO: '拜访录音' }
const permitted = (k: Kind) => props.permissions.includes('*:*:*') || props.permissions.includes(k === 'AUDIO' ? 'sales:recording:sensitive:play' : 'sales:evidence:sensitive:read')
const formatTime = (t: string) => new Date(t).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
let generation = 0
function clear() { generation++; url.value = ''; mediaError.value = '' }
watch(() => [props.store,props.view], async (_, __, cleanup) => {
  const controller = new AbortController()
  cleanup(() => { controller.abort(); clear() })
  entries.value = []; error.value = ''; loading.value = true; show.value = false
  try {
    const result = await apiClient.get<Entry[]>(`/crm/stores/${props.store}/temporary-checkins`, {params:{view:props.view},signal:controller.signal,stayOnUnauthorized:true})
    if (!controller.signal.aborted) entries.value = result
  } catch (e) { if (!controller.signal.aborted) error.value = e instanceof Error ? e.message : '历史打卡读取失败' }
  finally { if (!controller.signal.aborted) loading.value = false }
}, {immediate:true})
async function open(visit:string, file:FileRef) {
  clear(); const request=generation
  audio.value=file.type==='AUDIO'; mediaTitle.value=labels[file.type]; show.value=true
  try {
    const signed=await apiClient.get<string>(`/sales/management/temporary-checkins/${props.store}/${visit}/attachments/${file.id}`, {params:{view:props.view},stayOnUnauthorized:true})
    if (request===generation) url.value=signed.replace(/^http:\/\//,'https://')
  } catch(e) { if (request===generation) mediaError.value=e instanceof Error?e.message:'历史附件读取失败' }
}
</script>
