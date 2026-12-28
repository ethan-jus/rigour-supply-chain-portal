<script setup lang="ts">
import { randomId } from '@/utils/random-id'
import { computed, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { corrections, type Kind, type Change, type Subject, type Preview } from '@/api/core/match-corrections'
import type { StoreContact } from '@/api/core/crm-store-contacts'
import { crmStoreApi } from '@/api/core/crm-store'

const props = defineProps<{ employeeBound?: boolean; storeId: string; contacts: StoreContact[] }>()
const emit = defineEmits<{ saved: [] }>()
const auth = getActivePinia() ? useAuthStore() : null
const allowed = computed(() => auth?.hasPermission('crm:match:correct-preview') && auth.hasPermission('crm:store:library-read'))
const previewAllowed = computed(() => props.employeeBound && ['crm:match:person-confirm','crm:store:manage',
  'crm:store:wecom-identity','crm:store:wecom-status'].every(p => auth?.hasPermission(p)))
const write = computed(() => previewAllowed.value && !!auth?.hasPermission('crm:match:correct'))
const retry = computed(() => write.value && !!auth?.hasPermission('crm:match:correct-replay'))
const kinds: Record<Kind,string> = { STORE:'错店', BRANCH:'错分店', PERSON:'错人', TIME:'任职时间有误' }
const states: Record<Subject['state'],string> = { CONFIRMED:'已确认', PENDING:'等待刷新', DISPATCHING:'刷新中',
  PARTIAL:'部分刷新', DEAD:'刷新失败', CLOSED:'刷新完成' }
const opened = ref(false), busy = ref(false), message = ref(''), error = ref('')
const items = ref<Subject[]>([]), selected = ref<Subject>(), action = ref<'change'|'undo'|'retry'>('change')
const kind = ref<Kind>('STORE'), reason = ref(''), start = ref(''), end = ref('')
const keyword = ref(''), target = ref(''), shops = ref<{id:string;name:string;address:string}[]>([])
const preview = ref<Preview>(), command = ref<Change>(), checked = ref(false)
const contact = (id: string) => props.contacts.find(p => p.id === id)?.name || '原联系人'
const others = computed(() => props.contacts.filter(p => p.status === 'ACTIVE' && p.id !== selected.value?.person))
const targetLabel = computed(() => kind.value === 'PERSON' ? contact(target.value) : shops.value.find(s => s.id === target.value)?.name)
const format = (ms: number) => new Date(ms + 28800000).toISOString().slice(0,23)
const display = (ms: number) => format(ms).replace('T',' ').slice(0,19)
const date = (value: string) => Date.parse(value + '+08:00')
const online = () => allowed.value && !document.hidden && navigator.onLine
let epoch = 0, deadline = 0, timer: ReturnType<typeof setTimeout> | undefined
function invalidate() { preview.value = undefined; command.value = undefined; checked.value = false }
function cancel() {
  invalidate()
  selected.value = undefined
  reason.value = keyword.value = target.value = start.value = end.value = ''
  shops.value = []
}
function close() {
  epoch++; clearTimeout(timer); deadline = 0; cancel()
  items.value = []; opened.value = busy.value = false; message.value = error.value = ''
}
function visibility() { if (!online()) close() }
watch([allowed, previewAllowed, write, retry, () => authorizationKey(auth?.user), () => props.storeId, () => props.contacts], close, { flush: 'sync' })
watch([reason, target, start, end], invalidate, { flush: 'sync' })
watch(kind, () => { invalidate(); target.value = keyword.value = ''; shops.value = [] }, { flush: 'sync' })
watch(keyword, () => { if (kind.value !== 'PERSON') { target.value = ''; shops.value = [] } }, { flush: 'sync' })
onMounted(() => { window.addEventListener('offline', close); document.addEventListener('visibilitychange', visibility) })
onDeactivated(close)
onBeforeUnmount(() => { close(); window.removeEventListener('offline', close); document.removeEventListener('visibilitychange', visibility) })

async function load() {
  close(); opened.value = true
  if (!online()) { error.value = '请联网后重新读取'; return }
  const key = epoch
  busy.value = true
  deadline = Date.now() + 25000
  try {
    const rows = await corrections.list(props.storeId)
    if (key !== epoch || !online()) return
    if (Date.now() >= deadline || rows.some(s => s.store !== props.storeId || !s.version)) throw new Error()
    items.value = rows
    timer = setTimeout(() => {
      if (key === epoch) { close(); error.value = '授权已到期，请重新读取' }
    }, deadline - Date.now())
  } catch { if (key === epoch) error.value = '无法读取，请核对权限后刷新' }
  finally { if (key === epoch) busy.value = false }
}
function choose(row: Subject, mode: typeof action.value) {
  cancel(); error.value = message.value = ''
  selected.value = row; action.value = mode
  kind.value = mode === 'undo' && row.kind ? row.kind : 'STORE'
  start.value = format(mode === 'undo' && row.fromMs ? row.fromMs : row.started)
  end.value = mode === 'undo' && row.untilMs ? format(row.untilMs) : ''
}
async function search() {
  if (!online() || busy.value || !keyword.value.trim()) return
  const key = epoch
  busy.value = true
  try {
    const rows = await crmStoreApi.list({ view:'ALL', keyword:keyword.value.trim(), size:30 })
    if (key === epoch) shops.value = rows.items.filter(s => s.id !== props.storeId)
  } catch { if (key === epoch) error.value = '未能读取授权门店' }
  finally { if (key === epoch) busy.value = false }
}
async function submit() {
  const row = selected.value
  if (!row || !online() || busy.value || Date.now() >= deadline) return
  const key = epoch, undo = action.value === 'undo'
  error.value = ''
  if (!reason.value.trim()) { error.value = '请填写核实依据'; return }
  busy.value = true
  try {
    if (action.value === 'retry') {
      if (!retry.value || !checked.value || row.state !== 'DEAD') return
      const result = await corrections.retry(row,reason.value.trim())
      if (!result.id || result.id !== row.latest) throw new Error()
    } else if (!preview.value) {
      const fromMs = date(start.value), untilMs = end.value ? date(end.value) : null
      if (!Number.isFinite(fromMs) || fromMs > Date.now() || (untilMs !== null &&
          (!Number.isFinite(untilMs) || untilMs <= fromMs || untilMs > Date.now())) ||
          (!undo && kind.value !== 'TIME' && !target.value)) {
        error.value = '请选择正确目标及已发生的有效期间'; return
      }
      const c: Change = { requestId:randomId(),decision:row.decision,store:row.store,version:row.version,
        kind:kind.value,fromMs,untilMs,reason:reason.value.trim(),reverse:undo ? row.latest : null,
        ...(!undo && kind.value === 'PERSON' ? { targetPerson:target.value } : {}),
        ...(!undo && ['STORE','BRANCH'].includes(kind.value) ? { targetStore:target.value } : {}) }
      const result = await corrections.preview(c)
      if (key !== epoch || !online()) return
      if (result.referred) {
        row.referral = true; cancel(); message.value = '已转授权运营复核，未变更关系'; return
      }
      if (result.successor) { error.value = '已有后续变更，请交授权运营复核'; return }
      if (!result.token || result.version !== c.version || result.fromMs !== fromMs || (result.untilMs ?? null) !== untilMs ||
          result.documents !== 0 || result.summaries !== 0 || result.expires <= Date.now()) throw new Error()
      command.value = c; preview.value = result
      return
    } else {
      if (!checked.value || !write.value || !command.value || !preview.value.token || preview.value.expires <= Date.now()) return
      const result = await corrections.confirm(command.value,preview.value.token)
      if (!result.id || result.state !== 'PENDING') throw new Error()
    }
    if (key !== epoch || !online()) return
    close(); message.value = '已提交，请刷新查看两端处理进度'; emit('saved')
  } catch {
    if (key === epoch) error.value = preview.value ? '未收到有效回执，可原样重试或刷新核对' : '无法办理，请刷新后核对。跨城或受限关系请交授权运营处理。'
  } finally { if (key === epoch) busy.value = false }
}
</script>

<template>
  <section v-if="allowed" class="correction">
    <div class="line">
      <button type="button" :disabled="busy" @click="load">{{ opened ? '刷新进度' : '人店纠错与撤销' }}</button>
      <button v-if="opened" type="button" @click="close">收起</button>
      <span v-if="message" role="status">{{ message }}</span>
      <span v-if="error" role="alert">{{ error }}</span>
    </div>
    <template v-if="opened && !selected">
      <p v-if="busy">正在核对关系…</p>
      <p v-else-if="!items.length && !error">当前门店没有可查看的确认记录</p>
      <article v-for="row in items" :key="row.decision">
        <div class="line"><strong>{{ contact(row.person) }} · {{ row.label }}</strong>{{ states[row.state] }}</div>
        <p v-if="row.referral">待授权运营复核 · 请重新核对目标与依据</p>
        <p>任职起点 {{ display(row.started) }}</p>
        <p v-if="row.kind && row.fromMs">{{ kinds[row.kind] }} · {{ display(row.fromMs) }} 至 {{ row.untilMs ? display(row.untilMs) : '今' }}</p>
        <button v-if="row.state === 'DEAD' && retry" type="button" @click="choose(row,'retry')">重试未完成项</button>
        <p v-else-if="row.successor">已有后续变更，请交授权运营复核</p>
        <div v-else-if="previewAllowed && ['CONFIRMED','CLOSED'].includes(row.state)" class="line">
          <button class="adjust" type="button" @click="choose(row,'change')">纠错预演</button>
          <button v-if="row.reversible" type="button" @click="choose(row,'undo')">撤销上次纠错</button>
        </div>
      </article>
    </template>
    <fieldset v-if="selected" :disabled="busy">
      <legend>{{ contact(selected.person) }} · {{ action === 'retry' ? '重试未完成项' : action === 'undo' ? '撤销上次纠错' : '纠错' }}</legend>
      <template v-if="action !== 'retry'">
        <label>纠错类型<select v-model="kind" :disabled="action === 'undo'">
          <option v-for="(label,k) in kinds" :key="k" :value="k">{{ label }}</option>
        </select></label>
        <template v-if="action === 'change'">
          <label v-if="kind === 'PERSON'">正确联系人<select v-model="target"><option value="">请选择本店联系人</option>
            <option v-for="p in others" :key="p.id" :value="p.id">{{ p.name }} · {{ p.role }}</option>
          </select></label>
          <template v-else-if="kind !== 'TIME'">
            <div class="line"><input v-model="keyword" placeholder="输入目标门店名称"/><button type="button" @click="search">查找</button></div>
            <label v-for="shop in shops" :key="shop.id"><input v-model="target" type="radio" :value="shop.id"/>{{ shop.name }} · {{ shop.address }}</label>
          </template>
        </template>
        <p>北京时间，结束时间不包含在内。留空表示持续有效。</p>
        <label>开始<input v-model="start" type="datetime-local" step="0.001" :disabled="action === 'undo'"/></label>
        <label>结束<input v-model="end" type="datetime-local" step="0.001" :disabled="action === 'undo'"/></label>
      </template>
      <label>操作依据<input v-model="reason" maxlength="500" placeholder="填写核实结果及原因"/></label>
      <div v-if="preview" class="summary">
        <strong>{{ action === 'undo' ? '恢复上次纠错前的关系' : targetLabel || kinds[kind] }}</strong>
        <p v-if="preview.targetLabel">核对目标 {{ preview.targetLabel }}</p>
        <p>涉及 {{ preview.relations }} 项关系 · 订单与回款变更 {{ preview.documents }} 笔 · 汇总变更 {{ preview.summaries }} 项</p>
        <span>{{ end ? '仅登记历史期间，不替换当前联系人' : '更新当前关系，保留原始凭据' }}</span>
      </div>
      <label v-if="(preview && write) || action === 'retry'"><input v-model="checked" type="checkbox"/>已核对对象和处理范围</label>
      <div class="line">
        <button v-if="!preview || write" type="button" class="submit" :disabled="(!!preview || action === 'retry') && !checked" @click="submit">
          {{ action === 'retry' ? '确认重试' : !preview ? '预演影响' : action === 'undo' ? '确认撤销' : '确认纠错' }}
        </button>
        <button type="button" @click="cancel">返回</button>
      </div>
    </fieldset>
  </section>
</template>

<style scoped>
.correction { margin-block: 8px; font-size: 14px; line-height: 1.6; overflow-wrap: anywhere; }
.line, label { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-block:8px; }
article { padding-block:10px; border-bottom:1px solid var(--el-border-color); }
fieldset { margin:12px 0; border:1px solid var(--el-border-color); border-radius:6px; min-width:0; }
button, input, select { font:inherit; color:inherit; padding:5px 10px; border:1px solid var(--el-border-color); border-radius:4px; background:var(--el-bg-color); max-width:100%; }
button { cursor:pointer; color:var(--el-color-primary); }
button:disabled { opacity:.55; cursor:default; }
.submit { background:var(--el-color-primary); color:white; }
[role=alert] { color:var(--el-color-danger); }
.summary { padding:10px; background:var(--el-fill-color-light); }
p { margin:4px 0; color:var(--el-text-color-secondary); }
</style>
