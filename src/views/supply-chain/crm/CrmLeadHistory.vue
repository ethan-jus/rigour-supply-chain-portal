<template>
  <OrderRegisterFilterCard class="order-register-filter--compact" :loading="busy" @search="search" @reset="reset">
    <template #primary>
      <div class="list-filter-field list-filter-field--text">
        <el-input v-model="filters.keyword" clearable maxlength="100" placeholder="门店名称或地址" aria-label="门店名称或地址" />
      </div>
      <div class="list-filter-field list-filter-field--select">
        <el-select v-model="filters.status" clearable placeholder="审核结果" aria-label="审核结果">
          <el-option v-for="(label, key) in decisions" :key="key" :value="key" :label="label" />
        </el-select>
      </div>
      <div class="list-filter-field list-filter-field--person">
        <el-select v-model="filters.submitter" filterable clearable placeholder="提报人" aria-label="提报人">
          <el-option v-for="id in data?.submitters" :key="id" :value="id" :label="auditActorLabel(id)" />
        </el-select>
      </div>
      <div class="list-filter-field list-filter-field--person">
        <el-select v-model="filters.reviewer" filterable clearable placeholder="审核人" aria-label="审核人">
          <el-option v-for="id in data?.reviewers" :key="id" :value="id" :label="auditActorLabel(id)" />
        </el-select>
      </div>
      <div class="list-filter-field list-filter-field--date-range">
        <el-date-picker v-model="range" type="daterange" value-format="YYYY-MM-DD" aria-label="审核日期"
          start-placeholder="审核起始日" end-placeholder="审核截止日" />
      </div>
    </template>
  </OrderRegisterFilterCard>
  <p v-if="error" role="alert">{{ error }}</p>
  <div class="history-table">
    <el-table :data="data?.items ?? []" v-loading="busy" height="100%" empty-text="暂无符合条件的审核记录">
      <el-table-column label="当前提报门店" min-width="190"><template #default="{ row }">
        <el-button link type="primary" @click="emit('detail', row.lead)">{{ row.lead.name }}</el-button>
      </template></el-table-column>
      <el-table-column label="提报人" min-width="110"><template #default="{ row }">{{ auditActorLabel(row.lead.submitterUserId) }}</template></el-table-column>
      <el-table-column label="审核结果" width="110"><template #default="{ row }">{{ decisions[row.type] }}</template></el-table-column>
      <el-table-column label="入库方式" min-width="135"><template #default="{ row }">{{ row.admission ? admission[row.admission] : '—' }}</template></el-table-column>
      <el-table-column label="审核人" min-width="120"><template #default="{ row }">{{ auditActorLabel(row.actor) }}</template></el-table-column>
      <el-table-column label="处理时间" min-width="172"><template #default="{ row }">{{ formatTime(row.time) }}</template></el-table-column>
      <el-table-column prop="reason" label="处理意见" min-width="210" show-overflow-tooltip />
      <el-table-column label="操作" width="116"><template #default="{ row }">
        <el-button v-if="canRevoke && row.currentApproval && (row.admission === 'CREATED' || row.admission === 'LINKED')" link type="danger" :disabled="correcting" @click="revoke(row as ReviewEntry)">撤销通过</el-button>
        <span v-else-if="row.currentApproval">需人工核对</span><span v-else>—</span>
      </template></el-table-column>
    </el-table>
  </div>
  <ListTableFooter>
    <CompactPagination v-model:current-page="page" v-model:page-size="size" :total="data?.total ?? 0" :page-sizes="[20, 50, 100]"
      @current-change="load" @size-change="resize" />
  </ListTableFooter>
</template>
<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { crmStoreApi, type ReviewEntry, type ReviewFilters, type StoreLead } from '@/api/core/crm-store'
import { auditActorLabel } from '@/utils/audit-actor'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'

defineProps<{ canRevoke: boolean }>()
const emit = defineEmits<{ detail: [lead: StoreLead] }>()
const decisions: Record<string, string> = { APPROVED: '已通过', REJECTED: '已退回', APPROVAL_REVOKED: '已撤销通过' }
const admission: Record<string, string> = { CREATED: '新建门店', LINKED: '关联已有门店', UNKNOWN: '入库方式待核对' }
const formatTime = (value: string) => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
const filters = reactive({ keyword: '', status: '', submitter: '', reviewer: '' })
const range = ref<[string, string] | null>(null)
const applied = ref<ReviewFilters>({})
const page = ref(1), size = ref(20), busy = ref(false), correcting = ref(false)
const error = ref('')
const data = ref<Awaited<ReturnType<typeof crmStoreApi.reviewHistory>>>()
let generation = 0
async function load() {
  const token = ++generation
  error.value = ''
  busy.value = true
  try {
    const result = await crmStoreApi.reviewHistory({ ...applied.value, page: page.value, size: size.value })
    if (token === generation) data.value = result
  } catch (e) {
    if (token === generation) { data.value = undefined; error.value = e instanceof Error ? e.message : '审核记录加载失败' }
  } finally { if (token === generation) busy.value = false }
}
function resize() { page.value = 1; void load() }
function search() {
  applied.value = { ...filters, from: range.value?.[0], through: range.value?.[1] }
  resize()
}
function reset() {
  Object.assign(filters, { keyword: '', status: '', submitter: '', reviewer: '' })
  range.value = null
  search()
}
async function revoke(row: ReviewEntry) {
  if (correcting.value) return
  correcting.value = true
  try {
    const effect = row.admission === 'LINKED' ? '解除本次关联，已有门店保留。' : '确认门店尚未开展业务后，将撤下本次新建档案。'
    const { value } = await ElMessageBox.prompt(`「${row.lead.name}」将回到待审核。${effect}请填写撤销原因。`, '撤销通过', {
      confirmButtonText: '确认撤销', inputType: 'textarea',
      inputValidator: (v: string) => (!!v?.trim() && v.trim().length <= 500) || '请填写 1 至 500 字原因',
    })
    await crmStoreApi.revokeApproval(row, value.trim())
    ElMessage.success('已撤销通过，提报已回到待我审核')
    await load()
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') ElMessage.error(e instanceof Error ? e.message : '撤销失败，请刷新后重试')
  } finally { correcting.value = false }
}
onMounted(load)
onBeforeUnmount(() => { generation++ })
</script>
<style scoped>
.history-table { flex: 1; min-height: 0; }
</style>
