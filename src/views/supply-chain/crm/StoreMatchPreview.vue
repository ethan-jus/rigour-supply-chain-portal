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
    </OrderRegisterFilterCard>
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
          <el-table-column label="可见候选与依据" min-width="275">
            <template #default="{ row }">
              <template v-if="row.version && row.reason !== 'RESTRICTED'">
                <div v-for="c in (row as MatchRow).candidates" :key="c.storeId" class="candidate">
                  <strong>{{ c.name }}</strong> · {{ c.storeId }}
                  <div>{{ c.address }}</div>
                  <div class="hint">{{ c.reasons.map(code => reasons[code] || '待核实').join(' · ') }}</div>
                </div>
                <span v-if="row.state === 'UNMATCHED'">按原流程提报新店并查重</span>
              </template>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column label="影响期间" min-width="168">
            <template #default="{ row }">
              <template v-if="row.version">从 {{ time(row.fromMs) }}<br />至 {{ time(row.untilMs) }}</template>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column label="单量" align="right" width="82">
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
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import { matchPreview, type MatchPage, type MatchRow } from '@/api/core/crm-store-match'
import type { AdminArea } from '@/api/core/crm-store'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ areas: AdminArea[]; employeeBound?: boolean }>()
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
const formatter = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium', hour12: false })
const time = (ms: number) => Number.isFinite(new Date(ms).valueOf()) ? formatter.format(ms) : '长期'
const city = ref(''), state = ref('ALL'), page = ref(1), size = ref(20)
const loading = ref(false), failed = ref(false), report = ref<MatchPage | null>(null)
let sequence = 0
function clear() {
  sequence++
  report.value = null
  loading.value = failed.value = false
}
async function load() {
  clear()
  if (!allowed.value || document.hidden || !cities.value.some(a => a.code === city.value)) return
  const request = sequence
  loading.value = true
  try {
    const data = await matchPreview(city.value, state.value, page.value, size.value)
    if (request === sequence && allowed.value) report.value = data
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
watch([cities, allowed, () => authorizationKey(auth.user)], reset, { flush: 'sync' })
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
