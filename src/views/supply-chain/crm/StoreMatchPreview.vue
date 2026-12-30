<template>
  <section v-if="allowed" class="supply-page supply-page--business-main preview">
    <OrderRegisterFilterCard class="order-register-filter--compact" :loading="loading" @search="search" @reset="reset">
      <template #primary>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="city" aria-label="试算城市" filterable placeholder="选择城市" @change="search">
            <el-option v-for="item in cities" :key="item.code" :value="item.code" :label="item.name" />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="state" aria-label="匹配状态" @change="search">
            <el-option v-for="(label, key) in states" :key="key" :label="label" :value="key" />
          </el-select>
        </div>
      </template>
      <template v-if="pilotActive" #actions>
        <el-button v-if="canReport" :loading="loading" :disabled="!transactions" @click="details = true">交易预演</el-button>
        <el-button v-if="pilot?.generate && canWrite" :disabled="loading || busy" @click="generateOpen = true">生成西安试算</el-button>
      </template>
    </OrderRegisterFilterCard>
    <el-alert v-if="pilotError" :title="pilotError" type="warning" :closable="false" />
    <el-dialog v-if="pilotActive && canReport && transactions" v-model="details" append-to-body
      title="西安 · 交易只读预演" width="min(1240px, 96vw)" top="4vh" destroy-on-close>
      <StoreRehearsal :report="transactions" />
    </el-dialog>
    <el-dialog v-if="pilotActive && canWrite && pilot?.generate" v-model="generateOpen" title="生成西安试算"
      width="min(480px, 94vw)" append-to-body :close-on-click-modal="false">
      读取西安市当前订货宝来源与可见订单，保存新一批候选供逐项核准。不会自动绑店、创建门店或改账。
      <template #footer>
        <el-button :disabled="busy" @click="generateOpen = false">取消</el-button>
        <el-button type="primary" :loading="busy" @click="generate">确认试算</el-button>
      </template>
    </el-dialog>
    <el-dialog v-if="pending && pilotActive && canWrite" :model-value="true" width="min(510px, 94vw)"
      append-to-body :close-on-click-modal="false" :title="pending.linkId ? '撤回绑定' : '核准绑定'"
      @close="pending = null">
      <strong>订货宝 {{ pending.number }} · {{ pending.name }}</strong>
      <p>{{ pending.address }} · 门店 {{ pending.storeId }}</p>
      <p>从 {{ time(pending.fromMs) }} 至 {{ time(pending.untilMs) }}。只变更来源关联，历史交易和归属保持原样。</p>
      <el-input v-model="reason" type="textarea" :rows="3" maxlength="240" show-word-limit
        aria-label="核实依据或撤回原因" placeholder="填写核实依据或撤回原因" />
      <template #footer>
        <el-button :disabled="busy" @click="pending = null">取消</el-button>
        <el-button type="primary" :loading="busy" :disabled="!reason.trim()" @click="decide">
          {{ pending.linkId ? '确认撤回' : '确认核准' }}
        </el-button>
      </template>
    </el-dialog>
    <el-alert v-if="failed" title="读取失败，请检查当前权限后重试" type="error" :closable="false" />
    <el-empty v-else-if="!city" description="当前范围暂无可选城市" />
    <div v-else v-loading="loading" class="results">
      <ReviewCards v-if="auth.hasPermission('crm:match:case-read')" :employee-bound="employeeBound" view="SOURCE" :city="city" />
      <p class="hint">仅供核对，不会建店或更改交易归属。期间按北京时间显示，含开始时刻，不含结束时刻。</p>
      <template v-if="report?.watermark">
        <p class="batch">批次水位 {{ report.watermark }} · 规则 {{ report.rule }} · 当前筛选 {{ report.total }} 条</p>
        <el-table :data="report.items" border row-key="id" max-height="48vh" empty-text="没有符合筛选条件的来源">
          <el-table-column label="试算结果" width="155">
            <template #default="{ row }">
              <el-tag :type="row.state === 'RECOMMEND' ? 'success' : row.state === 'REVIEW' ? 'warning' : 'info'">
                {{ states[row.state] || '待核实' }}
              </el-tag>
              <div class="hint">{{ reasons[row.reason] || '需要核实' }}</div>
            </template>
          </el-table-column>
          <el-table-column v-if="pilotActive" label="原系统编码 / 订货宝编号" min-width="205">
            <template #default="{ row }">
              <template v-if="previews[row.id] && row.version && row.reason !== 'RESTRICTED'">
                <strong>{{ previews[row.id]?.customerName }}</strong>
                <div>{{ previews[row.id]?.customerCode }} / {{ previews[row.id]?.sourceCode }}</div>
                <div v-if="previews[row.id]?.branch" class="hint">分店 {{ previews[row.id]?.branch }}</div>
                <div class="hint">{{ impact(row as MatchRow) }}</div>
              </template>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column label="可见候选与依据" min-width="275">
            <template #default="{ row }">
              <template v-if="row.version && row.reason !== 'RESTRICTED'">
                <div v-for="c in (row as MatchRow).candidates" :key="c.storeId" class="candidate">
                  <strong>{{ c.name }}</strong> · {{ c.storeId }}
                  <div>{{ c.address }}</div>
                  <div class="hint">{{ c.reasons.map(code => reasons[code] || '待核实').join(' · ') }}</div>
                  <el-tag v-if="previews[row.id]?.linkedStoreId === c.storeId" size="small" type="success">已核准</el-tag>
                  <el-button v-if="action(row as MatchRow, c)" link type="primary" :disabled="busy || loading" @click="prepare(row as MatchRow, c)">
                    {{ action(row as MatchRow, c) }}
                  </el-button>
                </div>
                <span v-if="row.state === 'UNMATCHED'">按原流程提报新店并查重</span>
              </template>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column label="影响期间" min-width="168">
            <template #default="{ row }">
              <template v-if="row.version">从 {{ time(previews[row.id]?.fromMs ?? row.fromMs) }}<br />至 {{ time(previews[row.id]?.untilMs ?? row.untilMs) }}</template>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column v-if="!pilotActive" label="单量" align="right" width="82">
            <template #default="{ row }">{{ row.version ? row.orders : '—' }}</template>
          </el-table-column>
          <el-table-column label="试算行 / 证据版本" min-width="145">
            <template #default="{ row }">
              <template v-if="row.version">
                <div :title="row.id">{{ row.id.slice(0, 12) }}</div>
                <span class="hint" :title="row.version">{{ row.version.slice(0, 12) }}</span>
              </template>
              <span v-else>—</span>
            </template>
          </el-table-column>
        </el-table>
        <ListTableFooter>
          <CompactPagination v-model:current-page="page" v-model:page-size="size" :total="report.total"
            :page-sizes="[20, 50, 100]" @current-change="load" @size-change="search" />
        </ListTableFooter>
      </template>
      <el-empty v-else-if="!loading" :description="report?.status === 'DISABLED' ? '该城市尚未启用试算' : '该城市暂无可查看的完整试算批次'" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ReviewCards from './ReviewCards.vue'
import StoreRehearsal from './StoreRehearsal.vue'
import { toast } from '@/utils/feedback'
import { sourceLinks, effective, received, sourceTime as time, yuan, type Pilot, type SourceDecision,
  type SourcePreview, type StoreRehearsal as Rehearsal } from '@/api/core/crm-source-link'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import { matchPreview, type MatchPage, type MatchRow, type MatchCandidate } from '@/api/core/crm-store-match'
import type { AdminArea } from '@/api/core/crm-store'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ areas: AdminArea[]; employeeBound?: boolean; pilot?: Pilot }>()
const auth = useAuthStore()
const allowed = computed(() => !!auth.user && auth.hasPermission('crm:match:read') && auth.hasPermission('crm:store:library-read'))
const cities = computed(() => {
  const direct = ['110000', '120000', '310000', '500000']
  const provinces = new Set(props.areas.filter(a => a.level === 'PROVINCE' && !direct.includes(a.code)).map(a => a.code))
  return props.areas.filter(a => a.level === 'PREFECTURE' || direct.includes(a.code)
    || (a.level === 'COUNTY' && provinces.has(a.parentCode || '')))
})
const states: Record<string, string> = {
  ALL: '全部状态', RECOMMEND: '建议匹配', REVIEW: '待核实', UNMATCHED: '未命中', STALE: '已过期', REUSE: '沿用已核映射',
}
const reasons: Record<string, string> = {
  NO_HIT: '未找到候选', MERGE_CYCLE: '合并链循环', BROKEN_LINK: '映射断开', SOURCE_REGION: '来源地区冲突',
  LINK_OVERLAP: '映射时间重叠', FROZEN: '门店受限', SHARED_PHONE: '多店共用电话', FOREIGN_EXACT: '异地原名相同',
  MULTI_CITY: '多城原名相同', OTHER_CITY: '异地门店', DISTRICT_CONFLICT: '区县冲突', BRANCH_UNPROVEN: '分店信息不足', MULTI_BRANCH: '同品牌多分店',
  TIE: '最高分并列', MULTIPLE_STORES: '多店待甄别', LINK_CONFLICT: '已有映射冲突', VERIFIED_LINK: '已核实映射',
  MERGED: '历史门店已合并', PHONE_ONLY: '仅电话相同', ROAD_ONLY: '仅门牌相同', SHORT_ALIAS: '仅两字别名',
  GENERIC_NAME: '仅通用店名', MULTIPLE_SIGNALS: '多类证据吻合', ONE_SIGNAL: '单类证据', RESTRICTED: '需要核实',
  RECALCULATE: '等待重新试算', NAME: '原名一致', ALIAS: '店名变体', BRAND: '同品牌', EXPLICIT: '历史别名',
  ADDRESS: '地址一致', ROAD: '门牌一致', PHONE: '已核电话一致', LINK: '有效映射', DISTRICT: '同区县', MERGED_FROM: '合并前门店',
}
const city = ref(''), state = ref('ALL'), page = ref(1), size = ref(20)
const loading = ref(false), failed = ref(false), report = ref<MatchPage | null>(null)
const pilotActive = computed(() => props.pilot?.enabled && city.value === '610100' && allowed.value &&
  auth.hasPermission('crm:store:source-read') && report.value?.status !== 'DISABLED')
const canWrite = computed(() => auth.hasPermission('crm:store:manage') && auth.hasPermission('crm:match:correct'))
const canReport = computed(() => auth.hasPermission('order:register-orders:read') && auth.hasPermission('order:register-payments:read'))
const previews = ref<Record<string, SourcePreview>>({})
const transactions = ref<Rehearsal | null>(null)
const details = ref(false), busy = ref(false), generateOpen = ref(false), reason = ref(''), pilotError = ref('')
type Confirmation = Omit<SourceDecision, 'reason'> & {
  name: string; address: string; number: string; fromMs: number; untilMs: number
}
const pending = ref<Confirmation | null>(null)

function impact(row: MatchRow) {
  const source = previews.value[row.id]
  if (!source || !transactions.value || row.fromMs == null || row.untilMs == null) return '—'
  const { fromMs, untilMs } = source
  const orders = transactions.value.orders.filter(o => o.customerId === source.customerId && effective(o)
    && o.at != null && o.at >= fromMs && o.at < untilMs)
  if (source.branch || orders.some(o => o.multipleSources || o.mapping === 'SPLIT')) return '多来源或分店，逐笔核实'
  const payments = orders.flatMap(o => o.payments.filter(received))
  return '可见有效单 ' + orders.length + ' 张 · 回款 ' + payments.length + ' 笔 / ' + yuan(payments.reduce((sum, p) => sum + p.amount, 0)) + ' 元'
}
function action(row: MatchRow, candidate: MatchCandidate) {
  const source = previews.value[row.id]
  if (!pilotActive.value || !row.version || row.reason === 'RESTRICTED' || !source?.writable || !canWrite.value ||
      candidate.reasons.some(r => ['OTHER_CITY', 'MERGED_FROM'].includes(r))) return ''
  if (source.linkId) return source.linkedStoreId === candidate.storeId ? '撤回绑定' : ''
  return source.approvableStores.includes(candidate.storeId) ? '核准绑定' : ''
}
function prepare(row: MatchRow, candidate: MatchCandidate) {
  const source = previews.value[row.id]
  if (!source || !action(row, candidate) || !row.version || row.fromMs == null || row.untilMs == null) return
  reason.value = ''
  pending.value = { sourceId: row.id, version: row.version, storeId: candidate.storeId, name: candidate.name,
    address: candidate.address, linkId: source.linkId, revision: source.revision, number: source.sourceCode,
    fromMs: source.fromMs, untilMs: source.untilMs }
}
async function decide() {
  if (busy.value || !pending.value || !canWrite.value || !pilotActive.value || !reason.value.trim()) return
  const { sourceId, version, storeId, linkId, revision } = pending.value
  const request = sequence
  busy.value = true
  try {
    await sourceLinks.decide({ sourceId, version, storeId, linkId, revision, reason: reason.value.trim() })
    if (request === sequence) toast.success(linkId ? '已撤回绑定' : '已核准绑定')
  } catch (e) {
    if (request === sequence) toast.error(e, '操作未确认，请刷新后核对绑定状态')
  } finally {
    busy.value = false
    if (request === sequence) void load()
  }
}
async function generate() {
  if (busy.value || !canWrite.value || !pilotActive.value || !props.pilot?.generate) return
  const request = sequence
  busy.value = true
  try {
    const count = await sourceLinks.generate()
    if (request === sequence) toast.success('西安试算完成，共 ' + count + ' 个来源')
  } catch (e) {
    if (request === sequence) toast.error(e, '试算未完成，请核对范围与来源版本')
  } finally {
    busy.value = false
    if (request === sequence) reset()
  }
}
let sequence = 0
function clear() {
  sequence++
  report.value = null
  previews.value = {}
  transactions.value = pending.value = null
  details.value = generateOpen.value = false
  pilotError.value = reason.value = ''
  loading.value = failed.value = false
}
async function load() {
  clear()
  if (!allowed.value || document.hidden || !cities.value.some(a => a.code === city.value)) return
  const request = sequence
  loading.value = true
  try {
    const data = await matchPreview(city.value, state.value, page.value, size.value)
    if (request !== sequence || !allowed.value) return
    report.value = data
    if (!pilotActive.value) return
    const ids = data.items.filter(row => row.version && row.reason !== 'RESTRICTED' && row.candidates.length).map(row => row.id)
    const [codes, ledger] = await Promise.allSettled([
      ids.length ? sourceLinks.previews(ids) : {},
      canReport.value ? sourceLinks.report() : null,
    ])
    if (request !== sequence || !pilotActive.value) return
    if (codes.status === 'fulfilled') previews.value = codes.value
    if (ledger.status === 'fulfilled') transactions.value = ledger.value
    if (codes.status === 'rejected' || ledger.status === 'rejected') {
      pilotError.value = '来源或交易依据未完整读取，请核对权限后重新查询'
    }
  } catch {
    if (request === sequence) failed.value = true
  } finally {
    if (request === sequence) loading.value = false
  }
}
function search() { page.value = 1; void load() }
function reset() {
  city.value = cities.value.find(a => a.code === '610100')?.code || cities.value[0]?.code || ''
  state.value = 'ALL'
  search()
}
function visibility() { if (document.hidden) clear(); else void load() }
watch([cities, allowed, () => props.pilot, () => authorizationKey(auth.user)], reset, { flush: 'sync' })
onMounted(() => { document.addEventListener('visibilitychange', visibility); reset() })
onBeforeUnmount(() => { document.removeEventListener('visibilitychange', visibility); clear() })
</script>

<style scoped>
.preview { gap: 10px; min-height: 0; }
.results { min-height: 128px; }
.hint { color: var(--el-text-color-secondary); font-size: 13px; line-height: 1.6; }
.batch { margin: 8px 0; font-weight: 500; }
.candidate { overflow-wrap: anywhere; padding: 4px 0; }
.candidate + .candidate { border-top: 1px solid var(--el-border-color-lighter); }
</style>
