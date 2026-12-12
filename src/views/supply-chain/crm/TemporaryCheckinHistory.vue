<template>
  <div>
    <el-button v-if="!loaded" link type="primary" :loading="loading" @click="load">查看历史附件</el-button>
    <span v-else-if="!files.length">暂无历史附件</span>
    <el-button v-for="(file, index) in files" :key="file.id" link type="primary"
      :disabled="!permitted(file.type)" @click="open(file)">{{ labels[file.type] }} {{ index + 1 }}</el-button>
    <p v-if="error" role="alert">{{ error }}</p>
    <el-dialog v-model="show" :title="title" append-to-body destroy-on-close @close="clear">
      <p v-if="!url">正在读取附件…</p>
      <audio v-else-if="audio" :src="url" controls preload="metadata" />
      <img v-else :src="url" alt="临时打卡历史附件" style="max-width:100%" />
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import { ref, watch } from 'vue'
import { apiClient } from '@/api/core/client'
type Kind = 'PHOTO' | 'WECHAT' | 'AUDIO'
interface FileRef { id: string; type: Kind }
const props = defineProps<{ visit:string; store?:string; view?:string; permissions:string[] }>()
const files=ref<FileRef[]>([]),loaded=ref(false),loading=ref(false),error=ref('')
const show=ref(false),audio=ref(false),url=ref(''),title=ref('')
const labels={PHOTO:'门头或现场照片',WECHAT:'微信截图',AUDIO:'录音'}
const permitted=(k:Kind)=>props.permissions.includes('*:*:*') || props.permissions.includes(k==='AUDIO'?'sales:recording:sensitive:play':'sales:evidence:sensitive:read')
const submission=()=>props.visit.replaceAll('-','').toUpperCase()
const endpoint=()=>'/sales/management/historical-visits/'+props.visit+'/files'
let generation=0
function clear(){ generation++;url.value='' }
watch(()=>[props.visit,props.store,props.view],()=>{clear();files.value=[];loaded.value=false;loading.value=false;show.value=false;error.value=''})
async function load(){
  const g=generation;loading.value=true;error.value=''
  try{
    const options={params:{view:props.view},stayOnUnauthorized:true}
    const refs=props.store
      ? (await apiClient.get<{id:string;attachments:FileRef[]}[]>('/crm/stores/'+props.store+'/temporary-checkins',options)).find(e=>e.id===submission())?.attachments ?? []
      : await apiClient.get<FileRef[]>(endpoint(),{stayOnUnauthorized:true})
    if(g===generation){files.value=refs;loaded.value=true}
  }catch(e){if(g===generation)error.value=e instanceof Error?e.message:'附件列表读取失败'}
  finally{if(g===generation)loading.value=false}
}
async function open(file:FileRef){
  clear();const g=generation;audio.value=file.type==='AUDIO';title.value=labels[file.type];show.value=true;error.value=''
  try{
    const path=props.store?'/sales/management/temporary-checkins/'+props.store+'/'+submission()+'/attachments/'+file.id:endpoint()+'/'+file.id
    const signed=await apiClient.get<string>(path,{params:{view:props.view},stayOnUnauthorized:true})
    if(g===generation)url.value=signed.replace(/^http:/,'https:')
  }catch(e){if(g===generation){show.value=false;error.value=e instanceof Error?e.message:'附件读取失败'}}
}
</script>
