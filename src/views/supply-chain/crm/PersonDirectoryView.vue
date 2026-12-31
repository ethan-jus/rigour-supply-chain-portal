<script lang="ts">
import type { DirectoryFilter } from '@/api/core/person-directory'
// A return from the store is one-shot, scoped to the live login object. Never persist a result.
type ReturnState = {
  filter: DirectoryFilter
  version: number
  top: number
  size: number
  page: number
  until: number
}
const returns = new WeakMap<object, ReturnState>()
</script>

<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { useDirectoryResults } from './directory-results'
import LocatedRecordFilter from '@/components/supply/LocatedRecordFilter.vue'
import { useRouter } from 'vue-router'
import { ownershipLabel } from './store-detail'
import { takeContactJump } from './contact-jump'
import { authorizationKey } from './crm-authorization'
import {
  avatarTone,
  formatDateTime,
  formatShortDate,
  initialChar,
  percentText,
} from './crm-format'
import { ArrowDown, ArrowUp, Refresh, Search, Setting } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { useNavigationStore } from '@/stores/navigation'
import {
  directoryApi,
  type PeoplePage,
  type Person,
  type DirectoryView,
  type StoreLink,
} from '@/api/core/person-directory'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'

const auth = useAuthStore(),
  access = useSupplyAuthorizationStore(),
  navigation = useNavigationStore()
const router = useRouter()

const views = [
  { value: 'MINE', label: '我负责的门店', action: 'crm:pool:private-read' },
  { value: 'TEAM', label: '团队门店', action: 'crm:pool:team-read' },
  { value: 'ALL', label: '全部授权门店', action: 'crm:store:library-read' },
] as const
const allowedViews = computed(() => views.filter((item) => access.can(item.action)))
// Pick a landing view only. Role names never grant page or data access.
const defaultView = (): DirectoryView =>
  auth.user?.roles?.includes('SUPPLY_BOOTSTRAP_ADMIN') &&
  allowedViews.value.some((item) => item.value === 'ALL')
    ? 'ALL'
    : (allowedViews.value[0]?.value ?? 'MINE')

const filter = ref<DirectoryFilter>({ view: defaultView() })
const primaryOption = ref<'PRIMARY' | ''>('')
let applied: DirectoryFilter = { ...filter.value }

const allowed = computed(
  () =>
    !!auth.user &&
    access.context?.mode === 'ACTIVE' &&
    access.can('crm:person:read') &&
    allowedViews.value.some((item) => item.value === filter.value.view),
)

const phoneLabels: Record<string, string> = {
  VERIFIED: '已核实',
  PENDING: '待核实',
  NONE: '无号码',
}
const wecomStates: Record<string, string> = {
  SELF: '本人已加',
  COLLEAGUE: '同事已加',
  UNLINKED: '待关联',
  STALE: '待更新',
  ENDED: '已失效',
  NONE: '未添加',
  RESTRICTED: '不可查看',
}
const channelLabels: Record<string, string> = { PHONE: '电话', EMAIL: '邮箱', WECOM: '企微' }
const operations: Record<string, string> = {
  CREATE: '新建联系人',
  UPDATE: '更新联系人',
  LINK: '关联门店',
  ADD_METHOD: '补充联系方式',
  VERIFY_METHOD: '核实联系方式',
}
const dataNotices: Record<string, string> = {
  NOT_CONNECTED: '此处为门店联系人，尚未关联企微客户',
  RESTRICTED: '无企微状态查看权限',
  STALE: '企微授权待更新',
  READY: '',
}

const optionalColumns = [
  { key: 'city', label: '所在城市' },
  { key: 'cooperation', label: '合作与拜访' },
  { key: 'updatedAt', label: '最近维护' },
] as const
const defaultColumns = optionalColumns.map((item) => item.key)
const visibleColumns = ref<string[]>([...defaultColumns])
const showColumn = (key: string) => visibleColumns.value.includes(key)

const kpiCollapsed = ref(false)
const {
  data,
  detail,
  more,
  busy,
  error,
  drawer,
  top,
  page,
  closeDetail,
  load,
  openLinked,
  located,
  tableRows,
  rowClassName,
  clear,
  until,
  size,
  resize,
} = useDirectoryResults<Person, PeoplePage>({
  allowed: () => allowed.value,
  id: (row) => row.contactId,
  summary: row => ({ ...row, methods: [] }),
  search: (pageSize, pageNumber, signal) => directoryApi.search(applied, pageSize, pageNumber, signal),
  detail: (id, cursor, signal) => directoryApi.detail(id, applied.view, cursor, signal),
  append: (previous, row) => ({ ...row, stores: [...previous.stores, ...row.stores] }),
})

interface PersonUiMeta {
  initialized: boolean
  capabilities: { wecom: boolean; email: boolean }
  cities: { id: string; label: string }[]
  owners: { id: string; label: string }[]
  roles: string[]
}

const emptyPersonUiMeta = (): PersonUiMeta => ({
  initialized: false,
  capabilities: { wecom: false, email: false },
  cities: [],
  owners: [],
  roles: [],
})

const uiMeta = ref<PersonUiMeta>(emptyPersonUiMeta())

watch(
  data,
  (result) => {
    if (!result) return
    uiMeta.value = {
      initialized: true,
      capabilities: {
        wecom: Boolean(result.capabilities.wecom),
        email: Boolean(result.capabilities.email),
      },
      cities: result.cities ?? [],
      owners: result.owners ?? [],
      roles: result.roles ?? [],
    }
  },
  { flush: 'sync' },
)

watch(
  allowed,
  (ok) => {
    if (!ok) uiMeta.value = emptyPersonUiMeta()
  },
  { flush: 'sync' },
)

watch(
  error,
  (msg) => {
    if (msg) uiMeta.value = emptyPersonUiMeta()
  },
  { flush: 'sync' },
)

const canWecom = computed(() =>
  Boolean(data.value?.capabilities.wecom ?? uiMeta.value.capabilities.wecom),
)
const canEmail = computed(() =>
  Boolean(data.value?.capabilities.email ?? uiMeta.value.capabilities.email),
)

const stats = computed(() => {
  const s = data.value?.stats
  const total = s?.totalPeople ?? data.value?.total ?? null
  return {
    totalPeople: total,
    withPhone: s?.withPhone ?? null,
    wecomConnected: s?.wecomConnected ?? null,
    visibleStores: s?.visibleStores ?? null,
    cooperatedPeople: s?.cooperatedPeople ?? null,
    multiStorePeople: s?.multiStorePeople ?? null,
    primaryPeople: s?.primaryPeople ?? null,
  }
})

const activeFilterCount = computed(() => {
  const keys = [
    filter.value.keyword?.trim(),
    filter.value.cityCode,
    filter.value.ownerEmployeeId,
    filter.value.role?.trim(),
    filter.value.channel,
    filter.value.wecomStatus,
    filter.value.ownershipState,
    filter.value.cooperationStatus,
    primaryOption.value,
  ]
  return keys.filter(Boolean).length
})

function wecomTone(state?: string) {
  switch (state) {
    case 'SELF':
      return 'is-emerald'
    case 'COLLEAGUE':
      return 'is-blue'
    case 'UNLINKED':
    case 'STALE':
      return 'is-amber'
    default:
      return 'is-slate'
  }
}

function ownershipTone(state?: string) {
  if (state === 'PUBLIC') return 'is-amber'
  if (state === 'PRIVATE_EXPIRED') return 'is-slate'
  return 'is-blue'
}

function phoneTone(state?: string) {
  if (state === 'VERIFIED') return 'is-emerald'
  if (state === 'PENDING') return 'is-amber'
  return 'is-slate'
}

function uniqueCities(stores: StoreLink[]) {
  const set = new Set<string>()
  for (const s of stores) if (s.city) set.add(s.city)
  return Array.from(set)
}

function hasCooperation(stores: StoreLink[]) {
  return stores.some((s) => s.cooperationStatus === 'COOPERATED')
}

function latestVisit(stores: StoreLink[]) {
  let latest: string | undefined
  for (const s of stores) {
    if (s.lastVisitAt && (!latest || s.lastVisitAt > latest)) latest = s.lastVisitAt
  }
  return latest
}

function hasPrimary(stores: StoreLink[]) {
  return stores.some((s) => s.primary)
}

function canJump() {
  const path =
    filter.value.view === 'ALL'
      ? '/supply-chain/crm/stores/library'
      : '/supply-chain/crm/stores/mine'
  return (
    navigation.hasPath('SUPPLY_CHAIN', path) &&
    access.can(filter.value.view === 'ALL' ? 'crm:store:library-read' : 'crm:pool:private-read')
  )
}

function identityChanged() {
  primaryOption.value = ''
  filter.value = { view: defaultView() }
  applied = { ...filter.value }
  uiMeta.value = emptyPersonUiMeta()
  clear('登录身份或权限已变化，请重新查询')
}
watch(() => authorizationKey(auth.user, access.context), identityChanged, { flush: 'sync' })

function search() {
  applied = { ...filter.value }
  if (primaryOption.value === 'PRIMARY') applied.primaryOnly = true
  else delete applied.primaryOnly
  if (applied.view !== 'ALL') delete applied.ownershipState
  for (const field of [
    'ownerEmployeeId',
    'cityCode',
    'keyword',
    'role',
    'channel',
    'wecomStatus',
    'ownershipState',
    'cooperationStatus',
  ] as const) {
    const term = applied[field]?.trim()
    if (term) applied[field] = term
    else delete applied[field]
  }
  void load()
}

function reset(view: DirectoryView = filter.value.view) {
  primaryOption.value = ''
  filter.value = { view }
  search()
}

function switchView(view: DirectoryView) {
  if (view === filter.value.view) return
  uiMeta.value = emptyPersonUiMeta()
  reset(view)
}

function toggleKpiFilter(kind: 'ALL' | 'PHONE' | 'WECOM' | 'COOPERATED' | 'PRIMARY') {
  if (kind === 'ALL') {
    reset(filter.value.view)
    return
  }
  if (kind === 'PHONE') {
    filter.value.channel = filter.value.channel === 'PHONE' ? undefined : 'PHONE'
  } else if (kind === 'WECOM') {
    if (!canWecom.value) return
    filter.value.channel = filter.value.channel === 'WECOM' ? undefined : 'WECOM'
  } else if (kind === 'COOPERATED') {
    filter.value.cooperationStatus =
      filter.value.cooperationStatus === 'COOPERATED' ? undefined : 'COOPERATED'
  } else if (kind === 'PRIMARY') {
    primaryOption.value = primaryOption.value === 'PRIMARY' ? '' : 'PRIMARY'
  }
  search()
}

function jump(storeId: string) {
  if (
    !allowed.value ||
    !auth.user ||
    !access.context ||
    !canJump() ||
    Date.now() >= until() ||
    !/^[1-9]\d{0,18}$/.test(storeId)
  )
    return
  const actor = auth.user
  const saved = {
    filter: { ...applied },
    top: top.value,
    size: size.value,
    page: page.value,
    version: access.context.version,
    until: until(),
  }
  returns.set(actor, saved)
  setTimeout(
    () => {
      if (returns.get(actor) === saved) returns.delete(actor)
    },
    Math.max(0, saved.until - Date.now()),
  )
  void router.push({
    path:
      applied.view === 'ALL' ? '/supply-chain/crm/stores/library' : '/supply-chain/crm/stores/mine',
    query: applied.view === 'TEAM' ? { storeId, team: '1' } : { storeId },
  })
}

onMounted(() => {
  const target = auth.user && takeContactJump(auth.user, access.context?.version)
  if (target) {
    if (
      !allowedViews.value.some((v) => v.value === target.view) ||
      (target.view === 'TEAM' && !access.can('crm:pool:private-read')) ||
      !navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/directory')
    ) {
      clear('当前范围不可用')
      return
    }
    returns.delete(auth.user!)
    primaryOption.value = ''
    filter.value = { view: target.view }
    applied = { ...filter.value }
    void openLinked(target.id, target.until)
    return
  }
  const saved = auth.user && returns.get(auth.user)
  if (auth.user) returns.delete(auth.user)
  if (saved && saved.until > Date.now() && access.context?.version === saved.version) {
    filter.value = { ...saved.filter }
    primaryOption.value = saved.filter.primaryOnly ? 'PRIMARY' : ''
    applied = saved.filter
    size.value = saved.size
    void load(saved.page, undefined, false, saved.top)
  } else search()
})
</script>

<template>
  <section class="crm-ledger person-directory">
    <header class="crm-ledger__bar">
      <div class="crm-ledger__bar-left">
        <h2 class="crm-ledger__title">客户管理（联系人）</h2>
        <div
          v-if="allowed && allowedViews.length"
          class="crm-seg"
          role="tablist"
          aria-label="门店范围"
        >
          <button
            v-for="v in allowedViews"
            :key="v.value"
            type="button"
            role="tab"
            class="crm-seg__btn"
            :class="{ 'is-active': filter.view === v.value }"
            :aria-selected="filter.view === v.value"
            @click="switchView(v.value)"
          >
            {{ v.label }}
          </button>
        </div>
      </div>

      <div v-if="allowed" class="crm-ledger__bar-right">
        <span
          v-if="data && dataNotices[data.dataStatus]"
          class="crm-status-pill"
          :class="data.dataStatus === 'STALE' ? 'is-warn' : 'is-muted'"
        >
          <span class="crm-status-pill__dot" />
          {{ dataNotices[data.dataStatus] }}
        </span>
        <el-popover placement="bottom-end" trigger="click" :width="210">
          <template #reference>
            <el-button size="small" :icon="Setting" aria-label="列设置">列设置</el-button>
          </template>
          <div class="crm-col-popover">
            <div class="crm-col-popover__title">自定义展示维度</div>
            <el-checkbox-group v-model="visibleColumns" class="crm-col-popover__list">
              <el-checkbox v-for="col in optionalColumns" :key="col.key" :value="col.key">
                {{ col.label }}
              </el-checkbox>
            </el-checkbox-group>
            <div class="crm-col-popover__footer">
              <el-button link type="primary" size="small" @click="visibleColumns = [...defaultColumns]">
                恢复默认
              </el-button>
            </div>
          </div>
        </el-popover>
        <el-button size="small" :icon="Refresh" :loading="busy" @click="search">刷新</el-button>
      </div>
    </header>

    <div v-if="!allowed" class="crm-empty-card">
      <el-empty description="暂无可查看的客户范围" />
    </div>

    <template v-else>
      <section v-if="data || uiMeta.initialized" class="crm-kpi" aria-label="联系人经营概览">
        <div class="crm-kpi__head" :class="{ 'is-collapsed': kpiCollapsed }">
          <div class="crm-kpi__head-left">
            <span class="crm-kpi__heading">当前范围概览</span>
            <span v-if="kpiCollapsed" class="crm-kpi__brief">
              <span>联系人<strong>{{ stats.totalPeople ?? '—' }}</strong></span>
              <span v-if="stats.withPhone !== null">可电话<strong>{{ stats.withPhone }}</strong></span>
              <span v-if="stats.cooperatedPeople !== null">合作门店人<strong>{{ stats.cooperatedPeople }}</strong></span>
              <span v-if="stats.visibleStores !== null">覆盖门店<strong>{{ stats.visibleStores }}</strong></span>
            </span>
          </div>
          <button
            type="button"
            class="crm-kpi__toggle"
            :aria-expanded="!kpiCollapsed"
            @click="kpiCollapsed = !kpiCollapsed"
          >
            {{ kpiCollapsed ? '展开统计' : '收起统计' }}
            <el-icon><ArrowDown v-if="kpiCollapsed" /><ArrowUp v-else /></el-icon>
          </button>
        </div>

        <div v-show="!kpiCollapsed" class="crm-kpi__grid">
          <button
            type="button"
            class="crm-kpi__cell is-clickable"
            :class="{ 'is-active': activeFilterCount === 0 }"
            @click="toggleKpiFilter('ALL')"
          >
            <div class="crm-kpi__label-row">
              <span class="crm-kpi__label">联系人总数</span>
            </div>
            <div class="crm-kpi__value-row">
              <strong class="crm-kpi__value">{{ stats.totalPeople ?? '—' }}</strong>
            </div>
            <span class="crm-kpi__sub">当前范围按自然人去重</span>
          </button>

          <button
            type="button"
            class="crm-kpi__cell is-clickable"
            :class="{ 'is-active': filter.channel === 'PHONE' }"
            @click="toggleKpiFilter('PHONE')"
          >
            <div class="crm-kpi__label-row">
              <span class="crm-kpi__label">可电话联系</span>
            </div>
            <div class="crm-kpi__value-row">
              <strong class="crm-kpi__value">{{ stats.withPhone ?? '—' }}</strong>
              <span
                v-if="stats.withPhone !== null && (stats.totalPeople ?? 0) > 0"
                class="crm-kpi__ratio"
              >
                {{ percentText(stats.withPhone, stats.totalPeople!) }}
              </span>
            </div>
            <span class="crm-kpi__sub">点击快速筛选有电话联系人</span>
          </button>

          <button
            v-if="canWecom"
            type="button"
            class="crm-kpi__cell is-clickable"
            :class="{ 'is-active': filter.channel === 'WECOM' }"
            @click="toggleKpiFilter('WECOM')"
          >
            <div class="crm-kpi__label-row">
              <span class="crm-kpi__label">企微已建联</span>
            </div>
            <div class="crm-kpi__value-row">
              <strong class="crm-kpi__value">{{ stats.wecomConnected ?? '—' }}</strong>
              <span
                v-if="stats.wecomConnected !== null && (stats.totalPeople ?? 0) > 0"
                class="crm-kpi__ratio"
              >
                {{ percentText(stats.wecomConnected, stats.totalPeople!) }}
              </span>
            </div>
            <span class="crm-kpi__sub">
              {{ stats.wecomConnected !== null ? '本人或同事已添加企微' : '按权限实时核验 · 点击筛选' }}
            </span>
          </button>

          <button
            type="button"
            class="crm-kpi__cell is-clickable"
            :class="{ 'is-active': filter.cooperationStatus === 'COOPERATED' }"
            @click="toggleKpiFilter('COOPERATED')"
          >
            <div class="crm-kpi__label-row">
              <span class="crm-kpi__label">合作门店联系人</span>
            </div>
            <div class="crm-kpi__value-row">
              <strong class="crm-kpi__value">{{ stats.cooperatedPeople ?? '—' }}</strong>
              <span
                v-if="stats.cooperatedPeople !== null && (stats.totalPeople ?? 0) > 0"
                class="crm-kpi__ratio"
              >
                {{ percentText(stats.cooperatedPeople, stats.totalPeople!) }}
              </span>
            </div>
            <span class="crm-kpi__sub">关联至少一家历史合作门店</span>
          </button>

          <button
            type="button"
            class="crm-kpi__cell is-clickable"
            :class="{ 'is-active': primaryOption === 'PRIMARY' }"
            @click="toggleKpiFilter('PRIMARY')"
          >
            <div class="crm-kpi__label-row">
              <span class="crm-kpi__label">覆盖可见门店</span>
            </div>
            <div class="crm-kpi__value-row">
              <strong class="crm-kpi__value">{{ stats.visibleStores ?? '—' }}</strong>
            </div>
            <span class="crm-kpi__sub">
              主联系人 {{ stats.primaryPeople ?? '—' }} · 多店 {{ stats.multiStorePeople ?? '—' }}
            </span>
          </button>
        </div>
      </section>

      <OrderRegisterFilterCard
        class="order-register-filter--compact crm-ledger__filter"
        :loading="busy"
        @search="search"
        @reset="reset()"
      >
        <template #primary>
          <div class="list-filter-field">
            <el-input
              v-model="filter.keyword"
              :prefix-icon="Search"
              aria-label="称呼或门店名"
              placeholder="称呼或门店名"
              maxlength="64"
              autocomplete="off"
              clearable
              @keyup.enter="search"
            />
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.cityCode"
              placeholder="全部城市"
              aria-label="城市"
              filterable
              clearable
            >
              <el-option v-for="c in uiMeta.cities" :key="c.id" :value="c.id" :label="c.label" />
            </el-select>
          </div>
          <div class="list-filter-field list-filter-field--person">
            <el-select
              v-model="filter.ownerEmployeeId"
              placeholder="业务员"
              aria-label="业务员"
              filterable
              clearable
            >
              <el-option v-for="o in uiMeta.owners" :key="o.id" :value="o.id" :label="o.label" />
            </el-select>
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.role"
              placeholder="店内角色"
              aria-label="店内角色"
              filterable
              allow-create
              default-first-option
              clearable
            >
              <el-option v-for="r in uiMeta.roles" :key="r" :value="r" :label="r" />
            </el-select>
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.channel"
              placeholder="联系方式"
              aria-label="联系方式"
              clearable
            >
              <el-option label="有电话" value="PHONE" />
              <el-option label="无号码" value="NO_PHONE" />
              <el-option v-if="canEmail" label="有邮箱" value="EMAIL" />
              <el-option v-if="canWecom" label="已加企微" value="WECOM" />
            </el-select>
          </div>
          <div v-if="canWecom" class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.wecomStatus"
              placeholder="企微状态"
              aria-label="企微状态"
              clearable
            >
              <el-option
                v-for="key in Object.keys(wecomStates).filter((k) => k !== 'RESTRICTED')"
                :key="key"
                :value="key"
                :label="wecomStates[key]"
              />
            </el-select>
          </div>
          <div v-if="filter.view === 'ALL'" class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.ownershipState"
              placeholder="门店归属"
              aria-label="门店归属"
              clearable
            >
              <el-option label="私海跟进中" value="PRIVATE_ACTIVE" />
              <el-option label="公海门店" value="PUBLIC" />
              <el-option label="私海已到期" value="PRIVATE_EXPIRED" />
            </el-select>
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.cooperationStatus"
              placeholder="合作状态"
              aria-label="合作状态"
              clearable
            >
              <el-option label="已合作门店" value="COOPERATED" />
              <el-option label="暂无合作" value="NEVER" />
            </el-select>
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="primaryOption"
              placeholder="主联系人"
              aria-label="主联系人"
              clearable
            >
              <el-option label="仅看主联系人" value="PRIMARY" />
            </el-select>
          </div>
        </template>
      </OrderRegisterFilterCard>

      <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon>
        <el-button link type="primary" @click="search">重新查询</el-button>
      </el-alert>

      <div v-else class="crm-ledger__sheet" v-loading="busy">
        <div class="crm-sheet__toolbar">
          <div class="crm-sheet__toolbar-left">
            <LocatedRecordFilter v-if="located" label="联系人" :name="located.name" @clear="reset()" />
            <span v-else class="person-sheet-count">
              共 <strong>{{ data?.total ?? 0 }}</strong> 位联系人
            </span>
            <span v-if="activeFilterCount > 0" class="crm-filter-active-badge">
              已启用 {{ activeFilterCount }} 项筛选
            </span>
            <el-button v-if="activeFilterCount > 0" link type="primary" size="small" @click="reset()">
              清空筛选
            </el-button>
          </div>
          <div class="crm-sheet__toolbar-right">
            <span>人店关系按可见范围去重展示</span>
          </div>
        </div>

        <div class="crm-sheet__table-wrap">
          <el-table
            ref="table"
            class="crm-ledger-table"
            :data="tableRows"
            :row-class-name="rowClassName"
            row-key="contactId"
            height="100%"
            @scroll="top = $event.scrollTop"
            :empty-text="busy ? '正在查询…' : '当前范围内暂无符合条件的联系人'"
          >
            <el-table-column label="联系人" min-width="180" fixed>
              <template #default="{ row }">
                <div class="person-cell">
                  <span class="crm-avatar" :class="`crm-avatar--${avatarTone(row.contactId)}`">
                    {{ initialChar(row.name, '人') }}
                  </span>
                  <div class="person-cell__body">
                    <div class="person-cell__top">
                      <button
                        type="button"
                        class="person-cell__name"
                        @click="load(1, row as Person)"
                      >
                        {{ row.name }}
                      </button>
                      <span v-if="hasPrimary(row.stores)" class="crm-chip is-blue">主</span>
                    </div>
                    <span class="person-cell__sub">{{ row.visibleStoreCount }} 家可见门店</span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column label="联系方式" min-width="166">
              <template #default="{ row }">
                <div class="contact-cell">
                  <div class="contact-cell__phone">
                    <span v-if="row.maskedPhone" class="crm-mono contact-cell__num">
                      {{ row.maskedPhone }}
                    </span>
                    <span class="crm-badge" :class="phoneTone(row.phoneState)">
                      <span class="crm-badge__dot" />
                      {{ phoneLabels[row.phoneState] ?? row.phoneState }}
                    </span>
                  </div>
                  <div v-if="row.channels.length" class="contact-cell__channels">
                    <span
                      v-for="c in row.channels"
                      :key="c"
                      class="crm-chip"
                      :class="c === 'WECOM' ? 'is-emerald' : 'is-outline'"
                    >
                      {{ channelLabels[c] ?? c }}
                    </span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column label="关联门店 · 角色与业务员" min-width="360">
              <template #default="{ row }">
                <div class="store-stack">
                  <div v-for="s in row.stores" :key="s.storeId" class="store-row">
                    <div class="store-row__main">
                      <div class="store-row__title">
                        <el-button
                          v-if="canJump()"
                          link
                          type="primary"
                          class="store-row__link"
                          @click.stop="jump(s.storeId)"
                        >
                          {{ s.storeName }}
                        </el-button>
                        <span v-else class="store-row__name">{{ s.storeName }}</span>
                        <span
                          v-if="ownershipLabel(s.ownershipState)"
                          class="crm-chip"
                          :class="ownershipTone(s.ownershipState)"
                        >
                          {{ ownershipLabel(s.ownershipState) }}
                        </span>
                      </div>
                      <div class="store-row__roles">
                        <span>{{ s.roles.join('、') || '未标角色' }}</span>
                        <span v-if="s.primary" class="store-row__primary">· 主联系人</span>
                      </div>
                    </div>
                    <div class="store-row__owner">
                      {{
                        s.ownershipState === 'PUBLIC'
                          ? '暂无归属'
                          : s.ownerDisplayName || '待核对'
                      }}
                    </div>
                  </div>
                  <button
                    v-if="row.visibleStoreCount > row.stores.length"
                    type="button"
                    class="store-stack__more"
                    @click="load(1, row as Person)"
                  >
                    查看全部 {{ row.visibleStoreCount }} 家关联门店
                  </button>
                </div>
              </template>
            </el-table-column>

            <el-table-column v-if="showColumn('city')" label="所在城市" min-width="116">
              <template #default="{ row }">
                <div v-if="uniqueCities(row.stores).length" class="city-list">
                  <span
                    v-for="city in uniqueCities(row.stores).slice(0, 2)"
                    :key="city"
                    class="crm-chip is-outline"
                  >
                    {{ city }}
                  </span>
                  <span v-if="uniqueCities(row.stores).length > 2" class="city-list__more">
                    +{{ uniqueCities(row.stores).length - 2 }}
                  </span>
                </div>
                <span v-else class="crm-time">—</span>
              </template>
            </el-table-column>

            <el-table-column v-if="showColumn('cooperation')" label="合作与拜访" min-width="150">
              <template #default="{ row }">
                <div class="activity-cell">
                  <span
                    class="crm-badge"
                    :class="hasCooperation(row.stores) ? 'is-emerald' : 'is-slate'"
                  >
                    <span class="crm-badge__dot" />
                    {{ hasCooperation(row.stores) ? '已合作' : '暂无合作' }}
                  </span>
                  <span class="crm-time">
                    {{
                      latestVisit(row.stores)
                        ? '拜访 ' + formatShortDate(latestVisit(row.stores))
                        : '暂无拜访'
                    }}
                  </span>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              v-if="canWecom"
              label="企微状态"
              min-width="108"
            >
              <template #default="{ row }">
                <span class="crm-badge" :class="wecomTone(row.wecomState)">
                  <span class="crm-badge__dot" />
                  {{ wecomStates[row.wecomState] ?? row.wecomState }}
                </span>
              </template>
            </el-table-column>

            <el-table-column v-if="showColumn('updatedAt')" label="最近维护" min-width="142">
              <template #default="{ row }">
                <span class="crm-time">{{ formatDateTime(row.contactUpdatedAt) }}</span>
              </template>
            </el-table-column>

            <el-table-column label="操作" width="72" fixed="right" align="center">
              <template #default="{ row }">
                <el-button link type="primary" @click="load(1, row as Person)">详情</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <ListTableFooter v-if="data" class="crm-sheet__footer">
          <template #actions>
            <span class="crm-footer-hint">按联系人去重，同一人在多家店只计一次</span>
          </template>
          <CompactPagination
            :current-page="page"
            :total="data.total"
            :page-size="size"
            @current-change="load($event)"
            @size-change="resize"
          />
        </ListTableFooter>
      </div>

      <el-drawer
        :model-value="drawer"
        title="联系人详情"
        size="min(580px, 96vw)"
        class="crm-directory-drawer"
        destroy-on-close
        @close="closeDetail"
      >
        <div v-if="detail" class="crm-drawer__shell">
          <div class="crm-drawer__hero">
            <span
              class="crm-avatar crm-avatar--lg"
              :class="`crm-avatar--${avatarTone(detail.contactId)}`"
            >
              {{ initialChar(detail.name, '人') }}
            </span>
            <div class="crm-drawer__hero-main">
              <div class="crm-drawer__hero-top">
                <h3>{{ detail.name }}</h3>
                <span
                  v-if="data?.capabilities.wecom"
                  class="crm-badge"
                  :class="wecomTone(detail.wecomState)"
                >
                  <span class="crm-badge__dot" />
                  {{ wecomStates[detail.wecomState] ?? detail.wecomState }}
                </span>
              </div>
              <div class="crm-drawer__hero-meta">
                <span>{{ detail.visibleStoreCount }} 家可见门店</span>
                <span>最近维护 {{ formatDateTime(detail.contactUpdatedAt) }}</span>
              </div>
            </div>
          </div>

          <div class="crm-drawer__body">
            <section class="crm-section">
              <div class="crm-section__head">
                <h4>联系方式</h4>
                <span>{{ detail.methods.length }} 项</span>
              </div>
              <div class="crm-section__content">
                <p v-if="!detail.methods.length" class="drawer-empty-tip">暂无可查看的联系方式</p>
                <div v-else class="method-list">
                  <div v-for="(m, i) in detail.methods" :key="i" class="method-item">
                    <span class="crm-chip is-outline">{{ channelLabels[m.type] ?? m.type }}</span>
                    <span class="crm-mono method-item__val">{{ m.masked }}</span>
                    <span class="crm-badge" :class="phoneTone(m.status)">
                      <span class="crm-badge__dot" />
                      {{ phoneLabels[m.status] ?? m.status }}
                    </span>
                  </div>
                </div>
              </div>
            </section>

            <section class="crm-section">
              <div class="crm-section__head">
                <h4>关联门店与店内身份</h4>
                <span>已展示 {{ detail.stores.length }} / {{ detail.visibleStoreCount }} 家</span>
              </div>
              <div class="crm-section__content store-card-list">
                <article v-for="s in detail.stores" :key="s.storeId" class="store-detail-card">
                  <div class="store-detail-card__head">
                    <div class="store-detail-card__title">
                      <el-button
                        v-if="canJump()"
                        type="primary"
                        link
                        class="store-detail-card__link"
                        @click="jump(s.storeId)"
                      >
                        {{ s.storeName }}
                      </el-button>
                      <strong v-else>{{ s.storeName }}</strong>
                    </div>
                    <div class="store-detail-card__badges">
                      <span v-if="s.city" class="crm-chip is-outline">{{ s.city }}</span>
                      <span
                        v-if="ownershipLabel(s.ownershipState)"
                        class="crm-chip"
                        :class="ownershipTone(s.ownershipState)"
                      >
                        {{ ownershipLabel(s.ownershipState) }}
                      </span>
                      <span
                        v-if="s.cooperationStatus === 'COOPERATED'"
                        class="crm-chip is-emerald"
                      >
                        已合作
                      </span>
                    </div>
                  </div>

                  <div class="crm-kv-grid store-detail-card__grid">
                    <div class="crm-kv">
                      <span class="crm-kv__label">店内角色</span>
                      <span class="crm-kv__value">
                        {{ s.roles.join('、') || '未标角色' }}{{ s.primary ? ' · 主联系人' : '' }}
                      </span>
                    </div>
                    <div class="crm-kv">
                      <span class="crm-kv__label">负责业务员</span>
                      <span class="crm-kv__value">
                        {{
                          s.ownershipState === 'PUBLIC'
                            ? '暂无归属'
                            : s.ownerDisplayName || '待核对'
                        }}
                      </span>
                    </div>
                    <div v-if="data?.capabilities.wecom" class="crm-kv">
                      <span class="crm-kv__label">企微状态</span>
                      <span class="crm-kv__value">
                        {{ wecomStates[s.wecomState] ?? s.wecomState }}
                      </span>
                    </div>
                    <div class="crm-kv">
                      <span class="crm-kv__label">最近有效拜访</span>
                      <span class="crm-kv__value">
                        {{ s.lastVisitAt ? formatDateTime(s.lastVisitAt) : '暂无记录' }}
                      </span>
                    </div>
                  </div>

                  <div v-if="s.changes.length" class="store-detail-card__changes">
                    <div class="store-detail-card__changes-title">维护记录</div>
                    <div class="crm-timeline">
                      <div v-for="(change, i) in s.changes" :key="i" class="crm-timeline__item">
                        <span class="crm-timeline__dot" />
                        <div class="change-row">
                          <span class="change-row__op">{{
                            operations[change.operation] ?? change.operation
                          }}</span>
                          <span class="crm-time">{{ formatDateTime(change.occurredAt) }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>

                <el-button
                  v-if="more"
                  class="load-more-btn"
                  :loading="busy"
                  @click="load(1, detail, true)"
                >
                  查看更多门店
                </el-button>
              </div>
            </section>
          </div>
        </div>
      </el-drawer>
    </template>
  </section>
</template>

<style scoped lang="scss">
@use './crm-directory.scss';

.person-sheet-count {
  font-size: 13px;
  color: var(--crm-ink-muted);

  strong {
    color: var(--crm-ink);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
}

.person-cell {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;

  &__body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  &__top {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  &__name {
    border: 0;
    background: none;
    padding: 0;
    color: var(--crm-ink);
    font-size: 13.5px;
    font-weight: 600;
    cursor: pointer;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 0.15s ease;

    &:hover {
      color: var(--crm-accent);
    }
  }

  &__sub {
    font-size: 12px;
    color: var(--crm-ink-muted);
    font-variant-numeric: tabular-nums;
  }
}

.contact-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;

  &__phone {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__num {
    font-size: 13px;
    font-weight: 600;
    color: var(--crm-ink);
  }

  &__channels {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
}

.store-stack {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.store-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 8px;
  border-radius: 7px;
  background: #f8fafc;
  border: 1px solid #eef2f6;

  &__main {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  &__title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  &__link {
    padding: 0;
    height: auto;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.35;
    justify-content: flex-start;
  }

  &__name {
    font-size: 13px;
    font-weight: 600;
    color: var(--crm-ink);
    line-height: 1.35;
  }

  &__roles {
    font-size: 12px;
    color: var(--crm-ink-muted);
    line-height: 1.4;
  }

  &__primary {
    color: var(--crm-accent);
    font-weight: 500;
  }

  &__owner {
    flex: 0 0 auto;
    font-size: 12px;
    color: var(--crm-ink-body);
    padding: 2px 7px;
    border-radius: 5px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    white-space: nowrap;
  }
}

.store-stack__more {
  align-self: flex-start;
  border: 0;
  background: none;
  padding: 2px 4px;
  color: var(--crm-accent);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.city-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;

  &__more {
    font-size: 11.5px;
    color: var(--crm-ink-muted);
    font-variant-numeric: tabular-nums;
  }
}

.activity-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
}

.drawer-empty-tip {
  margin: 0;
  font-size: 13px;
  color: var(--crm-ink-muted);
}

.method-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.method-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--crm-surface-subtle);
  border: 1px solid var(--crm-border-soft);

  &__val {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--crm-ink);
    margin-right: auto;
  }
}

.store-card-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.store-detail-card {
  padding: 12px 14px;
  border-radius: 9px;
  border: 1px solid var(--crm-border);
  background: var(--crm-surface);

  &__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--crm-border-soft);
  }

  &__link {
    padding: 0;
    height: auto;
    font-size: 14px;
    font-weight: 600;
  }

  &__badges {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  &__grid {
    margin-top: 10px;
  }

  &__changes {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px dashed var(--crm-border);
  }

  &__changes-title {
    margin-bottom: 8px;
    font-size: 12px;
    font-weight: 600;
    color: var(--crm-ink-muted);
  }
}

.change-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;

  &__op {
    color: var(--crm-ink-body);
    font-weight: 500;
  }
}

.load-more-btn {
  width: 100%;
}
</style>

<style lang="scss">
.el-drawer.crm-directory-drawer {
  .el-drawer__header {
    margin-bottom: 0;
    padding: 14px 20px;
    border-bottom: 1px solid #eef2f6;
    color: #0f172a;
    font-weight: 600;
  }

  .el-drawer__body {
    padding: 0;
    background: #f8fafc;
  }
}
</style>
