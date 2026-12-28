<script setup lang="ts">
import { randomId } from '@/utils/random-id'
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { reviewApi, type Action, type Card, type Decision, type Preview, type ReviewPage } from '@/api/core/review-cases'
import { crmStoreContactsApi, type ContactView, type StoreContact } from '@/api/core/crm-store-contacts'
import { crmStoreApi } from '@/api/core/crm-store'
const props = defineProps<{ employeeBound?: boolean; view: ContactView | 'SOURCE'; storeId?: string; contacts?: StoreContact[]; city?: string; autoOpen?: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const auth = getActivePinia() ? useAuthStore() : null
const actor = computed(() => authorizationKey(auth?.user))
const has = (code: string) => !!auth?.hasPermission(code)
const source = computed(() => props.view === 'SOURCE')
const allowed = computed(() => has('crm:match:case-read') && (source.value
  ? has('crm:match:read') && has('crm:store:library-read') && !!props.city
  : has(props.view === 'MINE' ? 'crm:pool:private-read' : props.view === 'TEAM' ? 'crm:pool:team-read' : 'crm:store:library-read')))
const operator = computed(() => props.employeeBound && ['crm:match:person-confirm','crm:store:wecom-identity',
  'crm:store:wecom-status', props.view === 'MINE' ? 'crm:store:visit-write' : 'crm:store:manage'].every(has))
const writable = computed(() => !source.value && operator.value && has('crm:match:case-decide'))
const batch = computed(() => writable.value && has('crm:match:batch-preview') && has('crm:match:batch-decide'))
const canExport = computed(() => props.employeeBound && (source.value || operator.value) && has('crm:match:case-export'))
const open = ref(false), busy = ref(false), error = ref(''), message = ref('')
const data = ref<ReviewPage>(), page = ref(1), state = ref('ACTIVE')
const group = ref<Card[]>([]), selected = ref<string[]>([]), preview = ref<Preview>()
const action = ref<Action>('CONFIRM'), reason = ref(''), role = ref(''), name = ref(''), checked = ref(false)
const people = ref<StoreContact[]>([]), person = ref(''), keyword = ref('')
const targets = ref<string[]>([]), shops = ref<{id:string; name:string; address:string}[]>([])
const row = computed(() => group.value[0])
const existing = computed(() => people.value.find(p => p.id === person.value))
const multi = ref(false)
const labels: Record<string,string> = { VISIT:'拜访时选择了企微好友，需核对本店任职', RECHECK:'门店已重新选择，请复核',
  IDENTITY_CONFLICT:'身份冲突，需运营补证', OPEN:'待处理', HELD:'待核实', OPERATIONS:'运营介入', EXCLUDED:'已排除',
  CONFIRMED:'已确认', REPLACED:'已换店或拆分', PENDING:'待核', ACTIVE:'在办', ALL:'全部',
  CONFIRM:'确认关联', NOT_PERSON:'不是此人', DEFER:'待核实', CHANGE_STORE:'换店', SPLIT:'涉及多店', ESCALATE:'转交负责人', CLAIM:'认领核实卡',
  PHONE_ONLY:'仅电话命中', BRANCH:'分店不明', UNMATCHED:'无可靠候选', AMBIGUOUS:'多个候选' }
const actions = computed<Action[]>(() => {
  if (multi.value) return ['DEFER','NOT_PERSON','ESCALATE']
  if (row.value?.state === 'OPERATIONS') return ['CLAIM']
  const list:Action[] = ['CHANGE_STORE','SPLIT','NOT_PERSON','DEFER','ESCALATE']
  if (row.value?.reason !== 'IDENTITY_CONFLICT') list.unshift('CONFIRM')
  return list
})
const period = (ms: number) => ms && Number.isFinite(new Date(ms).valueOf())
  ? new Intl.DateTimeFormat('zh-CN',{ timeZone:'Asia/Shanghai', year:'numeric', month:'2-digit', day:'2-digit' }).format(ms) : '长期'
let epoch = 0, until = 0, timer: ReturnType<typeof setTimeout> | undefined
let fingerprint = '', requestId = ''
function clearForm() {
  group.value = []; preview.value = undefined; checked.value = multi.value = false
  reason.value = role.value = name.value = person.value = keyword.value = ''
  targets.value = []; shops.value = []; people.value = []
  fingerprint = requestId = ''
}
function clear() {
  ++epoch; clearTimeout(timer); clearForm(); selected.value = []; busy.value = false
  data.value = undefined; error.value = message.value = ''; until = 0
}
function close() { clear(); open.value = false; page.value = 1; state.value = 'ACTIVE' }
const online = () => allowed.value && navigator.onLine && !document.hidden
function visibility() { if (!online()) close() }
watch([allowed,actor,writable,batch,canExport,() => props.view,() => props.storeId,() => props.city,() => props.contacts], close, { flush:'sync' })
watch(action, () => { targets.value = []; shops.value = []; keyword.value = '' }, { flush:'sync' })
watch([action,person,reason,name,role,targets], () => { checked.value = false; preview.value = undefined }, { deep:true,flush:'sync' })
onMounted(() => { if (props.autoOpen && allowed.value) void load(); window.addEventListener('offline',close); document.addEventListener('visibilitychange',visibility) })
onBeforeUnmount(() => { close(); window.removeEventListener('offline',close); document.removeEventListener('visibilitychange',visibility) })
onDeactivated(close)
function query():Record<string,string> {
  return { view:props.view, state:state.value, ...(props.storeId?{storeId:props.storeId}:{}), ...(props.city?{city:props.city}:{}) }
}
async function load(n = 1) {
  clear(); open.value = true; page.value = n
  if (!online()) { error.value = '请联网后重新加载'; return }
  const token = epoch, start = Date.now()
  busy.value = true
  try {
    const result = await reviewApi.list({...query(),page:String(n),size:'20'})
    if (token !== epoch || !online()) return
    until = start + Math.min(25000,result.until-result.serverTime)
    if (!Number.isFinite(until) || until <= Date.now() || !Array.isArray(result.items) ||
      (props.storeId && result.items.some(r => r.storeId !== props.storeId))) throw new Error()
    data.value = result
    timer = setTimeout(() => { if (token === epoch) { clear(); error.value = '授权已到期，请刷新核实卡' } },until-Date.now())
  } catch { if (token === epoch) error.value = '无法读取核实卡，请检查权限后刷新' }
  finally { if (token === epoch) busy.value = false }
}
async function edit(rows:Card[], many = false) {
  if (busy.value || !writable.value || !rows.length || !online() || Date.now() >= until) return
  clearForm(); error.value = message.value = ''
  if (rows.some(r => r.city !== rows[0]?.city)) { error.value = '请只选同一城市的核实卡'; return }
  group.value = rows; multi.value = many; action.value = actions.value[0]!
  const item = rows[0]!
  if (many || item.linked || item.state === 'OPERATIONS' || item.reason === 'IDENTITY_CONFLICT') return
  const token = epoch
  busy.value = true
  try {
    const contacts = props.contacts ?? (await crmStoreContactsApi.list(item.storeId,props.view as ContactView))
    if (token === epoch) people.value = contacts.filter(p => p.status === 'ACTIVE')
  } catch { if (token === epoch) { clearForm(); error.value = '读取本店联系人失败，请刷新' } }
  finally { if (token === epoch) busy.value = false }
}
function batchEdit() { void edit(data.value?.items.filter(r=>selected.value.includes(r.id)) || [],true) }
async function search() {
  if (!keyword.value.trim() || busy.value || !online()) return
  const token = epoch
  busy.value = true
  try {
    const results = (await crmStoreApi.list({view:props.view as ContactView,keyword:keyword.value.trim(),size:30})).items
    if (token === epoch) {
      const kept = shops.value.filter(s => targets.value.includes(s.id))
      shops.value = kept.concat(results.filter(s => s.id !== row.value?.storeId && !targets.value.includes(s.id))
        .map(s=>({id:s.id,name:s.name,address:s.address})))
    }
  } catch { if (token === epoch) error.value = '无法搜索门店' }
  finally { if (token === epoch) busy.value = false }
}
function payload(): Decision {
  const act = action.value
  const found = existing.value
  const r = row.value!
  const text = found?.role || r.role || role.value.trim()
  const shops = act === 'SPLIT' || act === 'CHANGE_STORE' ? targets.value : []
  if (!reason.value.trim() || (act === 'CHANGE_STORE' && (shops.length !== 1 || shops.includes(r.storeId))) ||
    (act === 'SPLIT' && (shops.length < 2 || shops.length > 10)) ||
    (act === 'CONFIRM' && (!text || (!r.linked && !found && !name.value.trim())))) throw new Error('missing')
  const items = group.value.map(c=>({ id:c.id,version:c.version!,action:act,targets:shops,
    ...(act === 'CONFIRM' ? {role:text,name:found || c.linked ? '' : name.value.trim(),contactId:found?.id,
      personRevision:found?.personRevision,relationRevision:found?.revision}:{} ) }))
  const body = { view:props.view,reason:reason.value.trim(),items }
  const key = JSON.stringify(body)
  if (key !== fingerprint) { requestId = randomId(); fingerprint = key }
  return { ...body,requestId,preview:preview.value?.key }
}
async function submit() {
  if (busy.value || !online() || !writable.value || !row.value || Date.now()>=until || (multi.value && !batch.value)) return
  if ((!multi.value || preview.value) && !checked.value) return
  const token = epoch
  busy.value = true; error.value = ''
  try {
    const body = payload()
    if (multi.value && !preview.value) {
      const plan = await reviewApi.preview(body)
      if (token !== epoch) return
      if (!plan.key || plan.impact.length !== body.items.length ||
          plan.impact.some((v,i) => v.id !== body.items[i]?.id || v.action !== body.items[i]?.action || v.changedOrders !== 0)) throw new Error()
      preview.value = plan
      return
    }
    await reviewApi.decide(body)
    if (token !== epoch || !online()) return
    emit('saved')
    await load()
    if (open.value) message.value = '核实结果已保存'
  } catch (e) {
    if (token === epoch) error.value = e instanceof Error && e.message === 'missing' ? '请补全核实依据、联系人或目标门店' : '未收到有效回执，可原样重试或刷新核对最新分派'
  } finally { if (token === epoch) busy.value = false }
}
async function download() {
  if (!canExport.value || !online() || busy.value || Date.now() >= until) return
  const token = epoch
  busy.value = true
  try {
    const rows = await reviewApi.exportRows(query())
    if (token !== epoch || !online() || !canExport.value) return
    const lines = [['分类','城市代码','门店','地址','联系信息','原因','开始日期','截至日期','涉及订单'],
      ...rows.map(r=>[labels[r.category],r.city,r.name,r.address,r.contact,labels[r.reason] || '需运营补证',
        period(r.fromMs),r.untilMs ? period(r.untilMs) : '至今',String(r.orders)])]
    const csv = lines.map(line => line.map(v => '"' + (v || '').replace(/^[\s=+@-]+/,"'").replaceAll('"','""') + '"').join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF',csv],{ type:'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url; anchor.download = '例外核实清单.csv'; anchor.click()
    setTimeout(()=>URL.revokeObjectURL(url),1000)
  } catch { if (token === epoch) error.value = '导出失败，请检查权限后刷新' }
  finally { if (token === epoch) busy.value = false }
}
</script>

<template>
  <div v-if="allowed" class="review-cards">
    <div class="rc-actions">
      <button type="button" :disabled="busy" @click="load()">{{ open ? '刷新核实卡' : source ? '查看来源例外' : '例外核实卡' }}</button>
      <button v-if="open" type="button" @click="close">收起</button>
      <select v-if="open && !source" v-model="state" aria-label="核实进度" :disabled="busy" @change="load()">
        <option v-for="k in ['ACTIVE','ALL','PENDING','CONFIRMED','EXCLUDED','OPERATIONS']" :key="k" :value="k">{{ labels[k] }}</option>
      </select>
      <button v-if="open && canExport && data?.total && !row" type="button" :disabled="busy" @click="download">导出当前筛选</button>
    </div>
    <template v-if="open">
      <p v-if="error" class="rc-error" role="alert">{{ error }}</p>
      <p v-if="message" role="status">{{ message }}</p>
      <p v-if="busy">正在核对…</p>
      <template v-if="data && !row">
        <p v-if="source">仅供运营补证，来源与交易不变。</p>
        <p v-else>{{ data.total }} 组 · 已派 {{ data.metrics.delivered }} · 已处理 {{ data.metrics.completed }}<span v-if="data.metrics.medianMs != null"> · 耗时中位数 {{ Math.round(data.metrics.medianMs/1000) }} 秒</span></p>
        <p v-if="data.status === 'DISABLED'">该城市尚未启用来源试算</p>
        <p v-else-if="data.status === 'NO_BATCH'">该城市暂无试算批次</p>
        <p v-else-if="data.status === 'NO_EMPLOYEE'">未绑定业务员工，暂无本人核实卡</p>
        <p v-else-if="!data.total">当前范围暂无核实卡</p>
        <button v-if="batch && selected.length" type="button" class="rc-batch" :disabled="busy" @click="batchEdit">批量核实 {{ selected.length }} 组</button>
        <article v-for="c in data.items" :key="c.id">
          <div class="rc-actions">
            <input v-if="batch && c.version && ['OPEN','HELD'].includes(c.state)" v-model="selected" type="checkbox" :value="c.id" :aria-label="'选择'+c.name"/>
            <strong>{{ c.name }}</strong><span>{{ labels[c.state] }}</span>
            <button v-if="writable && c.version && ['OPEN','HELD','OPERATIONS'].includes(c.state)" type="button" class="rc-edit" :disabled="busy" @click="edit([c])">{{ c.state === 'OPERATIONS' ? '认领' : '核实' }}</button>
          </div>
          <p>{{ c.address || '暂无候选地址' }} · {{ c.contact }}</p>
          <p>{{ labels[c.reason] || '匹配证据不足，需运营补证' }} · {{ c.orders }} 单 · {{ period(c.fromMs) }} 至 {{ c.untilMs ? period(c.untilMs) : '今' }}</p>
        </article>
        <div v-if="data.total > 20" class="rc-actions">
          <button type="button" :disabled="page === 1 || busy" @click="load(page-1)">上一页</button>
          <span>{{ page }} / {{ Math.ceil(data.total/20) }}</span>
          <button type="button" :disabled="page*20 >= data.total || busy" @click="load(page+1)">下一页</button>
        </div>
      </template>
      <fieldset v-if="row" :disabled="busy">
        <legend>{{ multi ? '核实 '+group.length+' 组' : row.name + ' · ' + row.contact }}</legend>
        <label>处理方式<select v-model="action"><option v-for="k in actions" :key="k" :value="k">{{ labels[k] }}</option></select></label>
        <template v-if="action === 'CONFIRM'">
          <label v-if="!row.linked">本店联系人<select v-model="person"><option value="">无电话新建</option><option v-for="p in people" :key="p.id" :value="p.id">{{ p.name }} · {{ p.role }}</option></select></label>
          <input v-if="!row.linked && !existing" v-model="name" maxlength="100" placeholder="姓名或称呼"/>
          <span v-if="row.role || existing">保留本店原角色 · {{ existing?.role || row.role }}</span>
          <input v-else v-model="role" maxlength="50" placeholder="本店角色"/>
        </template>
        <template v-if="action === 'SPLIT' || action === 'CHANGE_STORE'">
          <div class="rc-actions"><input v-model="keyword" placeholder="搜索授权门店"/><button type="button" @click="search">查找</button></div>
          <label v-if="action === 'SPLIT'"><input v-model="targets" type="checkbox" :value="row.storeId"/>保留本店</label>
          <label v-for="s in shops" :key="s.id"><input v-model="targets" type="checkbox" :value="s.id"/>{{ s.name }} · {{ s.address }}</label>
          <p>已选 {{ targets.length }} 家。换店选 1 家，拆分选 2 至 10 家。只重算候选，不直接关联。</p>
        </template>
        <input v-model="reason" maxlength="500" placeholder="填写核实依据"/>
        <div v-if="preview">
          <p v-for="i in preview.impact" :key="i.id">{{ i.name }} · {{ labels[i.action] }} · 变更订单 {{ i.changedOrders }} 笔</p>
        </div>
        <label v-if="!multi || preview"><input v-model="checked" type="checkbox"/>我已核对门店、人员和处理结果</label>
        <div class="rc-actions">
          <button type="button" class="rc-submit" :disabled="(!multi || !!preview) && !checked" @click="submit">{{ multi && !preview ? '预演影响' : '确认提交' }}</button>
          <button type="button" @click="clearForm">返回</button>
        </div>
      </fieldset>
    </template>
  </div>
</template>
<style scoped>
.review-cards { --rc-accent: var(--el-color-primary,#265ce0); font-size: 14px; line-height: 1.5; margin-block: 8px; overflow-wrap: anywhere; }
.rc-actions, label { display:flex; align-items:center; flex-wrap:wrap; gap:8px; }
article { padding:12px 0; border-bottom:1px solid var(--el-border-color,#e6e8ec); }
strong { flex:1; min-width:96px; }
p { margin:6px 0; font-size:13px; color:var(--el-text-color-secondary,#606877); }
button,input,select { font:inherit; max-width:100%; box-sizing:border-box; padding:7px 9px; background:var(--el-bg-color,#fff); color:inherit; border:1px solid var(--el-border-color,#d9dde4); border-radius:6px; }
button { cursor:pointer; color:var(--rc-accent); }
button:disabled { opacity:.55; cursor:default; }
.rc-submit { background:var(--rc-accent); color:white; }
fieldset { display:grid; gap:10px; min-width:0; border:1px solid var(--el-border-color,#ddd); padding:12px; margin:10px 0; border-radius:8px; }
.rc-error { color:var(--el-color-danger,#b52b24); }
</style>
