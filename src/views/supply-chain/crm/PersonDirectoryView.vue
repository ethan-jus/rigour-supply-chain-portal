<script lang="ts">
import type { DirectoryFilter } from '@/api/core/person-directory'
// A return from the store is one-shot, scoped to the live login object. Never persist a result.
type ReturnState = {
  filter: DirectoryFilter
  version: number
  top: number
  size: number
  cursors: (string | undefined)[]
  page: number
  until: number
}
const returns = new WeakMap<object, ReturnState>()
</script>

<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount, onMounted, onDeactivated, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { ownershipLabel } from './store-detail'
import { takeContactJump } from './contact-jump'
import { Search } from '@element-plus/icons-vue'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { useNavigationStore } from '@/stores/navigation'
import {
  directoryApi,
  type PeoplePage,
  type Person,
  type DirectoryView,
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
const defaultView = () => auth.user?.roles?.includes('SUPPLY_BOOTSTRAP_ADMIN') &&
  allowedViews.value.some(item => item.value === 'ALL') ? 'ALL' : allowedViews.value[0]?.value ?? 'MINE'
const filter = ref<DirectoryFilter>({ view: defaultView() })
let applied: DirectoryFilter = { ...filter.value }
const allowed = computed(
  () =>
    !!auth.user &&
    access.context?.mode === 'ACTIVE' &&
    access.can('crm:person:read') &&
    allowedViews.value.some((item) => item.value === filter.value.view),
)
const phone: Record<string, string> = { VERIFIED: '已核实', PENDING: '待核实', NONE: '无号码' }
const states: Record<string, string> = {
  SELF: '本人已加',
  COLLEAGUE: '同事已加',
  UNLINKED: '待关联',
  STALE: '待更新',
  ENDED: '已失效',
  NONE: '未添加',
  RESTRICTED: '不可查看',
}
const channel: Record<string, string> = { PHONE: '电话', EMAIL: '邮箱', WECOM: '企微' }
const operations: Record<string, string> = {
  CREATE: '新建联系人',
  UPDATE: '更新联系人',
  LINK: '关联门店',
  ADD_METHOD: '补充联系方式',
  VERIFY_METHOD: '核实联系方式',
}
const messages = {
  NOT_CONNECTED: '企微尚未接入',
  RESTRICTED: '无企微状态查看权限',
  STALE: '企微授权待更新',
  READY: '',
}
const page = ref(1),
  size = ref(20)
let cursors: (string | undefined)[] = [undefined]
const data = ref<PeoplePage>(),
  detail = ref<Person>(),
  more = ref<string>()
const busy = ref(false),
  error = ref(''),
  drawer = ref(false)
const table = ref<{ setScrollTop: (n: number) => void }>()
let top = 0,
  epoch = 0,
  deadline = 0,
  controller: AbortController | undefined,
  timer: ReturnType<typeof setTimeout> | undefined
const formatTime = (s: string) =>
  new Date(s).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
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
function stop() {
  epoch++
  controller?.abort()
  busy.value = false
}
function clear(reason = '') {
  stop()
  clearTimeout(timer)
  data.value = detail.value = more.value = undefined
  drawer.value = false
  error.value = reason
  cursors = [undefined]
  page.value = 1
}
function expire() {
  clear('为保护客户资料，当前结果已清空。请重新查询。')
}
function identityChanged() {
  filter.value = { view: defaultView() }
  applied = { ...filter.value }
  clear('登录身份或权限已变化，请重新查询')
}
watch(
  () => authorizationKey(auth.user, access.context),
  identityChanged,
  { flush: 'sync' },
)
function onVisibility() {
  if (document.hidden || (data.value && Date.now() >= deadline)) expire()
}
function closeDetail() {
  stop()
  drawer.value = false
  detail.value = more.value = undefined
}
async function load(number = 1, person?: Person, append = false, restoreTop = 0) {
  if (!allowed.value || document.hidden) {
    clear()
    return
  }
  if (!person && number > 1 && !cursors[number - 1]) return
  stop()
  const current = epoch,
    started = Date.now()
  const cursor = person ? (append ? more.value : undefined) : cursors[number - 1]
  controller = new AbortController()
  if (!person) {
    clearTimeout(timer)
    data.value = detail.value = more.value = undefined
    drawer.value = false
  }
  busy.value = true
  error.value = ''
  try {
    const result = person
      ? await directoryApi.detail(person.contactId, applied.view, cursor, controller.signal)
      : await directoryApi.search(applied, size.value, cursor, controller.signal)
    if (epoch !== current || !allowed.value || document.hidden) return
    const limit = started + Math.min(60000, result.expiresAt - result.asOf)
    deadline = person ? Math.min(deadline, limit) : limit
    if (!Number.isFinite(deadline) || Date.now() >= deadline) {
      expire()
      return
    }
    clearTimeout(timer)
    timer = setTimeout(expire, deadline - Date.now())
    if (person) {
      const row = result.items[0]
      if (!row || row.contactId !== person.contactId) throw new Error()
      detail.value = append ? { ...row, stores: [...person.stores, ...row.stores] } : row
      more.value = result.nextCursor
      drawer.value = true
    } else {
      data.value = result
      page.value = number
      cursors = cursors.slice(0, number)
      if (result.nextCursor) cursors.push(result.nextCursor)
      await nextTick()
      if (current === epoch) table.value?.setScrollTop(restoreTop)
    }
  } catch (e) {
    if (epoch !== current) return
    const status = (e as { response?: { status: number } })?.response?.status
    clear(
      status === 403
        ? '当前客户范围不可用，请核对授权与试点开关'
        : status === 409
          ? '结果已变化，请重置筛选后重查'
          : '未能读取客户资料，请重试',
    )
  } finally {
    if (epoch === current) busy.value = false
  }
}
function resize(value: number) {
  size.value = value
  search()
}
function search() {
  applied = { ...filter.value }
  for (const field of [
    'ownerEmployeeId',
    'cityCode',
    'keyword',
    'role',
    'channel',
    'wecomStatus',
  ] as const) {
    const term = applied[field]?.trim()
    if (term) applied[field] = term
    else delete applied[field]
  }
  cursors = [undefined]
  void load()
}
function reset(view: DirectoryView = filter.value.view) {
  filter.value = { view }
  search()
}
function jump(storeId: string) {
  if (
    !allowed.value ||
    !auth.user ||
    !access.context ||
    !canJump() ||
    Date.now() >= deadline ||
    !/^[1-9]\d{0,18}$/.test(storeId)
  )
    return
  const actor = auth.user
  const saved = {
    filter: { ...applied },
    top,
    size: size.value,
    page: page.value,
    cursors: [...cursors],
    version: access.context.version,
    until: deadline,
  }
  returns.set(actor, saved)
  setTimeout(
    () => {
      if (returns.get(actor) === saved) returns.delete(actor)
    },
    Math.max(0, deadline - Date.now()),
  )
  void router.push({
    path:
      applied.view === 'ALL' ? '/supply-chain/crm/stores/library' : '/supply-chain/crm/stores/mine',
    query: applied.view === 'TEAM' ? { storeId, team: '1' } : { storeId },
  })
}
onMounted(() => {
  window.addEventListener('blur', expire)
  window.addEventListener('pagehide', expire)
  document.addEventListener('visibilitychange', onVisibility)
  const target = auth.user && takeContactJump(auth.user,access.context?.version)
  if (target) {
    if (!allowedViews.value.some(v => v.value === target.view) ||
        (target.view === 'TEAM' && !access.can('crm:pool:private-read')) ||
        !navigation.hasPath('SUPPLY_CHAIN','/supply-chain/crm/people/directory')) {
      clear('当前范围不可用')
      return
    }
    returns.delete(auth.user!)
    filter.value={view:target.view}
    applied={...filter.value}
    deadline=target.until
    timer=setTimeout(expire, deadline-Date.now())
    void load(1,{ contactId:target.id } as Person)
    return
  }
  const saved = auth.user && returns.get(auth.user)
  if (auth.user) returns.delete(auth.user)
  if (saved && saved.until > Date.now() && access.context?.version === saved.version) {
    filter.value = { ...saved.filter }
    applied = saved.filter
    size.value = saved.size
    cursors = saved.cursors
    void load(saved.page, undefined, false, saved.top)
  } else search()
})
onDeactivated(() => clear())
onBeforeUnmount(() => {
  window.removeEventListener('blur', expire)
  window.removeEventListener('pagehide', expire)
  document.removeEventListener('visibilitychange', onVisibility)
  clear()
})
</script>

<template>
  <section class="person-directory">
    <header>
      <h2>客户管理（联系人）</h2>
      <span v-if="data"
        >共 <strong>{{ data.total }}</strong> 人</span
      >
      <span v-if="data && messages[data.dataStatus]" class="notice">{{
        messages[data.dataStatus]
      }}</span>
    </header>
    <el-empty v-if="!allowed" description="暂无可查看的客户范围" />
    <template v-else>
      <OrderRegisterFilterCard
        class="order-register-filter--compact"
        :loading="busy"
        @search="search"
        @reset="reset()"
      >
        <template #primary>
          <div class="list-filter-field list-filter-field--select">
            <el-select :model-value="filter.view" aria-label="门店范围" @change="reset">
              <el-option
                v-for="v in allowedViews"
                :key="v.value"
                :label="v.label"
                :value="v.value"
              />
            </el-select>
          </div>
          <div class="list-filter-field">
            <el-input
              v-model="filter.keyword"
              :prefix-icon="Search"
              aria-label="称呼或门店名"
              placeholder="称呼或门店名"
              maxlength="64"
              autocomplete="off"
              clearable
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
              <el-option v-for="c in data?.cities" :key="c.id" :value="c.id" :label="c.label" />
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
              <el-option v-for="o in data?.owners" :key="o.id" :value="o.id" :label="o.label" />
            </el-select>
          </div>
          <div class="list-filter-field list-filter-field--person">
            <el-input
              v-model="filter.role"
              placeholder="店内角色"
              aria-label="店内角色"
              clearable
              maxlength="50"
              autocomplete="off"
            />
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.channel"
              placeholder="联系方式"
              aria-label="联系方式"
              clearable
            >
              <el-option label="有电话" value="PHONE" /><el-option
                label="无号码"
                value="NO_PHONE"
              />
              <el-option v-if="data?.capabilities.email" label="有邮箱" value="EMAIL" />
              <el-option v-if="data?.capabilities.wecom" label="已加企微" value="WECOM" />
            </el-select>
          </div>
          <div v-if="data?.capabilities.wecom" class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.wecomStatus"
              placeholder="企微状态"
              aria-label="企微状态"
              clearable
            >
              <el-option
                v-for="key in Object.keys(states).filter((k) => k !== 'RESTRICTED')"
                :key="key"
                :value="key"
                :label="states[key]"
              />
            </el-select>
          </div>
        </template>
      </OrderRegisterFilterCard>
      <el-alert v-if="error" :title="error" type="warning" :closable="false" show-icon />
      <el-card v-else shadow="never" v-loading="busy">
        <el-table
          ref="table"
          :data="data?.items ?? []"
          row-key="contactId"
          max-height="calc(100vh - 310px)"
          @scroll="top = $event.scrollTop"
          :empty-text="busy ? '正在查询…' : '当前范围内暂无符合条件的联系人'"
        >
          <el-table-column label="姓名或称呼" min-width="130" fixed>
            <template #default="{ row }"
              ><el-button link type="primary" @click="load(1, row as Person)">{{
                row.name
              }}</el-button></template
            >
          </el-table-column>
          <el-table-column label="联系方式" min-width="146">
            <template #default="{ row }">
              <div>{{ row.maskedPhone }} {{ phone[row.phoneState] }}</div>
              <span v-for="c in row.channels" :key="c" class="channel">{{ channel[c] }}</span>
            </template>
          </el-table-column>
          <el-table-column label="可见门店" width="92" align="center" prop="visibleStoreCount" />
          <el-table-column label="关联门店 · 店内角色" min-width="265">
            <template #default="{ row }">
              <div v-for="s in row.stores" :key="s.storeId" class="store-line">
                <el-button v-if="canJump()" link type="primary" @click.stop="jump(s.storeId)">{{ s.storeName }}</el-button>
                <template v-else>{{ s.storeName }}</template>
                <el-tag v-if="ownershipLabel(s.ownershipState)" type="info" size="small">{{ ownershipLabel(s.ownershipState) }}</el-tag>
                <span>{{ s.roles.join('、') }}{{ s.primary ? ' · 主联系人' : '' }}</span>
              </div>
              <el-button
                v-if="row.visibleStoreCount > row.stores.length"
                link
                type="primary"
                @click="load(1, row as Person)"
                >查看全部关联</el-button
              >
            </template>
          </el-table-column>
          <el-table-column label="业务员" min-width="106">
            <template #default="{ row }"
              ><div v-for="s in row.stores" :key="s.storeId" class="store-line">
                {{ s.ownershipState === 'PUBLIC' ? '暂无归属' : s.ownerDisplayName || '待核对' }}
              </div></template
            >
          </el-table-column>
          <el-table-column label="企微状态" min-width="102">
            <template #default="{ row }">{{ states[row.wecomState] }}</template>
          </el-table-column>
          <el-table-column label="最近维护" min-width="156">
            <template #default="{ row }">{{ formatTime(row.contactUpdatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="74" fixed="right">
            <template #default="{ row }"
              ><el-button link type="primary" @click="load(1, row as Person)">详情</el-button></template
            >
          </el-table-column>
        </el-table>
        <ListTableFooter v-if="data">
          <template #actions>按联系人去重，同一人在多家店只计一次</template>
          <CompactPagination
            :current-page="page"
            :total="data.total"
            :page-size="size"
            :page-sizes="[10, 20, 50]"
            :reachable-page="cursors.length"
            @current-change="load($event)"
            @size-change="resize"
          />
        </ListTableFooter>
      </el-card>
      <el-drawer
        :model-value="drawer"
        title="联系人详情"
        size="min(560px, 95vw)"
        destroy-on-close
        @close="closeDetail"
      >
        <template v-if="detail">
          <h3>{{ detail.name }}</h3>
          <p>{{ states[detail.wecomState] }} · {{ detail.visibleStoreCount }} 家可见门店</p>
          <p v-if="!detail.methods.length">暂无可查看的联系方式</p>
          <p v-for="(m, i) in detail.methods" :key="i">
            {{ channel[m.type] }}　{{ m.masked }}　{{ phone[m.status] }}
          </p>
          <article v-for="s in detail.stores" :key="s.storeId">
            <el-button v-if="canJump()" type="primary" link @click="jump(s.storeId)">{{
              s.storeName
            }}</el-button>
            <strong v-else>{{ s.storeName }}</strong>
            <el-tag v-if="ownershipLabel(s.ownershipState)" type="info" size="small">{{ ownershipLabel(s.ownershipState) }}</el-tag>
            <p>{{ s.city }} · {{ s.roles.join('、') }}{{ s.primary ? ' · 主联系人' : '' }}</p>
            <p>业务员 {{ s.ownershipState === 'PUBLIC' ? '暂无归属' : s.ownerDisplayName || '待核对' }}　{{ states[s.wecomState] }}</p>
            <small v-for="(change, i) in s.changes" :key="i"
              >{{ formatTime(change.occurredAt) }}　{{ operations[change.operation] }}</small
            >
          </article>
          <el-button v-if="more" :loading="busy" @click="load(1, detail, true)"
            >查看更多门店</el-button
          >
        </template>
      </el-drawer>
    </template>
  </section>
</template>

<style scoped lang="scss">
.person-directory {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 14px;
  color: var(--el-text-color-primary);
  header {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 16px;
  }
  h2,
  h3 {
    margin: 0;
    font-size: 18px;
  }
  header span,
  .store-line span,
  small,
  .list-table-footer {
    color: var(--el-text-color-secondary);
    font-size: 13px;
  }
  header strong {
    color: var(--el-text-color-primary);
    font-variant-numeric: tabular-nums;
  }
  .notice {
    margin-left: auto;
  }
  .channel {
    color: var(--el-color-primary);
    font-size: 12px;
    margin-right: 8px;
  }
  .store-line {
    line-height: 26px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  article {
    padding: 18px 0;
    border-top: 1px solid var(--el-border-color-lighter);
  }
  article p {
    margin: 8px 0;
  }
  small {
    display: block;
    line-height: 1.8;
  }
}
</style>
