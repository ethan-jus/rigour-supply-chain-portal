<template>
  <div class="supply-page supply-page--business-main inbox">
    <OrderRegisterFilterCard class="order-register-filter--compact" :loading="loading" @search="search" @reset="reset">
      <template #primary>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="scope" aria-label="应用与部门" :disabled="busy" placeholder="选择授权范围" @change="search">
            <el-option v-for="c in choices" :key="c.scopeId" :value="c.scopeId" :label="c.label" />
          </el-select>
        </div>
      </template>
      <template #actions><el-button :loading="loading" :disabled="busy" @click="load">刷新状态</el-button></template>
    </OrderRegisterFilterCard>
    <el-alert v-if="error" title="无法读取事件，请检查当前权限" :closable="false" type="error">
      <el-button link @click="initial">重新加载</el-button>
    </el-alert>
    <el-empty v-else-if="!scope && !loading" description="暂无可查看的授权范围" />
    <template v-if="report">
      <SceneOperations :scope="scope" />
      <el-alert v-if="report.state !== 'ACTIVE'" type="warning" :closable="false" show-icon
        title="当前范围已暂停。请先在企微员工授权中重新核对。" />
      <el-alert v-else-if="report.noticeDelay > 30" type="warning" :closable="false" show-icon
        :title="'有授权变更尚未确认，已等待 ' + elapsed(report.noticeDelay)" />
      <OrderStatisticsPanel title="企微事件收件箱" :columns="5" brief="收到通知后，客户资料仍需独立核对">
        <div class="order-summary">
          <div v-for="item in metrics" :key="item.label" class="order-summary__metric">
            <span>{{ item.label }}</span><strong>{{ item.value }}</strong>
          </div>
        </div>
      </OrderStatisticsPanel>
      <div class="hint">最长未完成 {{ elapsed(report.oldestSeconds) }}。连续完成序号按员工分别计算，存在缺口时暂停推进。
        <span v-if="report.unresolved >= 0">应用内另有 {{ report.unresolved }} 条未定位事件，需核对员工范围。</span>
      </div>
      <el-table v-loading="loading" :data="report.items" border empty-text="该范围尚无事件">
        <el-table-column label="事件" min-width="188">
          <template #default="{row}">{{ changes[row.change] || '待识别变更' }}<div class="hint">{{ row.eventId.slice(0, 8) }}</div></template>
        </el-table-column>
        <el-table-column label="处理状态" min-width="165">
          <template #default="{row}">
            <el-tag :type="row.state === 'APPLIED' ? 'success' : ['DEAD','BLOCKED'].includes(row.state) ? 'danger' : 'info'">
              {{ states[row.state] || '待核对' }}
            </el-tag>
            <div v-if="row.conflict" class="issue">来源内容冲突</div>
            <div v-if="row.error" class="hint">{{ failures[row.error] || '请核对来源及授权' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="序号 / 连续完成" min-width="145">
          <template #default="{row}">{{ row.sequence }} / {{ row.watermark }}</template>
        </el-table-column>
        <el-table-column label="已尝试" prop="attempts" width="86" />
        <el-table-column label="接收距今" min-width="108">
          <template #default="{row}">{{ elapsed(row.ageSeconds) }}</template>
        </el-table-column>
        <el-table-column v-if="canRetry || canDismiss" fixed="right" width="155" label="操作">
          <template #default="{row}">
            <el-button v-if="canRetry && ['RETRY','DEAD'].includes(row.state)" type="primary" link
              @click="open(row as InboxItem, 'retry')">重试</el-button>
            <el-button v-if="canDismiss && ['BLOCKED','DEAD'].includes(row.state)" type="danger" link
              @click="open(row as InboxItem, 'dismiss')">终结</el-button>
          </template>
        </el-table-column>
      </el-table>
      <ListTableFooter>
        <CompactPagination v-model:current-page="page" v-model:page-size="size" :total="report.total"
          :page-sizes="[20,50,100]" @current-change="load" @size-change="search" />
      </ListTableFooter>
    </template>
    <el-dialog v-model="dialog" :title="action === 'retry' ? '重试单条事件' : '终结单条隔离事件'"
      width="min(460px, 94vw)" :close-on-click-modal="false" :close-on-press-escape="!busy" :show-close="!busy" destroy-on-close>
      <p v-if="action === 'dismiss'">仅限已确认不适用或永久无法处理的事件。终结后将推进连续完成序号，不计入同步成功。</p>
      <el-form label-position="top">
        <el-form-item label="核查原因"><el-input v-model="reason" maxlength="192" :disabled="busy" placeholder="勿填写手机号或客户信息" /></el-form-item>
        <template v-if="action === 'dismiss'">
          <el-form-item label="核查凭证编号"><el-input v-model="evidence" :disabled="busy" maxlength="60" /></el-form-item>
          <el-checkbox v-model="verified" :disabled="busy">已核清业务影响并留存证据</el-checkbox>
        </template>
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="dialog=false">取消</el-button>
        <el-button :type="action === 'retry' ? 'primary' : 'danger'" :disabled="!valid" :loading="busy" @click="submit">
          {{ action === 'retry' ? '确认重试' : '确认终结' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import { randomId } from '@/utils/random-id'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SceneOperations from './SceneOperations.vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import OrderStatisticsPanel from '@/components/supply/OrderStatisticsPanel.vue'
import { eventApi, type EventChoice, type InboxItem, type InboxReport } from '@/api/core/wecom-events'
import { toast } from '@/utils/feedback'

const states:Record<string,string> = { WAITING_CONSUMER:'待接入客户同步', PENDING:'待处理', PROCESSING:'处理中',
  RETRY:'等待重试', DEAD:'重试耗尽', BLOCKED:'已隔离', APPLIED:'同步成功', DISMISSED:'已人工终结', RESOLVED_BY_SNAPSHOT:'全量已覆盖' }
const changes:Record<string,string> = { add_external_contact:'新增客户', edit_external_contact:'编辑客户',
  del_external_contact:'删除客户', del_follow_user:'客户移除员工', add_half_external_contact:'待确认客户', transfer_fail:'接替失败' }
const failures:Record<string,string> = { REVOKED:'授权已变化', PAUSED:'授权暂停', REFRESH_REQUIRED:'等待重新拉取',
  TEMPORARY:'暂时不可用', THROTTLED:'上游限流', KEY_UNAVAILABLE:'密钥不可用', UNSUPPORTED:'待核查事件类型' }
const scope=ref(''), choices=ref<EventChoice[]>([]), page=ref(1), size=ref(20)
const report=ref<InboxReport>(), loading=ref(false), busy=ref(false), error=ref(false)
const dialog=ref(false), action=ref<'retry'|'dismiss'>('retry'), target=ref<InboxItem>()
const reason=ref(''), evidence=ref(''), verified=ref(false)
const canRetry=computed(()=>report.value?.state==='ACTIVE' && report.value.retry)
const canDismiss=computed(()=>report.value?.state==='ACTIVE' && report.value.dismiss)
const valid=computed(()=>!!reason.value.trim() && (action.value==='retry' ? canRetry.value :
  canDismiss.value && verified.value && /^[A-Za-z0-9_-]{3,60}$/.test(evidence.value)))
const metrics=computed(()=>[
  {label:'已接收',value:report.value?.total},{label:'待处理',value:report.value?.pending},
  {label:'重试或失败',value:report.value?.failed},{label:'已隔离',value:report.value?.blocked},
  {label:'重复通知',value:report.value?.duplicates},
])
function elapsed(seconds:number){
  if(seconds<60)return seconds+' 秒'
  if(seconds<3600)return Math.floor(seconds/60)+' 分钟'
  return Math.floor(seconds/3600)+' 小时'
}
let version=0, requestId='', lastPayload=''
async function load(){
  const current=++version
  report.value=undefined
  dialog.value=false
  if(!scope.value)return
  loading.value=true
  try {
    const result=await eventApi.report(scope.value,page.value,size.value)
    if(current===version){report.value=result;error.value=false}
  } catch { if(current===version)error.value=true }
  finally { if(current===version)loading.value=false }
}
function search(){page.value=1;return load()}
function reset(){scope.value=choices.value[0]?.scopeId||'';return search()}
async function initial(){
  const current=++version
  error.value=false
  loading.value=true
  try {
    const result=await eventApi.domains()
    if(current!==version)return
    choices.value=result
    if(result.length)await reset()
  } catch { if(current===version)error.value=true }
  finally { if(current===version)loading.value=false }
}
function open(row:InboxItem,what:'retry'|'dismiss'){
  target.value=row;action.value=what;reason.value='';evidence.value='';verified.value=false;dialog.value=true
}
async function submit(){
  const row=target.value
  if(!row||busy.value||!valid.value||!dialog.value)return
  busy.value=true
  const proof=action.value==='dismiss'?evidence.value:undefined
  const payload=JSON.stringify([scope.value,row.eventId,row.revision,action.value,reason.value.trim(),proof])
  if(lastPayload!==payload){requestId=randomId();lastPayload=payload}
  try{
    await eventApi.operate(row,action.value,scope.value,requestId,reason.value.trim(),proof)
    dialog.value=false
    toast.success(action.value==='retry'?'已提交重试':'已记录终结依据')
    await load()
  }catch(e){toast.error(e,'操作未确认，请核对权限及当前版本')}
  finally{busy.value=false}
}
onMounted(initial)
onBeforeUnmount(()=>{version++})
</script>
<style scoped>
.inbox {display:flex;flex-direction:column;gap:12px}
.order-summary {display:grid;grid-template-columns:repeat(5,minmax(95px,1fr));gap:14px}
.order-summary__metric {display:grid;gap:6px;color:var(--el-text-color-regular);font-size:13px}
.order-summary__metric strong {font-size:21px;font-variant-numeric:tabular-nums;color:var(--el-text-color-primary)}
.hint {font-size:12px;color:var(--el-text-color-secondary)}
.issue {color:var(--el-color-danger);font-size:12px}
</style>
