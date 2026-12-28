<template>
  <div class="supply-page supply-page--business-main employee-scope">
    <OrderRegisterFilterCard class="order-register-filter--compact" :loading="loading" @search="search" @reset="reset">
      <template #primary>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="scope" aria-label="企业、应用与部门" placeholder="选择授权范围" :disabled="busy" @change="search">
            <el-option v-for="d in choices" :key="d.scopeId" :value="d.scopeId" :label="d.label">
              {{ d.label }} · {{ d.corpId }} / {{ d.agentId }} · 部门 {{ d.departmentId }}
            </el-option>
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="filter" aria-label="核对结果" :disabled="busy" @change="search">
            <el-option v-for="(text, key) in filters" :key="key" :label="text" :value="key" />
          </el-select>
        </div>
      </template>
      <template #actions>
        <el-button v-if="choice?.canCheck" type="primary" plain :disabled="running || loading" :loading="busy" @click="check()">
          重新核对
        </el-button>
      </template>
    </OrderRegisterFilterCard>
    <el-alert v-if="error" :title="error" type="error" :closable="false">
      <el-button link @click="initial">重新加载</el-button>
    </el-alert>
    <el-empty v-else-if="!choice && !loading" description="暂无可查看的授权范围" />
    <template v-if="choice && report">
      <div class="context">
        <strong>{{ choice.label }}</strong>
        <span>企业 {{ choice.corpId }} · 应用 {{ choice.agentId }} · 部门 {{ choice.departmentId }}</span>
        <span>回调配置{{ choice.callbackReady ? '已登记' : '待核实' }}</span>
        <span>最近成功 {{ time(report.lastSuccessAt) }}</span>
      </div>
      <el-alert v-if="notice" :title="notice" :type="running ? 'info' : 'warning'" :closable="false" show-icon>
        <el-button v-if="report.state === 'SHRINK' && choice.canCheck && choice.canBind" link
          :disabled="busy" @click="open(null)">确认范围收缩并复核</el-button>
      </el-alert>
      <OrderStatisticsPanel title="员工核对" :columns="6" :brief="report.runId ? '已对齐 ' + report.aligned + ' / ' + report.staff : '暂无结果'">
        <div class="order-summary">
          <div v-for="item in metrics" :key="item.label" class="order-summary__metric">
            <span class="order-summary__label">{{ item.label }}</span>
            <strong class="order-summary__value">{{ report.runId ? item.count : '—' }}</strong>
          </div>
        </div>
      </OrderStatisticsPanel>
      <div class="evidence">证据时间 {{ time(report.observedAt) }} · 企微单边账号不计入在职人数。请在企微后台补勾权限后重新核对。</div>
      <el-table v-loading="loading" :data="report.items" border :empty-text="report.runId ? '本组暂无人员' : '尚无完整核对结果'">
        <el-table-column label="员工 / 工号" min-width="154">
          <template #default="{ row }">{{ row.name || '企微单边账号' }}<div class="secondary">{{ row.code }}</div></template>
        </el-table-column>
        <el-table-column prop="department" label="部门" min-width="130" />
        <el-table-column v-if="choice.canIdentify" label="企微账号" min-width="165">
          <template #default="{ row }"><span class="account">{{ row.userid || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="应用可见" width="98"><template #default="{ row }">{{ status(row.reason, row.visible) }}</template></el-table-column>
        <el-table-column label="账号激活" width="98"><template #default="{ row }">{{ row.visible && row.employeeId ? status(row.reason, row.activated) : '—' }}</template></el-table-column>
        <el-table-column label="客户联系" width="98"><template #default="{ row }">{{ status(row.reason, row.followEnabled) }}</template></el-table-column>
        <el-table-column label="核对结果" min-width="150">
          <template #default="{ row }">
            <el-tag :type="row.reason === 'ALIGNED' ? 'success' : row.reason === 'EXTRA' ? 'info' : 'warning'">
              {{ reasons[row.reason] || '待核实' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="choice.canBind && choice.canIdentify" label="操作" width="106" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.employeeId && (row.reason === 'CANDIDATE' || row.bindingRevision > 0)"
              link type="primary" :disabled="busy || loading || report.paused || report.state !== 'SUCCESS'" @click="open(row as Member)">
              {{ row.bindingRevision ? '纠正映射' : '确认映射' }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <ListTableFooter>
        <CompactPagination v-model:current-page="page" v-model:page-size="size" :total="report.total"
          :page-sizes="[20, 50, 100]" @current-change="load" @size-change="search" />
      </ListTableFooter>
    </template>
    <el-dialog v-model="dialog" :title="target ? '确认员工映射' : '确认授权范围收缩'" width="min(460px, 94vw)"
      :close-on-click-modal="false" :show-close="!busy" :close-on-press-escape="!busy" destroy-on-close>
      <p v-if="target">{{ target.name }} · {{ target.code }} · {{ target.department }}。请核实本人账号，变更会暂停同企业相关范围，需重新核对。</p>
      <p v-else>仅在已核实为有意撤权时确认。系统将完整复核，仅恢复当前仍获授权的成员。</p>
      <el-form label-position="top">
        <el-form-item v-if="target" :label="target.bindingRevision ? '新企微账号' : '候选企微账号'">
          <el-input v-model="userid" :disabled="busy || !target.bindingRevision" maxlength="192" />
        </el-form-item>
        <el-form-item label="确认依据"><el-input v-model="reason" maxlength="192" :disabled="busy" placeholder="请说明核实方式，勿填写手机号" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="dialog=false">取消</el-button>
        <el-button type="primary" :loading="busy" :disabled="!reason.trim() || (!!target && !userid.trim())" @click="confirm">确认并提交</el-button>
      </template>
    </el-dialog>
  </div>
</template>
<script setup lang="ts">
import { randomId } from '@/utils/random-id'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import OrderStatisticsPanel from '@/components/supply/OrderStatisticsPanel.vue'
import { scopeApi, type Member, type Choice, type Report } from '@/api/core/wecom-scope'
import { toast } from '@/utils/feedback'

const filters = { ALL:'全部结果', ALIGNED:'已对齐', CANDIDATE:'待确认', GAP:'缺口名单', UNKNOWN:'待核实', EXTRA:'企微单边' }
const reasons: Record<string,string> = {
  ALIGNED:'已对齐', CANDIDATE:'候选待确认', UNMAPPED:'未映射', EXTRA:'企微单边',
  CONFLICT:'账号或部门冲突', INACTIVE:'未激活', NOT_VISIBLE:'应用不可见', NO_CONTACT:'未开客户联系',
  ASSIGNMENT_UNKNOWN:'任职待核实',
}
const scope=ref(''), filter=ref('ALL'), page=ref(1), size=ref(20)
const choices=ref<Choice[]>([]), report=ref<Report|null>(null)
const busy=ref(false), loading=ref(false), error=ref(''), dialog=ref(false)
const target=ref<Member|null>(null), userid=ref(''), reason=ref('')
const choice=computed(()=>choices.value.find(d=>d.scopeId===scope.value))
const running=computed(()=>report.value?.state==='RUNNING')
const metrics=computed(()=>[
  {label:'HR 在职',count:report.value?.staff}, {label:'已对齐',count:report.value?.aligned},
  {label:'待确认',count:report.value?.candidates}, {label:'明确缺口',count:report.value?.gaps},
  {label:'待核实',count:report.value?.unknown}, {label:'企微单边',count:report.value?.extra},
])
const notice=computed(()=>{
  const r=report.value
  if(!r || r.state==='NEVER') return ''
  if(running.value) return '正在核对，完成前保留上次成功结果。'
  if(r.state==='FAILED') return '本次核对失败，授权已暂停。以下为历史结果。原因代码 '+r.error
  if(r.state==='SHRINK') return `授权范围缩小，当前暂停。较上次成功核对有 ${r.removed} 人离开在职范围（含调岗、离职）。以下为本次候选结果，请核对差异。`
  return r.paused ? '授权已暂停，请重新核对后再确认映射。' : ''
})
const time=(s:string|null)=>s?new Date(s).toLocaleString('zh-CN'):'—'
const status=(reasonCode:string,value:boolean)=>['UNMAPPED','ASSIGNMENT_UNKNOWN'].includes(reasonCode)?'—':value?'是':'否'
let sequence=0, timer:ReturnType<typeof setTimeout>|undefined
let payload='', requestId='', run=''
function key(data:unknown) {
  const value=JSON.stringify(data)
  if(value!==payload){payload=value;requestId=randomId()}
  return requestId
}
async function load(){
  const seq=++sequence
  clearTimeout(timer)
  if(!choice.value) return
  loading.value=true
  error.value=''
  try {
    const result=await scopeApi.report(scope.value,filter.value,page.value,size.value)
    if(seq!==sequence) return
    report.value=result
    if(result.state==='RUNNING') timer=setTimeout(load,2500)
  } catch {
    if(seq===sequence){report.value=null;error.value='无法读取当前范围，请检查权限后重试'}
  } finally { if(seq===sequence) loading.value=false }
}
function search(){page.value=1;report.value=null;dialog.value=false;return load()}
function reset(){filter.value='ALL';return search()}
async function initial(){
  const seq=++sequence
  loading.value=true
  try {
    const result=await scopeApi.domains()
    if(seq!==sequence) return
    choices.value=result
    scope.value=result[0]?.scopeId || ''
    error.value=''
    if(scope.value) await search()
  }catch {if(seq===sequence)error.value='无法获取授权范围'}
  finally {if(seq===sequence) loading.value=false}
}
function open(row:Member|null){
  target.value=row;userid.value=row?.bindingRevision?'':row?.userid||'';reason.value=''
  run=report.value?.runId||'';dialog.value=true
}
async function check(shrink=false){
  if(busy.value || running.value || !choice.value?.canCheck) return
  busy.value=true
  try {
    await scopeApi.check(scope.value,key([scope.value,shrink,run,reason.value]),shrink?run:undefined,shrink?reason.value.trim():undefined)
    dialog.value=false;payload='';await load()
  }catch(e){toast.error(e,'核对提交失败，请重试')}
  finally {busy.value=false}
}
async function confirm(){
  if(!target.value) return check(true)
  if(busy.value || !choice.value?.canBind || !run || report.value?.runId!==run) return
  busy.value=true
  try {
    await scopeApi.bind(scope.value,key([scope.value,run,target.value.employeeId,userid.value,reason.value]),run,target.value,userid.value,reason.value.trim())
    dialog.value=false;payload='';toast.success('映射已确认，请重新核对');await load()
  }catch(e){toast.error(e,'映射已变化，请刷新核对')}
  finally {busy.value=false}
}
onMounted(initial)
onBeforeUnmount(()=>{sequence++;clearTimeout(timer)})
</script>
<style scoped>
.employee-scope { display: flex; flex-direction: column; gap: 12px; }
.context { display:flex; flex-wrap:wrap; align-items:center; gap:6px 22px; font-size:13px; color:var(--el-text-color-regular); }
.context strong { color:var(--el-text-color-primary); font-size:15px; }
.secondary,.evidence { color:var(--el-text-color-secondary); font-size:12px; }
.account { overflow-wrap:anywhere; user-select:text; }
.order-summary { display:grid; grid-template-columns:repeat(6,minmax(108px,1fr)); gap:14px; }
.order-summary__metric { display:grid; gap:6px; }
.order-summary__value { font-size:21px; font-variant-numeric:tabular-nums; }
.order-summary__label { color:var(--el-text-color-regular); font-size:13px; }
</style>
