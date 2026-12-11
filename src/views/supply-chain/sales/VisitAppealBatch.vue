<template>
  <el-drawer :model-value="true" :title="'批量处理 ' + rows.length + ' 笔申诉'" size="600px"
    :before-close="close" :close-on-click-modal="!saving" :close-on-press-escape="!saving">
    <div v-for="row in rows" :key="row.appeal.id" class="batch-row">
      <div><strong>{{ row.storeName }}</strong> · {{ row.employeeCode }}
        <div>{{ row.appeal.reason }}</div>
        <small>{{ verificationReason(row.appeal.originalReason) || row.appeal.originalState }}</small>
      </div>
      <div>
        <span v-if="done[row.appeal.id]">已提交</span>
        <template v-else-if="row.appeal.recordingReviewRequired">
          <span v-if="!row.captureRef">缺少关联录音</span>
          <span v-else-if="!canPlay">需要录音试听权限</span>
          <template v-else><span v-if="versions[row.appeal.id]">已试听</span>
          <CrmVisitEvidence :capture-id="row.captureRef" :permissions="permissions"
            audio-review-required listen-on-open @listened="versions[row.appeal.id] = $event" /></template>
        </template>
        <p v-if="errors[row.appeal.id]" class="failure">{{ errors[row.appeal.id] }}</p>
      </div>
    </div>
    <el-form v-if="remaining.length" label-position="top" :disabled="saving" class="batch-form">
      <el-form-item v-if="remaining.some(row => !riskOnly(row))" label="拜访有效性">
        <el-radio-group v-model="visitDecision"><el-radio value="EFFECTIVE">确认拜访有效</el-radio><el-radio value="INVALID">维持未通过</el-radio></el-radio-group>
      </el-form-item>
      <el-form-item v-if="remaining.some(riskOnly)" label="录音风险">
        <el-radio-group v-model="riskDecision"><el-radio value="RISK_CLEARED">排除风险</el-radio><el-radio value="RISK_UPHELD">维持风险标记</el-radio></el-radio-group>
      </el-form-item>
      <el-form-item label="统一处理依据"><el-input v-model="note" type="textarea" :rows="3" maxlength="1000" placeholder="这段依据会记录到每一笔申诉" /></el-form-item>
    </el-form>
    <p v-if="notice" role="status">{{ notice }}</p>
    <template #footer>
      <el-button :disabled="saving" @click="close">{{ remaining.length ? '关闭' : '完成' }}</el-button>
      <el-button v-if="remaining.length" type="primary" :loading="saving" @click="submit">提交 {{ remaining.length }} 笔处理结果</el-button>
    </template>
  </el-drawer>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { decideAppeal, readVerification, verificationReason, type VisitAppealRow } from '@/api/core/visit-verification'
import CrmVisitEvidence from '../crm/CrmVisitEvidence.vue'

const props = defineProps<{ rows: VisitAppealRow[]; permissions: string[] }>()
const emit = defineEmits<{ close: [changed: boolean] }>()
const auth = useAuthStore()
const identity = () => JSON.stringify([auth.user?.tenantId, auth.user?.id])
const initialIdentity = identity()
const canPlay = computed(() => auth.hasPermission('sales:recording:sensitive:play'))
const visitDecision = ref(''), riskDecision = ref(''), note = ref(''), notice = ref('')
const saving = ref(false)
const versions = ref<Record<string, string>>({})
const done = ref<Record<string, boolean>>({})
const errors = ref<Record<string, string>>({})
const remaining = computed(() => props.rows.filter(row => !done.value[row.appeal.id]))
const riskOnly = (row: VisitAppealRow) => row.appeal.originalReason === 'RECORDING_SILENCE'
let active = true
let attempted = false
const current = () => active && identity() === initialIdentity && auth.hasPermission('crm:store:visit-review')
onBeforeUnmount(() => { active = false })
function close() { if (!saving.value) emit('close', attempted) }
async function submit() {
  if (saving.value || !current()) return
  const pending = [...remaining.value]
  if (!pending.length) return
  const basis = note.value.trim()
  if (!basis || pending.some(row => !(riskOnly(row) ? riskDecision.value : visitDecision.value))) {
    notice.value = '请选择处理结论并填写统一处理依据'
    return
  }
  const unheard = pending.filter(row => row.appeal.recordingReviewRequired && !versions.value[row.appeal.id])
  if (unheard.length) { notice.value = '还有 ' + unheard.length + ' 笔需要逐笔试听录音'; return }
  saving.value = true
  attempted = true
  notice.value = ''
  try {
    for (const row of pending) {
      if (!current()) return
      const id = row.appeal.id
      delete errors.value[id]
      try {
        const facts = await readVerification(row.storeId, row.visitId)
        if (!current()) return
        const appeal = facts.appeals.find(a => a.id === id)
        if (appeal?.status !== 'PENDING') throw new Error('申诉状态已更新，请刷新列表')
        const version = appeal.recordingReviewRequired ? versions.value[id] : undefined
        if (appeal.recordingReviewRequired && !version) throw new Error('请重新打开申诉并试听录音')
        await decideAppeal(row.storeId, row.visitId, facts.revision,
          riskOnly(row) ? riskDecision.value : visitDecision.value, basis, version)
        if (current()) done.value[id] = true
      } catch (cause) {
        if (current()) errors.value[id] = cause instanceof Error ? cause.message : '处理失败，请重试'
      }
    }
    if (current()) notice.value = '已成功提交 ' + Object.keys(done.value).length + ' 笔' +
      (remaining.value.length ? '，' + remaining.value.length + ' 笔未提交成功，请查看对应原因。' : '。')
  } finally { saving.value = false }
}
</script>
<style scoped>
.batch-row { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:12px 0; border-bottom:1px solid var(--el-border-color-lighter); overflow-wrap:anywhere; }
.batch-row small { color:var(--el-text-color-secondary); }
.batch-form { margin-top:24px; }
.failure { color:var(--el-color-danger); }
</style>
