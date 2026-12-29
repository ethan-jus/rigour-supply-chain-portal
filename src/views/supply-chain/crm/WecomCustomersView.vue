<script lang="ts">
import type { CustomerFilter } from '@/api/core/wecom-customers'
// A return from the store is one-shot, scoped to the live login object. Never persist a result.
type ReturnState = {
  filter: CustomerFilter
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
import { ownershipLabel, takeIdentity } from './store-detail'
import { channelLabel, profile as checkStoreIdentity } from './wecom-status'
import { setContactJump } from './contact-jump'
import OrderStatisticsPanel from '@/components/supply/OrderStatisticsPanel.vue'
import { Search } from '@element-plus/icons-vue'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { useNavigationStore } from '@/stores/navigation'
import {
  wecomCustomers,
  type CustomerPage,
  type Customer,
  type CustomerView,
} from '@/api/core/wecom-customers'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'

const auth = useAuthStore(),
  access = useSupplyAuthorizationStore(),
  navigation = useNavigationStore()
const router = useRouter()
const views = [
  { value: 'MINE', label: '我跟进的客户', action: 'crm:pool:private-read' },
  { value: 'ALL', label: '公司客户', action: 'crm:store:library-read' },
] as const
const allowedViews = computed(() => views.filter((item) => access.can(item.action)))
// Pick a landing view only. Role names never grant page or data access.
const defaultView = () => auth.user?.roles?.includes('SUPPLY_BOOTSTRAP_ADMIN') &&
  allowedViews.value.some(item => item.value === 'ALL') ? 'ALL' : allowedViews.value[0]?.value ?? 'MINE'
const filter = ref<CustomerFilter>({ view: defaultView() })
let applied: CustomerFilter = { ...filter.value }
const allowed = computed(
  () =>
    !!auth.user &&
    access.context?.mode === 'ACTIVE' &&
    access.can('crm:wecom-customer:read') &&
    access.can('crm:store:wecom-status') &&
    access.can('crm:store:wecom-identity') &&
    allowedViews.value.some((item) => item.value === filter.value.view),
)
const links: Record<string, string> = {
  UNBOUND: '待认人',
  NO_STORE: '待关联门店',
  LINKED: '已关联',
  RESTRICTED: '不可查看',
}
const states: Record<string, string> = {
  ACTIVE: '有效',
  SALES: '在岗销售',
  OTHER: '其他账号',
  DIRECTORY_OTHER: '其他账号',
  DIRECTORY_SALES: '在岗销售',
  UNASSIGNED: '离职待分配',
  ANY_CURRENT: '全部来源',
  ENDED: '已失效',
  STALE: '待更新',
  ANY: '全部状态',
  NEW_FOLLOW_INTERVAL: '已重新添加',
  SNAPSHOT_DELETE: '已失效',
}
const messages: Record<string, string> = {
  NOT_CONFIGURED: '尚未接入企微，请联系管理员核对应用与授权。',
  SYNCING: '正在同步，完整名单尚未生成。',
  STALE: '授权或数据已过期，请稍后重试。',
  PARTIAL: '仅展示已核实的记录，合计暂不可用。',
}
const revealed = ref(false),
  copyMessage = ref('')
const dates = ref<string[]>([])
const broken = ref(new Set<string>())
function avatar(row: Customer) {
  const src = row.profile?.avatarUrl
  if (!src || broken.value.has(row.identityId)) return
  if (
    /^https:\/\/(?:wx\.qlogo\.cn|wework\.qpic\.cn|thirdwx\.qlogo\.cn|wx\.qpic\.cn)\/[^#\s]*$/i.test(
      src,
    )
  )
    return src
}
const canCopy = computed(
  () =>
    access.can('crm:store:wecom-copy') &&
    detail.value?.profile?.canCopy &&
    detail.value.profile.externalUserId,
)
async function copyId() {
  if (
    !allowed.value ||
    !canCopy.value ||
    !revealed.value ||
    Date.now() >= deadline ||
    !drawer.value
  )
    return
  const request = epoch
  try {
    await navigator.clipboard.writeText(canCopy.value)
    if (epoch === request) copyMessage.value = '已复制'
  } catch {
    if (epoch === request) copyMessage.value = '复制失败，请检查剪贴板权限'
  }
}
const counters = computed(() => {
  const r = data.value?.reconciliation
  if (r) return [
    ['企业去重客户', r.enterprise], ['在岗销售客户', r.sales],
    ['其他账号客户', r.other], ['离职待分配客户', r.pending],
  ]
  if (data.value?.directory) return [['筛选后去重客户', data.value.total]]
  return [
  ['企微身份数', data.value?.total],
  ['已关联自然人数', data.value?.persons],
  ['有效跟进关系数', data.value?.activeFollows],
  ['已覆盖门店数', data.value?.stores],
  ]
})
const canContact = computed(
  () =>
    access.can('crm:person:read') &&
    navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/directory'),
)
const page = ref(1),
  size = ref(20)
let cursors: (string | undefined)[] = [undefined]
const data = ref<CustomerPage>(),
  detail = ref<Customer>(),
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
const formatTime = (s?: number) =>
  !s ? '—' : new Date(s).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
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
  revealed.value = false
  copyMessage.value = ''
  epoch++
  controller?.abort()
  busy.value = false
}
function clear(reason = '') {
  stop()
  clearTimeout(timer)
  broken.value.clear()
  data.value = detail.value = more.value = undefined
  drawer.value = false
  error.value = reason
  cursors = [undefined]
  page.value = 1
}
function expire() {
  dates.value = []
  filter.value = { view: filter.value.view }
  applied = { ...filter.value }
  clear('为保护客户资料，当前结果已清空。请重新查询。')
}
function identityChanged() {
  dates.value = []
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
async function load(number = 1, person?: Customer, append = false, restoreTop = 0, sourceStore?: string) {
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
    if (sourceStore && person) {
      const proof = await checkStoreIdentity(person.identityId, applied.view, sourceStore, controller.signal)
      if (epoch !== current) return
      deadline = Math.min(deadline, proof.until)
      if (!(deadline > Date.now())) return expire()
      clearTimeout(timer)
      timer = setTimeout(expire, deadline - Date.now())
    }
    const result = person
      ? await wecomCustomers.detail(person.identityId, applied.view, cursor, controller.signal)
      : await wecomCustomers.search(applied, size.value, cursor, controller.signal)
    if (epoch !== current || !allowed.value || document.hidden) return
    const limit = started + (result.expiresAt - result.asOf)
    deadline = person ? Math.min(deadline, limit) : limit
    if (!Number.isFinite(deadline) || Date.now() >= deadline) {
      expire()
      return
    }
    clearTimeout(timer)
    timer = setTimeout(expire, deadline - Date.now())
    if (person) {
      const row = result.items[0]
      if (!row || row.identityId !== person.identityId ||
          (sourceStore && result.capabilities.links && !row.storeRefs.some(store => store.id === sourceStore))) throw new Error()
      detail.value = append
        ? { ...row, followRows: [...person.followRows, ...row.followRows] }
        : row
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
  if (dates.value?.length === 2) {
    applied.addedFrom = dates.value[0]
    const inclusive = new Date(dates.value[1] + 'T00:00:00Z')
    inclusive.setUTCDate(inclusive.getUTCDate() + 1)
    applied.addedTo = inclusive.toISOString().slice(0, 10)
  } else {
    delete applied.addedFrom
    delete applied.addedTo
  }
  for (const field of ['keyword', 'employeeId', 'relationState', 'linkState'] as const) {
    const term = applied[field]?.trim()
    if (term) applied[field] = term
    else delete applied[field]
  }
  cursors = [undefined]
  void load()
}
function reset(view: CustomerView = filter.value.view) {
  dates.value = []
  filter.value = { view }
  search()
}
function jump(storeId: string, contact = false) {
  if (
    !allowed.value ||
    !auth.user ||
    !access.context ||
    !(contact ? canContact.value : canJump()) ||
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
  if (contact) {
    setContactJump(actor, storeId, applied.view, saved.version, deadline)
    void router.push({ path: '/supply-chain/crm/people/directory' })
    return
  }
  void router.push({
    path:
      applied.view === 'ALL' ? '/supply-chain/crm/stores/library' : '/supply-chain/crm/stores/mine',
    query: { storeId },
  })
}
function openRequestedView() {
  const requested = router.currentRoute?.value.query.view
  if (requested === undefined) return false
  if ((requested !== 'MINE' && requested !== 'ALL') ||
      !allowedViews.value.some(item => item.value === requested) ||
      !navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/wecom')) {
    clear('当前范围不可用')
    return true
  }
  reset(requested)
  return true
}
watch(() => router.currentRoute?.value.query.view, () => {
  if (router.currentRoute.value.path !== '/supply-chain/crm/people/wecom') return
  clear()
  if (!openRequestedView()) reset()
})
onMounted(() => {
  window.addEventListener('blur', expire)
  window.addEventListener('pagehide', expire)
  document.addEventListener('visibilitychange', onVisibility)
  const saved = auth.user && returns.get(auth.user)
  if (auth.user) returns.delete(auth.user)
  const target = auth.user ? takeIdentity(auth.user, auth.user.tenantId ?? undefined, access.context?.version) : undefined
  if (target !== undefined) {
    clear()
    if (!target || !navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/wecom')) {
      clear('门店授权已失效，请从门店重新打开')
      return
    }
    filter.value = { view: target.view }
    applied = { ...filter.value }
    if (!allowed.value) {
      clear('当前范围不可用')
      return
    }
    deadline = target.until
    timer = setTimeout(expire, deadline - Date.now())
    void load(1, { identityId: target.identityId } as Customer, false, 0, target.store)
    return
  }
  if (openRequestedView()) return
  if (saved && saved.until > Date.now() && access.context?.version === saved.version) {
    filter.value = { ...saved.filter }
    if (saved.filter.addedFrom && saved.filter.addedTo)
      dates.value = [
        saved.filter.addedFrom,
        new Date(Date.parse(saved.filter.addedTo) - 86400000).toISOString().slice(0, 10),
      ]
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
  <section class="wecom-directory">
    <header>
      <h2>企微客户</h2>
      <span v-if="data?.lastSuccessAt">最近完整同步 {{ formatTime(data.lastSuccessAt) }}</span>
    </header>
    <el-empty v-if="!allowed" description="暂无可查看的企微客户范围" />
    <template v-else>
      <OrderRegisterFilterCard
        class="order-register-filter--compact"
        :loading="busy"
        @search="search"
        @reset="reset()"
      >
        <template #primary>
          <div class="list-filter-field list-filter-field--select">
            <el-select :model-value="filter.view" aria-label="查看范围" @change="reset"
              ><el-option
                v-for="v in allowedViews"
                :key="v.value"
                :label="v.label"
                :value="v.value"
            /></el-select>
          </div>
          <div class="list-filter-field list-filter-field--text">
            <el-input
              v-model="filter.keyword"
              :prefix-icon="Search"
              autocomplete="off"
              aria-label="昵称、联系人或门店"
              :placeholder="data?.capabilities.links ? '昵称、联系人或店名' : '客户昵称'"
              clearable
              maxlength="64"
            />
          </div>
          <div class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.relationState"
              :aria-label="data?.directory ? '客户来源' : '好友状态'"
              :placeholder="data?.directory ? '全部来源' : '有效好友'"
              clearable
            >
              <el-option
                v-for="key in data?.directory ? (data.reconciliation ? ['SALES', 'OTHER', 'UNASSIGNED'] : ['SALES']) : ['ACTIVE', 'ENDED', 'STALE', 'ANY']"
                :key="key"
                :value="key"
                :label="states[key]"
              />
            </el-select>
          </div>
          <div v-if="data?.capabilities.links" class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.linkState"
              placeholder="关联阶段"
              aria-label="关联阶段"
              clearable
            >
              <el-option
                v-for="key in ['UNBOUND', 'NO_STORE', 'LINKED']"
                :key="key"
                :value="key"
                :label="links[key]"
              />
              <el-option label="待核实关联" value="PENDING" />
            </el-select>
          </div>
          <div
            v-if="data?.capabilities.employees"
            class="list-filter-field list-filter-field--person"
          >
            <el-select
              v-model="filter.employeeId"
              placeholder="跟进销售"
              aria-label="跟进销售"
              filterable
              clearable
            >
              <el-option v-for="v in data.employees" :key="v.id" :value="v.id" :label="v.name"
            /></el-select>
          </div>
          <div class="list-filter-field list-filter-field--date-range">
            <el-date-picker
              v-model="dates"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="添加日期"
              end-placeholder="截止日期"
              range-separator="至"
              :editable="false"
            />
          </div>
        </template>
      </OrderRegisterFilterCard>
      <el-alert
        v-if="error || (data && messages[data.dataStatus])"
        :title="error || messages[data?.dataStatus || '']"
        type="warning"
        :closable="false"
        show-icon
      >
        <el-button link type="primary" @click="search">重新查询</el-button>
      </el-alert>
      <OrderStatisticsPanel
        v-if="data"
        :title="data.reconciliation ? '企业累计 · 各来源分别去重' : '当前筛选范围'"
        :brief="(data.total ?? '—') + ' 位客户符合筛选'"
        :columns="4"
      >
        <div class="order-summary">
          <div
            v-for="[label, value] in counters"
            :key="String(label)"
            class="order-summary__metric"
          >
            <span>{{ label }}</span
            ><strong class="order-summary__value">{{ value ?? '—' }}</strong>
          </div>
        </div>
      </OrderStatisticsPanel>
      <p v-if="data?.reconciliation" class="directory-note">
        企微关系 {{ data.reconciliation.salesPairs + data.reconciliation.otherPairs + data.reconciliation.pendingPairs }} 条，
        在岗销售 {{ data.reconciliation.salesPairs }} 条，其他账号 {{ data.reconciliation.otherPairs }} 条，
        {{ data.reconciliation.departed }} 名离职员工待分配 {{ data.reconciliation.pendingPairs }} 条。
        去重后，其他账号净增 {{ data.reconciliation.otherNet }} 人，待分配净增 {{ data.reconciliation.pendingNet }} 人。
        仅待分配的客户无添加时间，不参与日期筛选。
      </p>
      <el-card v-if="!error" shadow="never" v-loading="busy">
        <el-table
          ref="table"
          :data="data?.items || []"
          row-key="identityId"
          max-height="calc(100vh - 405px)"
          @scroll="top = $event.scrollTop"
          :empty-text="
            busy
              ? '正在查询…'
              : data?.dataStatus === 'READY'
                ? '当前范围暂无符合条件的企微客户'
                : '暂无可展示的完整数据'
          "
        >
          <el-table-column fixed label="企微客户 / 客户企微 ID" min-width="194">
            <template #default="{ row }">
              <button class="identity" type="button" @click="load(1, row as Customer)">
                <img
                  v-if="avatar(row as Customer)"
                  :src="avatar(row as Customer)"
                  alt=""
                  referrerpolicy="no-referrer"
                  loading="lazy"
                  @error="broken.add(row.identityId)"
                />
                <span v-else class="fallback">{{
                  row.profile?.nickname?.slice(0, 1) || '企'
                }}</span>
                <span class="nickname"
                  >{{
                    row.profile?.nickname ||
                    (row.relationState === 'ENDED' ? '历史记录' : '待更新')
                  }}<small>{{
                    row.profile?.displayId || '尾号 ' + row.identityId.slice(-4)
                  }}</small></span
                >
              </button>
            </template></el-table-column
          >
          <el-table-column
            label="本人备注"
            min-width="118"
            v-if="!data?.directory && access.can('crm:store:wecom-notes')"
            ><template #default="{ row }">{{ row.myNoteSummary || '—' }}</template></el-table-column
          >
          <el-table-column :label="data?.directory ? '跟进成员 / 时间' : '跟进销售 / 添加时间'" min-width="215">
            <template #default="{ row }"
              ><div
                v-for="(r, index) in row.visibleFollowSummary.slice(0, 2)"
                :key="index"
                class="follow"
              >
                {{ r.employeeName || '历史区间' }}{{ r.mine ? '（我）' : ''
                }}<small>{{ r.state === 'UNASSIGNED' ? '离职于 ' : '' }}{{ formatTime(r.addedAt) }}</small>
              </div>
              <small v-if="row.visibleFollowSummary.length > 2"
                >另有 {{ row.visibleFollowSummary.length - 2 }} 位成员</small
              ></template
            >
          </el-table-column>
          <el-table-column v-if="!data?.directory" label="联系人 / 可见门店" min-width="162"
            ><template #default="{ row }"
              >{{ row.contactRef?.name || '—'
              }}<small v-for="item in row.storeRefs.slice(0, 2)" :key="item.id">
                <el-button v-if="canJump()" link type="primary" @click.stop="jump(item.id)">{{ item.name }}</el-button>
                <template v-else>{{ item.name }}</template>
                {{ ownershipLabel(item.ownershipState) }}
              </small
              ><small v-if="row.storeRefs.length > 2"
                >共 {{ row.storeRefs.length }} 家</small
              ></template
            ></el-table-column
          >
          <el-table-column v-if="!data?.directory" label="关联阶段" min-width="113"
            ><template #default="{ row }">{{ links[row.linkState] }}</template></el-table-column
          >
          <el-table-column label="好友状态" min-width="98"
            ><template #default="{ row }"
              ><el-tag effect="light" :type="row.relationState === 'ACTIVE' ? 'success' : 'info'">{{
                states[row.relationState]
              }}</el-tag></template
            ></el-table-column
          >
          <el-table-column label="操作" fixed="right" width="70"
            ><template #default="{ row }"
              ><el-button link type="primary" @click="load(1, row as Customer)">详情</el-button></template
            ></el-table-column
          >
        </el-table>
        <ListTableFooter v-if="data">
          <template #actions>同一企微身份仅列一次，重加不计新增</template>
          <CompactPagination
            v-if="data.total != null"
            :current-page="page"
            :total="data.total"
            :page-size="size"
            :page-sizes="[10, 20, 50]"
            :reachable-page="cursors.length"
            @current-change="load($event)"
            @size-change="resize"
          />
          <div v-else>
            <el-button :disabled="page === 1" @click="load(page - 1)">上一页</el-button
            ><el-button :disabled="!data.nextCursor" @click="load(page + 1)">下一页</el-button>
          </div>
        </ListTableFooter>
      </el-card>
      <el-drawer
        v-model="drawer"
        destroy-on-close
        title="企微客户详情"
        size="min(520px,100%)"
        @close="closeDetail"
      >
        <template v-if="detail">
          <h3>{{ detail.profile?.nickname || '历史区间' }} · {{ states[detail.relationState] }}</h3>
          <p v-if="detail.profile">
            客户企微 ID　<span class="code">{{
              revealed && canCopy ? canCopy : detail.profile.displayId
            }}</span>
            <el-button v-if="canCopy" link type="primary" @click="revealed = !revealed">{{
              revealed ? '收起' : '展开'
            }}</el-button>
            <el-button v-if="canCopy && revealed" link type="primary" @click="copyId"
              >复制</el-button
            >{{ copyMessage }}
          </p>
          <p v-if="detail.linkState">关联阶段　{{ links[detail.linkState] }}</p>
          <p v-if="detail.contactRef">
            联系人　<el-button
              v-if="canContact"
              link
              type="primary"
              @click="jump(detail.contactRef.id, true)"
              >{{ detail.contactRef.name }}</el-button
            ><span v-else>{{ detail.contactRef.name }}</span>
          </p>
          <div v-for="s in detail.storeRefs" :key="s.id" class="follow">
            门店　<el-button v-if="canJump()" link type="primary" @click="jump(s.id)">{{
              s.name
            }}</el-button
            ><span v-else>{{ s.name }}</span>
            {{ ownershipLabel(s.ownershipState) }}
          </div>
          <small v-if="detail.storeRefs.length && canJump() && access.can('crm:match:case-read')"
            >可在授权门店详情中查看核实卡。</small
          >
          <h4>成员跟进记录</h4>
          <article v-for="(r, index) in detail.followRows" :key="index">
            <strong>{{ r.employeeName || '历史区间' }}{{ r.mine ? '（我）' : '' }}</strong> ·
            {{ states[r.state] }}
            <small v-if="r.state === 'UNASSIGNED'">离职于 {{ formatTime(r.addedAt) }}</small>
            <small v-else
              >{{ formatTime(r.addedAt) }} 至
              {{ r.endedAt ? formatTime(r.endedAt) : '现在' }}</small
            >
            <p v-if="r.fields?.userid">员工企微账号　{{ r.fields.userid }}</p>
            <p v-if="r.fields?.addWay != null">添加渠道　{{ channelLabel(r.fields.addWay) }}</p>
            <p v-if="r.fields?.remark">备注　{{ r.fields.remark }}</p>
            <p v-if="r.fields?.description">说明　{{ r.fields.description }}</p>
            <el-tag v-for="(tag, i) in r.fields?.tags" :key="i" class="tag">{{ tag }}</el-tag>
          </article>
          <el-button v-if="more" :loading="busy" @click="load(1, detail, true)"
            >更多跟进记录</el-button
          >
        </template>
      </el-drawer>
    </template>
  </section>
</template>
<style scoped lang="scss">
.wecom-directory {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  color: var(--el-text-color-primary);
}
header,
.identity,
.order-summary__metric {
  display: flex;
  align-items: center;
  gap: 10px;
}
header {
  justify-content: space-between;
  font-size: 13px;
  color: var(--el-text-color-secondary);
}
h2,
h3 {
  font-size: 18px;
  margin: 0;
  color: var(--el-text-color-primary);
}
.identity {
  font: inherit;
  border: 0;
  background: none;
  text-align: left;
  cursor: pointer;
  padding: 0;
  color: var(--el-color-primary);
  max-width: 100%;
}
.nickname {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.identity img,
.fallback {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 9px;
  object-fit: cover;
}
.fallback {
  display: grid;
  place-items: center;
  background: var(--el-color-success-light-9);
  color: var(--el-color-success-dark-2);
  font-weight: 600;
}
.order-summary {
  display: grid;
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-lighter);
  border-top: 0;
}
.order-summary__metric {
  align-items: flex-start;
  flex-direction: column;
  color: var(--el-text-color-regular);
  font-size: 13px;
}
.order-summary__value {
  font-variant-numeric: tabular-nums;
  color: var(--el-text-color-primary);
}
.order-summary__metric:first-child strong {
  color: var(--el-color-primary);
}
small {
  display: block;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  line-height: 1.65;
}
article {
  border-top: 1px solid var(--el-border-color-lighter);
  padding: 16px 0;
}
article p {
  margin: 8px 0;
}
.follow + .follow {
  margin-top: 8px;
}
p,
.code {
  overflow-wrap: anywhere;
}
.tag {
  margin: 4px;
}
</style>

<style scoped>
.directory-note { font-size: 13px; line-height: 1.6; color: var(--el-text-color-regular); margin: 0 0 10px; }
</style>
