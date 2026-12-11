<template>
  <el-result v-if="!canReview" icon="warning" title="暂无拜访申诉处理权限" />
  <section v-else class="appeals-page">
    <div class="appeals-toolbar list-filters"><div class="list-filter-field list-filter-field--select"><el-select v-model="status" aria-label="申诉状态" @change="reset"><el-option label="待处理" value="PENDING"/><el-option label="已处理" value="RESOLVED"/></el-select></div><el-button :loading="loading" @click="load">刷新</el-button></div>
    <el-alert v-if="error" :title="error" type="error" :closable="false"/>
    <el-table v-loading="loading" :data="rows" empty-text="暂无销售申诉" class="supply-scroll-table" stripe @selection-change="selection = $event">
      <el-table-column v-if="status === 'PENDING'" type="selection" width="44" />
      <el-table-column prop="storeName" label="门店" min-width="180" show-overflow-tooltip/>
      <el-table-column prop="employeeCode" label="销售工号" width="120"/>
      <el-table-column label="拜访时间" width="180"><template #default="{row}">{{ time(row.visitedAt) }}</template></el-table-column>
      <el-table-column label="复核事由" min-width="240" show-overflow-tooltip><template #default="{row}">{{ row.appeal.reason }}</template></el-table-column>
      <el-table-column label="发起时间" width="180"><template #default="{row}">{{ time(row.appeal.submittedAt) }}</template></el-table-column>
      <el-table-column label="操作" width="110" fixed="right"><template #default="{row}"><el-button link type="primary" @click="select(row as VisitAppealRow)">{{ status==='PENDING'?'处理申诉':'查看结果' }}</el-button></template></el-table-column>
    </el-table>
    <ListTableFooter>
      <template #actions><el-button v-if="status === 'PENDING'" type="primary" :disabled="loading || !selection.length" @click="batch = [...selection]">批量处理{{ selection.length ? '（' + selection.length + '）' : '' }}</el-button></template>
      <CompactPagination v-model:current-page="page" v-model:page-size="size" :total="total" @current-change="load" @size-change="reset"/></ListTableFooter>
    <VisitAppealBatch v-if="batch.length" :key="owner" :rows="batch" :permissions="permissions" @close="closeBatch" />
    <el-drawer :model-value="selected!=null" :title="selected?.storeName||'拜访申诉'" size="560px" @close="close">
      <template v-if="selected"><p class="appeal-label">自动核验依据</p><p>{{ verificationReason(selected.appeal.originalReason) || selected.appeal.originalState }}</p><p class="appeal-label">复核事由</p><p class="appeal-text">{{ selected.appeal.reason }}</p>
        <CrmVisitEvidence ref="evidence" v-if="selected.captureRef" :key="selected.appeal.id"
          :capture-id="selected.captureRef" :permissions="permissions"
          :audio-review-required="audioRequired" :listen-on-open="audioRequired && canPlay" @listened="reviewedVersion = $event; detailError = ''" />
        <el-alert v-if="detailError" :title="detailError" type="error" :closable="false" />
        <template v-if="selected.appeal.status === 'PENDING'">
          <p v-if="audioRequired" class="appeal-label">
            <template v-if="reviewedVersion">已试听本次申诉的风险时段</template>
            <template v-else-if="!selected.captureRef">本笔申诉缺少关联录音，暂时无法完成试听。</template>
            <template v-else-if="canPlay">还差一步：试听本笔录音。已填写的处理依据会保留。</template>
            <template v-else>处理这笔申诉需要录音试听权限。</template>
          </p>
          <p class="appeal-label">处理结论 <span class="required">*</span></p>
          <el-radio-group v-model="decision">
            <template v-if="selected.appeal.originalReason === 'RECORDING_SILENCE'">
              <el-radio value="RISK_CLEARED">排除录音风险</el-radio>
              <el-radio value="RISK_UPHELD">维持风险标记</el-radio>
            </template>
            <template v-else>
              <el-radio value="EFFECTIVE">确认拜访有效</el-radio>
              <el-radio value="INVALID">维持未通过</el-radio>
            </template>
          </el-radio-group>
          <p class="appeal-label">处理依据 <span class="required">*</span></p>
          <el-input v-model="note" type="textarea" :rows="4" :maxlength="1000" :disabled="saving" placeholder="填写核对原始材料后的处理依据" />
          <el-button class="appeal-submit" type="primary" :loading="saving"
            :disabled="detailLoading" @click="submit">{{ !verification && !detailLoading ? '重新读取申诉' : audioRequired && !reviewedVersion && canPlay && selected.captureRef ? '先试听录音' : '提交处理结果' }}</el-button>
        </template>
        <template v-else><p class="appeal-label">处理结果</p><p>{{ appealDecision(selected.appeal.decision) }}</p><p class="appeal-text">{{ selected.appeal.reviewNote }}</p></template>
      </template>
    </el-drawer>
  </section>
</template>
<script setup lang="ts">
import {computed,onBeforeUnmount,onMounted,ref,watch} from 'vue'
import {useAuthStore} from '@/stores/auth'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import VisitAppealBatch from './VisitAppealBatch.vue'
import CrmVisitEvidence from '../crm/CrmVisitEvidence.vue'
import {readAppeals,readVerification,decideAppeal,appealDecision,verificationReason,type VisitAppealRow,type VisitVerification} from '@/api/core/visit-verification'
const auth=useAuthStore(),canReview=computed(()=>auth.hasPermission('crm:store:visit-review')),permissions=computed(()=>auth.user?.permissions||[])
const owner=computed(()=>JSON.stringify([auth.user?.tenantId,auth.user?.id,permissions.value]))
const status=ref('PENDING'),page=ref(1),size=ref(20),total=ref(0),rows=ref<VisitAppealRow[]>([]),loading=ref(false),error=ref('')
const selected=ref<VisitAppealRow|null>(null),verification=ref<VisitVerification|null>(null),note=ref(''),decision=ref(''),saving=ref(false),detailLoading=ref(false),detailError=ref('')
const evidence = ref<InstanceType<typeof CrmVisitEvidence> | null>(null)
const selection = ref<VisitAppealRow[]>([])
const batch = ref<VisitAppealRow[]>([])
function closeBatch(changed: boolean) {
  batch.value = []
  if (changed) void load()
}
const reviewedVersion=ref('')
const audioRequired=computed(()=>selected.value?.appeal.status==='PENDING' && selected.value.appeal.recordingReviewRequired===true)
const canPlay=computed(()=>auth.hasPermission('sales:recording:sensitive:play'))
let generation=0,detailGeneration=0,abort:AbortController|null=null
const time=(v:string)=>new Date(v).toLocaleString('zh-CN',{hour12:false})
const message=(e:unknown)=>e instanceof Error?e.message:'操作未完成，请重试'
async function load(){if(!canReview.value)return;selection.value=[];const current=++generation;abort?.abort();abort=new AbortController();loading.value=true;error.value='';try{const result=await readAppeals(status.value,page.value,size.value,abort.signal);if(current===generation){rows.value=result.items;total.value=result.total}}catch(e){if(current===generation)error.value=message(e)}finally{if(current===generation)loading.value=false}}
function reset(){page.value=1;load()}
function close(){if(saving.value)return;detailGeneration++;reviewedVersion.value='';selected.value=null;verification.value=null;note.value='';decision.value='';detailError.value=''}
async function select(row:VisitAppealRow){if(saving.value||!canReview.value)return;close();selected.value=row;await refreshDetails(row)}
async function refreshDetails(row:VisitAppealRow){const current=++detailGeneration;detailError.value='';detailLoading.value=true;try{const value=await readVerification(row.storeId,row.visitId);if(current===detailGeneration)verification.value=value}catch(e){if(current===detailGeneration)detailError.value=message(e)}finally{if(current===detailGeneration)detailLoading.value=false}}
async function submit() {
  const row = selected.value, facts = verification.value
  if (saving.value || detailLoading.value || !canReview.value || !row) return
  if (!facts) { await refreshDetails(row); return }
  if (!facts.appeals.some(a => a.id === row.appeal.id && a.status === 'PENDING')) {
    detailError.value = '这笔申诉已处理，请关闭并刷新列表'
    return
  }
  if (audioRequired.value && !reviewedVersion.value) {
    detailError.value = !row.captureRef ? '本笔申诉缺少关联录音' : !canPlay.value ? '需要录音试听权限才能处理本笔申诉' : '请先试听本次申诉的风险时段'
    if (row.captureRef && canPlay.value) evidence.value?.listenForReview?.()
    return
  }
  if (!decision.value || !note.value.trim()) {
    detailError.value = '请选择处理结论并填写处理依据'
    return
  }
  const current = detailGeneration
  saving.value = true
  detailError.value = ''
  try {
    await decideAppeal(row.storeId, row.visitId, facts.revision, decision.value, note.value.trim(),
      audioRequired.value ? reviewedVersion.value : undefined)
    if (current !== detailGeneration) return
    saving.value = false
    close()
    await load()
  } catch (e) {
    if (current === detailGeneration) detailError.value = message(e)
  } finally {
    saving.value = false
  }
}
watch(owner,()=>{batch.value=[];selection.value=[];generation++;detailGeneration++;abort?.abort();rows.value=[];total.value=0;reviewedVersion.value='';selected.value=null;verification.value=null;note.value='';decision.value='';load()})
onMounted(load);onBeforeUnmount(()=>{generation++;detailGeneration++;abort?.abort()})
</script>
<style scoped lang="scss">
@use '@/assets/styles/list-filters';
.appeals-page {display:flex;flex-direction:column;gap:16px;min-height:0;}
.appeals-toolbar {display:flex;align-items:center;gap:12px;}
.appeal-label {margin-top:24px;color:var(--el-text-color-secondary);}
.appeal-text {white-space:pre-wrap;line-height:1.6;}
.required {color:var(--el-color-danger);}
.appeal-submit {margin-top:20px;}
</style>
