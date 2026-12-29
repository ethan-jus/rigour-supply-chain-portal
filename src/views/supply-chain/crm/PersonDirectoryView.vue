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
import { computed, ref, watch, onMounted } from 'vue'
import { useDirectoryResults } from './directory-results'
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
  NOT_CONNECTED: '此处为门店联系人，尚未关联企微客户',
  RESTRICTED: '无企微状态查看权限',
  STALE: '企微授权待更新',
  READY: '',
}
const size = ref(20)
const { data, detail, more, busy, error, drawer, top, page, closeDetail, load,
  openLinked, clear, until, saveCursors, restore } = useDirectoryResults<Person, PeoplePage>({
    allowed: () => allowed.value,
    id: row => row.contactId,
    search: (cursor, signal) => directoryApi.search(applied, size.value, cursor, signal),
    detail: (id, cursor, signal) => directoryApi.detail(id, applied.view, cursor, signal),
    append: (previous, row) => ({ ...row, stores: [...previous.stores, ...row.stores] }),
  })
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
    cursors: saveCursors(),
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
    void openLinked(target.id, target.until)
    return
  }
  const saved = auth.user && returns.get(auth.user)
  if (auth.user) returns.delete(auth.user)
  if (saved && saved.until > Date.now() && access.context?.version === saved.version) {
    filter.value = { ...saved.filter }
    applied = saved.filter
    size.value = saved.size
    restore(saved.cursors)
    void load(saved.page, undefined, false, saved.top)
  } else search()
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
          <el-table-column v-if="data?.capabilities.wecom" label="企微状态" min-width="102">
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
            :reachable-page="saveCursors().length"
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
          <p><span v-if="data?.capabilities.wecom">{{ states[detail.wecomState] }} · </span>{{ detail.visibleStoreCount }} 家可见门店</p>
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
            <p>业务员 {{ s.ownershipState === 'PUBLIC' ? '暂无归属' : s.ownerDisplayName || '待核对' }}<span v-if="data?.capabilities.wecom">　{{ states[s.wecomState] }}</span></p>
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
