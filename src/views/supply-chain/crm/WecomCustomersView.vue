<script lang="ts">
import type { CustomerFilter } from '@/api/core/wecom-customers'
// A return from the store is one-shot, scoped to the live login object. Never persist a result.
type ReturnState = {
  filter: CustomerFilter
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
import { useRoute, useRouter } from 'vue-router'
import { ownershipLabel, takeIdentity } from './store-detail'
import {
  channelLabel,
  channelOptions,
  safeAvatar,
  profile as checkStoreIdentity,
} from './wecom-status'
import { setContactJump } from './contact-jump'
import {
  avatarTone,
  formatDateTime,
  formatSyncStamp,
  initialChar,
  percentText,
} from './crm-format'
import {
  ArrowDown,
  ArrowUp,
  InfoFilled,
  Refresh,
  Search,
  Setting,
} from '@element-plus/icons-vue'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { useNavigationStore } from '@/stores/navigation'
import {
  wecomCustomers,
  wecomTransfers,
  type BroadcastAudienceFilter,
  type BroadcastBatchView,
  type CustomerPage,
  type Customer,
  type CustomerView,
  type DepartmentNode,
  type DepartedOwner,
  type GroupInviteView,
  type Named,
  type TakeoverAccount,
  type TransferBatchView,
  type TransferItemView,
} from '@/api/core/wecom-customers'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import WecomTransferDialog from './WecomTransferDialog.vue'
import WecomTransferDrawer from './WecomTransferDrawer.vue'
import WecomBroadcastDialog from './WecomBroadcastDialog.vue'
import WecomBroadcastDrawer from './WecomBroadcastDrawer.vue'
import WecomGroupInviteDialog from './WecomGroupInviteDialog.vue'
import WecomGroupDrawer from './WecomGroupDrawer.vue'

const auth = useAuthStore(),
  access = useSupplyAuthorizationStore(),
  navigation = useNavigationStore()
const router = useRouter()
// ConsoleTabPane provides a route scoped to this cached workspace tab.
const route = useRoute()

const views = [
  { value: 'MINE', label: '我跟进的客户', action: 'crm:pool:private-read' },
  { value: 'ALL', label: '公司客户', action: 'crm:store:library-read' },
] as const
const allowedViews = computed(() => views.filter((item) => access.can(item.action)))
// Pick a landing view only. Role names never grant page or data access.
const defaultView = (): CustomerView =>
  auth.user?.roles?.includes('SUPPLY_BOOTSTRAP_ADMIN') &&
  allowedViews.value.some((item) => item.value === 'ALL')
    ? 'ALL'
    : (allowedViews.value[0]?.value ?? 'MINE')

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
  LOST: '关系已失效',
  RELATION_LOST: '关系已失效',
  CUSTOMER_DELETED: '已被客户删除',
  NEW_FOLLOW_INTERVAL: '已重新添加',
  SNAPSHOT_DELETE: '已失效',
}
const messages: Record<string, string> = {
  NOT_CONFIGURED: '尚未接入企微，请联系管理员核对应用与授权。',
  SYNCING: '正在同步，完整名单尚未生成。',
  STALE: '授权或数据已过期，请稍后重试。',
  PARTIAL: '仅展示已核实的记录，合计暂不可用。',
}

const optionalColumns = [
  { key: 'channel', label: '添加渠道与时间' },
  { key: 'notes', label: '备注与标签' },
  { key: 'state', label: '关系状态' },
] as const
const defaultColumns = optionalColumns.map((item) => item.key)
const visibleColumns = ref<string[]>([...defaultColumns])
const showColumn = (key: string) => visibleColumns.value.includes(key)

const kpiCollapsed = ref(false)
const revealed = ref(false),
  copyMessage = ref('')
const dates = ref<string[]>([])
const broken = ref(new Set<string>())
let epoch = 0

function mask() {
  epoch++
  revealed.value = false
  copyMessage.value = ''
}

function avatar(row: Customer) {
  return broken.value.has(row.identityId) ? '' : safeAvatar(row.profile?.avatarUrl)
}

type LayoutMode = 'unknown' | 'directory' | 'legacy'
interface WecomUiMeta {
  mode: LayoutMode
  hasReconciliation: boolean
  capabilities: {
    links: boolean
    employees: boolean
    notes: boolean
    teams: boolean
    transfer: boolean
    broadcast: boolean
    group: boolean
  }
  departments: DepartmentNode[]
  teams: string[]
  employees: Named[]
  tags: string[]
}
interface DepartmentTreeOption {
  id: string
  name: string
  parentId?: string | null
  children: DepartmentTreeOption[]
}

const emptyUiMeta = (): WecomUiMeta => ({
  mode: 'unknown',
  hasReconciliation: false,
  capabilities: {
    links: false,
    employees: false,
    notes: false,
    teams: false,
    transfer: false,
    broadcast: false,
    group: false,
  },
  departments: [],
  teams: [],
  employees: [],
  tags: [],
})

const uiMeta = ref<WecomUiMeta>(emptyUiMeta())
const appliedFilterActive = ref(false)

function hasQueryFilter(f: CustomerFilter) {
  return Boolean(
    f.keyword?.trim() ||
      f.departmentId ||
      f.team ||
      f.employeeId ||
      f.handoverUserid ||
      f.addWay != null ||
      f.tag?.trim() ||
      f.linkState ||
      f.addedFrom ||
      f.addedTo,
  )
}

const canNotes = computed(
  () =>
    Boolean(data.value?.capabilities.notes || uiMeta.value.capabilities.notes) ||
    access.can('crm:store:wecom-notes'),
)
const canLinks = computed(() =>
  Boolean(data.value?.capabilities.links ?? uiMeta.value.capabilities.links),
)
const canEmployees = computed(() =>
  Boolean(data.value?.capabilities.employees ?? uiMeta.value.capabilities.employees),
)
const canTeams = computed(() =>
  Boolean(data.value?.capabilities.teams ?? uiMeta.value.capabilities.teams),
)
const canTransfer = computed(
  () =>
    access.can('crm:wecom-customer:transfer') &&
    Boolean(data.value?.capabilities.transfer ?? uiMeta.value.capabilities.transfer),
)
const canBroadcast = computed(
  () =>
    access.can('crm:wecom-customer:broadcast') &&
    Boolean(data.value?.capabilities.broadcast ?? uiMeta.value.capabilities.broadcast),
)
const canGroup = computed(
  () =>
    access.can('crm:wecom-customer:group') &&
    Boolean(data.value?.capabilities.group ?? uiMeta.value.capabilities.group),
)
const isUnassignedTab = computed(() => filter.value.relationState === 'UNASSIGNED')
const isLostTab = computed(() => filter.value.relationState === 'LOST')
const isLegacyMode = computed(() =>
  data.value ? !data.value.directory : uiMeta.value.mode === 'legacy',
)
const showSelectionColumn = computed(() => {
  if (isUnassignedTab.value) return canTransfer.value
  if (isLostTab.value || isLegacyMode.value) return false
  return canBroadcast.value || canGroup.value
})
const canRowQuickGroup = computed(
  () => !isUnassignedTab.value && !isLostTab.value && !isLegacyMode.value && canGroup.value,
)
const showReconciliationKpi = computed(
  () =>
    Boolean(data.value?.reconciliation) ||
    (uiMeta.value.mode === 'directory' && uiMeta.value.hasReconciliation),
)
const showKpiBand = computed(() => Boolean(data.value) || uiMeta.value.mode !== 'unknown')
const reconciliation = computed(() => data.value?.reconciliation ?? null)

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
    Date.now() >= until() ||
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

const canContact = computed(
  () =>
    access.can('crm:person:read') &&
    navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/directory'),
)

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
} = useDirectoryResults<Customer, CustomerPage>({
  allowed: () => allowed.value,
  id: (row) => row.identityId,
  summary: row => ({
    ...row,
    profile: row.profile && { ...row.profile, externalUserId: undefined, canCopy: false },
    followRows: [],
  }),
  search: (pageSize, pageNumber, signal) => wecomCustomers.search(applied, pageSize, pageNumber, signal),
  detail: (id, cursor, signal) => wecomCustomers.detail(id, applied.view, cursor, signal),
  append: (previous, row) => ({
    ...row,
    followRows: [...previous.followRows, ...row.followRows],
  }),
  proof: async (id, store, signal) =>
    (await checkStoreIdentity(id, applied.view, store, signal)).until,
  linked: (row, result, store) =>
    !result.capabilities.links || row.storeRefs.some((item) => item.id === store),
  mask,
})

const selectedRows = ref<Customer[]>([])
watch(
  data,
  (result) => {
    if (!result) {
      broken.value.clear()
      selectedRows.value = []
      return
    }
    uiMeta.value = {
      mode: result.directory ? 'directory' : 'legacy',
      hasReconciliation: Boolean(result.reconciliation),
      capabilities: {
        links: Boolean(result.capabilities.links),
        employees: Boolean(result.capabilities.employees),
        notes: Boolean(result.capabilities.notes),
        teams: Boolean(result.capabilities.teams),
        transfer: Boolean(result.capabilities.transfer),
        broadcast: Boolean(result.capabilities.broadcast),
        group: Boolean(result.capabilities.group),
      },
      departments: result.departments ?? [],
      teams: result.teams ?? [],
      employees: result.employees ?? [],
      tags: result.tags ?? [],
    }
  },
  { flush: 'sync' },
)

const departedOwners = ref<DepartedOwner[]>([])
const takeoverAccounts = ref<TakeoverAccount[]>([])
const transferDialogVisible = ref(false)
const transferDialogMode = ref<'SELECTED' | 'BY_DEPARTED'>('SELECTED')
const transferDialogRows = ref<Customer[]>([])
const transferDialogHandoverUid = ref<string | undefined>(undefined)
const transferDrawerVisible = ref(false)
const transferDrawerBatchId = ref<string | undefined>(undefined)

const broadcastDialogVisible = ref(false)
const broadcastDrawerVisible = ref(false)
const broadcastDrawerBatchId = ref<string | undefined>(undefined)

const groupDialogVisible = ref(false)
const groupDialogRows = ref<Customer[]>([])
const groupDrawerVisible = ref(false)

const broadcastAudienceFilter = computed<BroadcastAudienceFilter>(() => ({
  view: applied.view,
  keyword: applied.keyword,
  relationState: applied.relationState,
  departmentId: applied.departmentId,
  employeeId: applied.employeeId,
  addedFrom: applied.addedFrom,
  addedTo: applied.addedTo,
}))

function openBroadcastDialog() {
  if (!canBroadcast.value) return
  broadcastDialogVisible.value = true
}

function openBroadcastDrawer(batchId?: string) {
  if (!canBroadcast.value) return
  broadcastDrawerBatchId.value = batchId
  broadcastDrawerVisible.value = true
}

function onBroadcastSubmitted(batch: BroadcastBatchView) {
  selectedRows.value = []
  openBroadcastDrawer(batch.id)
}

function onBroadcastDeletedDetected() {
  search()
}

function openGroupDialog(rows?: Customer[]) {
  if (!canGroup.value) return
  const targets = rows ?? selectedRows.value
  if (!targets.length) return
  groupDialogRows.value = targets
  groupDialogVisible.value = true
}

function openGroupDrawer() {
  if (!canGroup.value) return
  groupDrawerVisible.value = true
}

function onGroupCreated(_invite: GroupInviteView) {
  selectedRows.value = []
}

function isHistoricalAnonymousUnassigned(row: Customer) {
  return row.relationState === 'UNASSIGNED' && row.profile?.nickname === '待分配客户'
}

function rowHasCustomerDeleted(row: Customer) {
  return (
    row.relationState === 'CUSTOMER_DELETED' ||
    row.visibleFollowSummary.some(
      (i) => i.state === 'CUSTOMER_DELETED' || i.lostReason === 'CUSTOMER_DELETED',
    )
  )
}

async function loadUnassignedContext() {
  if (!allowed.value || !canTransfer.value) return
  try {
    const ctx = await wecomTransfers.context()
    departedOwners.value = ctx.departedOwners ?? []
    takeoverAccounts.value = ctx.takeoverAccounts ?? []
  } catch {
    // 无权或暂时不可用时静默降级，不干扰列表浏览
  }
}

watch(
  [isUnassignedTab, canTransfer],
  ([unassigned, enabled]) => {
    if (unassigned && enabled) void loadUnassignedContext()
  },
  { immediate: true },
)

function onSelectionChange(rows: Customer[]) {
  selectedRows.value = rows
}

function selectDepartedOwner(uid?: string) {
  filter.value.handoverUserid = filter.value.handoverUserid === uid ? undefined : uid
  search()
}

function openTransferDialog(mode: 'SELECTED' | 'BY_DEPARTED', rows?: Customer[], handoverUid?: string) {
  if (!canTransfer.value) return
  if (!departedOwners.value.length && !takeoverAccounts.value.length) {
    void loadUnassignedContext()
  }
  transferDialogMode.value = mode
  transferDialogRows.value = rows ?? selectedRows.value
  transferDialogHandoverUid.value = handoverUid ?? filter.value.handoverUserid
  transferDialogVisible.value = true
}

function openTransferDrawer(batchId?: string) {
  if (!canTransfer.value) return
  transferDrawerBatchId.value = batchId
  transferDrawerVisible.value = true
}

function onTransferSubmitted(batch: TransferBatchView) {
  selectedRows.value = []
  void loadUnassignedContext()
  search()
  if (batch.failedCount > 0) {
    openTransferDrawer(batch.id)
  }
}

function onReassignItem(item: TransferItemView) {
  transferDrawerVisible.value = false
  const stub: Customer = {
    identityId: item.identityId,
    profile: {
      nickname: item.customerName || '待分配客户',
      displayId: item.displayId || '',
      canCopy: false,
    },
    visibleFollowSummary: [],
    linkState: '',
    relationState: 'UNASSIGNED',
    storeRefs: [],
    followRows: [],
  }
  openTransferDialog('SELECTED', [stub], item.handoverUserid)
}

function transferBadgeText(status?: string, takeoverName?: string) {
  const who = takeoverName ? ` → ${takeoverName}` : ''
  switch (status) {
    case 'SUBMITTED':
    case 'WAITING':
      return `接替中${who}`
    case 'COMPLETED':
      return `已接替${who}`
    case 'REJECTED':
      return '客户拒绝'
    case 'LIMIT_EXCEEDED':
      return '接替人达上限'
    case 'SUBMIT_FAILED':
      return '分配失败'
    default:
      return '待分配'
  }
}

function transferBadgeTone(status?: string) {
  if (status === 'COMPLETED') return 'is-emerald'
  if (status === 'SUBMITTED' || status === 'WAITING') return 'is-blue'
  if (status === 'REJECTED' || status === 'LIMIT_EXCEEDED' || status === 'SUBMIT_FAILED')
    return 'is-danger'
  return 'is-amber'
}

watch(
  allowed,
  (ok) => {
    if (!ok) uiMeta.value = emptyUiMeta()
  },
  { flush: 'sync' },
)

watch(
  error,
  (msg) => {
    if (msg) uiMeta.value = emptyUiMeta()
  },
  { flush: 'sync' },
)

const departmentTree = computed<DepartmentTreeOption[]>(() => {
  const rows = uiMeta.value.departments
  if (!rows.length) return []
  const byId = new Map<string, DepartmentTreeOption>()
  for (const row of rows) {
    byId.set(row.id, { id: row.id, name: row.name, parentId: row.parentId, children: [] })
  }
  const roots: DepartmentTreeOption[] = []
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    if (parent && parent.id !== node.id) parent.children.push(node)
    else roots.push(node)
  }
  return roots
})

const defaultExpandedDepartmentIds = computed(() => {
  const ids: string[] = []
  for (const root of departmentTree.value) {
    if (root.children.length) ids.push(root.id)
  }
  return ids
})

const selectedDepartmentSubtree = computed<Set<string>>(() => {
  const selected = filter.value.departmentId
  if (!selected) return new Set()
  const childrenMap = new Map<string, string[]>()
  for (const d of uiMeta.value.departments) {
    if (d.parentId) {
      const list = childrenMap.get(d.parentId) ?? []
      list.push(d.id)
      childrenMap.set(d.parentId, list)
    }
  }
  const result = new Set<string>([selected])
  const queue = [selected]
  while (queue.length) {
    const cur = queue.shift()!
    for (const childId of childrenMap.get(cur) ?? []) {
      if (!result.has(childId)) {
        result.add(childId)
        queue.push(childId)
      }
    }
  }
  return result
})

const filteredEmployees = computed(() => {
  const list = uiMeta.value.employees
  if (filter.value.departmentId) {
    const allowedIds = selectedDepartmentSubtree.value
    const allowedNames = new Set(
      uiMeta.value.departments.filter((d) => allowedIds.has(d.id)).map((d) => d.name),
    )
    return list.filter((e) =>
      e.departmentId ? allowedIds.has(e.departmentId) : !e.team || allowedNames.has(e.team),
    )
  }
  if (!filter.value.team) return list
  return list.filter((e) => !e.team || e.team === filter.value.team)
})

const directoryTabs = computed(() => {
  if (!showReconciliationKpi.value) return []
  const r = reconciliation.value
  return [
    { key: '', label: '全部来源', count: r ? r.enterprise : null, danger: false },
    { key: 'SALES', label: '在岗销售', count: r ? r.sales : null, danger: false },
    { key: 'OTHER', label: '其他账号', count: r ? r.other : null, danger: false },
    { key: 'UNASSIGNED', label: '离职待分配', count: r ? r.pending : null, danger: false },
    { key: 'LOST', label: '已删除/流失', count: r ? (r.lost ?? 0) : null, danger: true },
  ]
})

const totalPairs = computed(() => {
  const r = reconciliation.value
  if (!r) return null
  return (r.salesPairs ?? 0) + (r.otherPairs ?? 0) + (r.pendingPairs ?? 0)
})

const activeFilterCount = computed(() => {
  const keys = [
    filter.value.keyword?.trim(),
    filter.value.departmentId || filter.value.team,
    filter.value.employeeId,
    filter.value.handoverUserid,
    filter.value.addWay != null ? String(filter.value.addWay) : '',
    filter.value.tag?.trim(),
    filter.value.linkState,
    filter.value.relationState,
    dates.value?.length === 2 ? 'date' : '',
  ]
  return keys.filter(Boolean).length
})

function stateTone(state?: string) {
  if (state === 'ACTIVE' || state === 'DIRECTORY_SALES' || state === 'SALES') return 'is-emerald'
  if (state === 'CUSTOMER_DELETED' || state === 'LOST' || state === 'RELATION_LOST') return 'is-danger'
  if (state === 'UNASSIGNED' || state === 'STALE') return 'is-amber'
  if (state === 'NEW_FOLLOW_INTERVAL') return 'is-blue'
  return 'is-slate'
}

function linkTone(state?: string) {
  if (state === 'LINKED') return 'is-emerald'
  if (state === 'UNBOUND' || state === 'NO_STORE') return 'is-amber'
  return 'is-slate'
}

function ownershipTone(state?: string) {
  if (state === 'PUBLIC') return 'is-amber'
  if (state === 'PRIVATE_EXPIRED') return 'is-slate'
  return 'is-blue'
}

function rowNoteSummary(row: Customer) {
  if (row.myNoteSummary) return row.myNoteSummary
  const found = row.visibleFollowSummary.find((item) => item.remarkSummary)
  return found?.remarkSummary || ''
}

function rowTags(row: Customer) {
  const set = new Set<string>()
  for (const item of row.visibleFollowSummary) {
    for (const tag of item.tags ?? []) if (tag) set.add(tag)
  }
  return Array.from(set)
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
  dates.value = []
  filter.value = { view: defaultView() }
  applied = { ...filter.value }
  appliedFilterActive.value = false
  uiMeta.value = emptyUiMeta()
  departedOwners.value = []
  takeoverAccounts.value = []
  selectedRows.value = []
  transferDialogVisible.value = false
  transferDrawerVisible.value = false
  broadcastDialogVisible.value = false
  broadcastDrawerVisible.value = false
  groupDialogVisible.value = false
  groupDrawerVisible.value = false
  broken.value.clear()
  clear('登录身份或权限已变化，请重新查询')
}
watch(() => authorizationKey(auth.user, access.context), identityChanged, { flush: 'sync' })

function onDepartmentChange() {
  if (filter.value.departmentId) filter.value.team = undefined
  if (filter.value.departmentId && filter.value.employeeId) {
    const stillValid = filteredEmployees.value.some((e) => e.id === filter.value.employeeId)
    if (!stillValid) filter.value.employeeId = undefined
  }
}

function onTeamChange() {
  if (filter.value.team && filter.value.employeeId) {
    const stillValid = filteredEmployees.value.some((e) => e.id === filter.value.employeeId)
    if (!stillValid) filter.value.employeeId = undefined
  }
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
  for (const field of [
    'keyword',
    'employeeId',
    'relationState',
    'linkState',
    'departmentId',
    'team',
    'tag',
    'handoverUserid',
  ] as const) {
    const term = applied[field]?.trim()
    if (term) applied[field] = term
    else delete applied[field]
  }
  if (applied.departmentId) delete applied.team
  if (applied.addWay === undefined || applied.addWay === null || Number.isNaN(applied.addWay)) {
    delete applied.addWay
  }
  appliedFilterActive.value = hasQueryFilter(applied)
  void load()
}

function reset(view: CustomerView = filter.value.view) {
  dates.value = []
  filter.value = { view }
  search()
}

function switchView(view: CustomerView) {
  if (view === filter.value.view) return
  uiMeta.value = emptyUiMeta()
  appliedFilterActive.value = false
  reset(view)
}

function selectDirectoryBucket(bucket: string) {
  const next = bucket || undefined
  if ((filter.value.relationState || undefined) === next) {
    if (next) {
      filter.value.relationState = undefined
      filter.value.handoverUserid = undefined
      search()
    }
    return
  }
  filter.value.relationState = next
  if (next === 'UNASSIGNED') {
    filter.value.team = undefined
    filter.value.employeeId = undefined
  } else {
    filter.value.handoverUserid = undefined
  }
  search()
}

function jump(storeId: string, contact = false) {
  if (
    !allowed.value ||
    !auth.user ||
    !access.context ||
    !(contact ? canContact.value : canJump()) ||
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
  if (contact) {
    setContactJump(actor, storeId, applied.view, saved.version, saved.until)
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
  const requested = route.query.view
  if (requested === undefined) return false
  if (
    (requested !== 'MINE' && requested !== 'ALL') ||
    !allowedViews.value.some((item) => item.value === requested) ||
    !navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/wecom')
  ) {
    clear('当前范围不可用')
    return true
  }
  reset(requested)
  return true
}

watch(
  () => route.query.view,
  () => {
    if (route.path !== '/supply-chain/crm/people/wecom') return
    uiMeta.value = emptyUiMeta()
    appliedFilterActive.value = false
    clear()
    if (!openRequestedView()) reset()
  },
)

onMounted(() => {
  const saved = auth.user && returns.get(auth.user)
  if (auth.user) returns.delete(auth.user)
  const target = auth.user
    ? takeIdentity(auth.user, auth.user.tenantId ?? undefined, access.context?.version)
    : undefined
  if (target !== undefined) {
    clear()
    if (!target || !navigation.hasPath('SUPPLY_CHAIN', '/supply-chain/crm/people/wecom')) {
      clear('门店授权已失效，请从门店重新打开')
      return
    }
    filter.value = { view: target.view }
    applied = { ...filter.value }
    appliedFilterActive.value = false
    if (!allowed.value) {
      clear('当前范围不可用')
      return
    }
    void openLinked(target.identityId, target.until, target.store)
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
    appliedFilterActive.value = hasQueryFilter(applied)
    size.value = saved.size
    void load(saved.page, undefined, false, saved.top)
  } else search()
})
</script>

<template>
  <section class="crm-ledger wecom-directory">
    <header class="crm-ledger__bar">
      <div class="crm-ledger__bar-left">
        <h2 class="crm-ledger__title">企微客户</h2>
        <div
          v-if="allowed && allowedViews.length"
          class="crm-seg"
          role="tablist"
          aria-label="查看范围"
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
          v-if="data?.lastSuccessAt"
          class="crm-status-pill"
          :class="{ 'is-warn': data.dataStatus !== 'READY' }"
        >
          <span class="crm-status-pill__dot" />
          最近同步 {{ formatSyncStamp(data.lastSuccessAt) }}
        </span>
        <el-popover placement="bottom-end" trigger="click" :width="210">
          <template #reference>
            <el-button size="small" :icon="Setting" aria-label="列设置">列设置</el-button>
          </template>
          <div class="crm-col-popover">
            <div class="crm-col-popover__title">自定义展示维度</div>
            <el-checkbox-group v-model="visibleColumns" class="crm-col-popover__list">
              <el-checkbox
                v-for="col in optionalColumns.filter((c) => c.key !== 'notes' || canNotes)"
                :key="col.key"
                :value="col.key"
              >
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
      <el-empty description="暂无可查看的企微客户范围" />
    </div>

    <template v-else>
      <section v-if="showKpiBand" class="crm-kpi" aria-label="企微客户统计">
        <div class="crm-kpi__head" :class="{ 'is-collapsed': kpiCollapsed }">
          <div class="crm-kpi__head-left">
            <span class="crm-kpi__heading">
              {{
                showReconciliationKpi
                  ? appliedFilterActive
                    ? '当前筛选统计 · 各来源分别去重'
                    : '企业累计 · 各来源分别去重'
                  : '当前筛选概览'
              }}
            </span>
            <span v-if="showReconciliationKpi && appliedFilterActive" class="crm-kpi__filter-tag">
              已按筛选联动
            </span>
            <el-popover
              v-if="reconciliation"
              placement="bottom-start"
              trigger="hover"
              :width="340"
            >
              <template #reference>
                <button type="button" class="reconcile-info-btn" aria-label="去重口径说明">
                  <el-icon><InfoFilled /></el-icon>
                  口径说明
                </button>
              </template>
              <div class="reconcile-popover">
                <p>
                  {{ appliedFilterActive ? '当前筛选条件下，' : '' }}企微关系共
                  <strong>{{ totalPairs }}</strong> 条：在岗销售
                  {{ reconciliation.salesPairs }} 条、其他账号
                  {{ reconciliation.otherPairs }} 条、{{ reconciliation.departed }}
                  名离职员工待分配 {{ reconciliation.pendingPairs }} 条。
                </p>
                <p>
                  跨来源去重后，其他账号净增 {{ reconciliation.otherNet }} 人，待分配净增
                  {{ reconciliation.pendingNet }} 人。仅待分配的客户无添加时间，不参与日期筛选。
                </p>
              </div>
            </el-popover>
            <span v-if="kpiCollapsed" class="crm-kpi__brief">
              <template v-if="showReconciliationKpi">
                <span>去重客户<strong>{{ reconciliation ? reconciliation.enterprise : '—' }}</strong></span>
                <span>在岗销售<strong>{{ reconciliation ? reconciliation.sales : '—' }}</strong></span>
                <span>其他账号<strong>{{ reconciliation ? reconciliation.other : '—' }}</strong></span>
                <span>待分配<strong>{{ reconciliation ? reconciliation.pending : '—' }}</strong></span>
                <span>已删除/流失<strong>{{ reconciliation ? (reconciliation.lost ?? 0) : '—' }}</strong></span>
              </template>
              <template v-else>
                <span>符合筛选<strong>{{ data?.total ?? '—' }}</strong>位</span>
              </template>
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
          <template v-if="showReconciliationKpi">
            <button
              type="button"
              class="crm-kpi__cell is-clickable"
              :class="{ 'is-active': !filter.relationState }"
              @click="selectDirectoryBucket('')"
            >
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">
                  {{ appliedFilterActive ? '筛选去重客户' : '企业去重客户' }}
                </span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ reconciliation ? reconciliation.enterprise : '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">
                {{ reconciliation ? `企微关系 ${totalPairs} 条` : '统计更新中…' }}
              </span>
            </button>

            <button
              type="button"
              class="crm-kpi__cell is-clickable"
              :class="{ 'is-active': filter.relationState === 'SALES' }"
              @click="selectDirectoryBucket('SALES')"
            >
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">在岗销售客户</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ reconciliation ? reconciliation.sales : '—' }}</strong>
                <span v-if="reconciliation && reconciliation.enterprise > 0" class="crm-kpi__ratio">
                  {{ percentText(reconciliation.sales, reconciliation.enterprise) }}
                </span>
              </div>
              <span class="crm-kpi__sub">
                {{ reconciliation ? `在岗销售 ${reconciliation.salesPairs} 条` : '统计更新中…' }}
              </span>
            </button>

            <button
              type="button"
              class="crm-kpi__cell is-clickable"
              :class="{ 'is-active': filter.relationState === 'OTHER' }"
              @click="selectDirectoryBucket('OTHER')"
            >
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">其他账号客户</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ reconciliation ? reconciliation.other : '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">
                {{
                  reconciliation
                    ? `其他账号 ${reconciliation.otherPairs} 条 · 净增 +${reconciliation.otherNet}`
                    : '统计更新中…'
                }}
              </span>
            </button>

            <button
              type="button"
              class="crm-kpi__cell is-clickable"
              :class="{ 'is-active': filter.relationState === 'UNASSIGNED' }"
              @click="selectDirectoryBucket('UNASSIGNED')"
            >
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">离职待分配客户</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ reconciliation ? reconciliation.pending : '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">
                {{
                  reconciliation
                    ? `${reconciliation.departed} 名离职员工待分配 ${reconciliation.pendingPairs} 条 · 净增 +${reconciliation.pendingNet}`
                    : '统计更新中…'
                }}
              </span>
            </button>

            <button
              type="button"
              class="crm-kpi__cell is-clickable is-lost-kpi"
              :class="{ 'is-active': filter.relationState === 'LOST' }"
              @click="selectDirectoryBucket('LOST')"
            >
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">已删除 / 流失客户</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value is-danger-val">
                  {{ reconciliation ? (reconciliation.lost ?? 0) : '—' }}
                </strong>
              </div>
              <span class="crm-kpi__sub">
                {{
                  reconciliation
                    ? (reconciliation.deleted ?? 0) > 0
                      ? `已确认被删 ${reconciliation.deleted} 人 · 流失关系 ${reconciliation.lostPairs ?? 0} 条`
                      : `关系失效 ${reconciliation.lostPairs ?? 0} 条 · 群发可探测删除`
                    : '统计更新中…'
                }}
              </span>
            </button>
          </template>

          <template v-else-if="!isLegacyMode">
            <div class="crm-kpi__cell">
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">筛选后去重客户</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ data?.total ?? '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">同一企微身份按去重计数</span>
            </div>
          </template>

          <template v-else>
            <div class="crm-kpi__cell">
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">企微身份数</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ data?.total ?? '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">按本地企微身份去重</span>
            </div>
            <div class="crm-kpi__cell">
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">已关联自然人数</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ data?.persons ?? '—' }}</strong>
                <span
                  v-if="data?.persons != null && data?.total"
                  class="crm-kpi__ratio"
                >
                  {{ percentText(data.persons, data.total) }}
                </span>
              </div>
              <span class="crm-kpi__sub">已核实绑定联系人</span>
            </div>
            <div class="crm-kpi__cell">
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">有效跟进关系数</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ data?.activeFollows ?? '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">当前有效好友关系段</span>
            </div>
            <div class="crm-kpi__cell">
              <div class="crm-kpi__label-row">
                <span class="crm-kpi__label">已覆盖门店数</span>
              </div>
              <div class="crm-kpi__value-row">
                <strong class="crm-kpi__value">{{ data?.stores ?? '—' }}</strong>
              </div>
              <span class="crm-kpi__sub">当前可见有效人店交集</span>
            </div>
          </template>
        </div>
      </section>

      <OrderRegisterFilterCard
        class="order-register-filter--compact crm-ledger__filter"
        :loading="busy"
        @search="search"
        @reset="reset()"
      >
        <template #primary>
          <div class="list-filter-field list-filter-field--text">
            <el-input
              v-model="filter.keyword"
              :prefix-icon="Search"
              autocomplete="off"
              aria-label="昵称、联系人或门店"
              :placeholder="canLinks ? '昵称、联系人或店名' : '客户昵称'"
              clearable
              maxlength="64"
              @keyup.enter="search"
            />
          </div>

          <div
            v-if="canTeams && departmentTree.length > 0"
            class="list-filter-field wecom-dept-field"
          >
            <el-tree-select
              v-model="filter.departmentId"
              :data="departmentTree"
              :props="{ label: 'name', children: 'children' }"
              node-key="id"
              check-strictly
              :render-after-expand="false"
              :default-expanded-keys="defaultExpandedDepartmentIds"
              placeholder="选择部门"
              aria-label="部门"
              filterable
              clearable
              popper-class="order-register-tree-popper"
              @change="onDepartmentChange"
            />
          </div>

          <div
            v-else-if="canTeams && uiMeta.teams.length > 0"
            class="list-filter-field list-filter-field--select"
          >
            <el-select
              v-model="filter.team"
              placeholder="选择部门"
              aria-label="部门"
              filterable
              clearable
              @change="onTeamChange"
            >
              <el-option v-for="t in uiMeta.teams" :key="t" :value="t" :label="t" />
            </el-select>
          </div>

          <div
            v-if="canEmployees"
            class="list-filter-field list-filter-field--employee"
          >
            <el-select
              v-model="filter.employeeId"
              placeholder="跟进成员"
              aria-label="跟进销售"
              filterable
              clearable
            >
              <el-option
                v-for="v in filteredEmployees"
                :key="v.id"
                :value="v.id"
                :label="v.team ? `${v.name} · ${v.team}` : v.name"
              >
                <div class="emp-option">
                  <span>{{ v.name }}</span>
                  <span v-if="v.team" class="emp-option__team">{{ v.team }}</span>
                </div>
              </el-option>
            </el-select>
          </div>

          <div v-if="canNotes" class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.addWay"
              placeholder="添加渠道"
              aria-label="添加渠道"
              filterable
              clearable
            >
              <el-option
                v-for="ch in channelOptions"
                :key="ch.value"
                :value="ch.value"
                :label="ch.label"
              />
            </el-select>
          </div>

          <div v-if="canNotes" class="list-filter-field list-filter-field--select">
            <el-select
              v-model="filter.tag"
              placeholder="客户标签"
              aria-label="客户标签"
              filterable
              allow-create
              default-first-option
              clearable
            >
              <el-option v-for="tag in uiMeta.tags" :key="tag" :value="tag" :label="tag" />
            </el-select>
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

          <div
            v-if="isLegacyMode"
            class="list-filter-field list-filter-field--select"
          >
            <el-select
              v-model="filter.relationState"
              aria-label="好友状态"
              placeholder="有效好友"
              clearable
            >
              <el-option
                v-for="key in ['ACTIVE', 'ENDED', 'STALE', 'ANY']"
                :key="key"
                :value="key"
                :label="states[key]"
              />
            </el-select>
          </div>

          <div v-if="canLinks" class="list-filter-field list-filter-field--select">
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

      <div v-if="!error" class="crm-ledger__sheet" v-loading="busy">
        <div class="crm-sheet__toolbar" :class="{ 'crm-sheet__toolbar--tabs': directoryTabs.length > 0 }">
          <div class="crm-sheet__toolbar-left">
            <LocatedRecordFilter v-if="located" label="企微客户" :name="located.profile?.nickname" @clear="reset()" />
            <div
              v-else-if="directoryTabs.length"
              class="crm-underline-tabs"
              role="tablist"
              aria-label="客户来源分组"
            >
              <button
                v-for="tab in directoryTabs"
                :key="tab.key || 'ALL'"
                type="button"
                role="tab"
                class="crm-underline-tabs__item"
                :class="{
                  'is-active': (filter.relationState || '') === tab.key,
                  'is-danger-tab': tab.danger,
                }"
                :aria-selected="(filter.relationState || '') === tab.key"
                @click="selectDirectoryBucket(tab.key)"
              >
                <span>{{ tab.label }}</span>
                <span class="crm-underline-tabs__count">{{ tab.count ?? '—' }}</span>
              </button>
            </div>
            <div
              v-else-if="!isLegacyMode && data"
              class="wecom-mine-tabs"
              role="tablist"
              aria-label="客户状态"
            >
              <button
                type="button"
                role="tab"
                class="wecom-mine-tab"
                :class="{ 'is-active': !isLostTab }"
                @click="selectDirectoryBucket('')"
              >
                有效客户
              </button>
              <button
                type="button"
                role="tab"
                class="wecom-mine-tab is-danger-tab"
                :class="{ 'is-active': isLostTab }"
                @click="selectDirectoryBucket('LOST')"
              >
                已删除/流失
              </button>
              <span class="wecom-sheet-count">
                共 <strong>{{ data.total ?? '—' }}</strong> 位客户
              </span>
            </div>
            <span v-else-if="data" class="wecom-sheet-count">
              共 <strong>{{ data.total ?? '—' }}</strong> 位客户
            </span>
            <span v-else class="wecom-sheet-count">正在加载客户数据…</span>

            <span v-if="activeFilterCount > 0" class="crm-filter-active-badge">
              已启用 {{ activeFilterCount }} 项筛选
            </span>
            <el-button v-if="activeFilterCount > 0" link type="primary" size="small" @click="reset()">
              清空筛选
            </el-button>
          </div>

          <div v-if="!located" class="crm-sheet__toolbar-right">
            <template v-if="isUnassignedTab && canTransfer">
              <el-button
                type="primary"
                size="small"
                :disabled="!selectedRows.length"
                @click="openTransferDialog('SELECTED')"
              >
                分配所选客户{{ selectedRows.length ? `（${selectedRows.length}）` : '' }}
              </el-button>
              <el-button
                size="small"
                :disabled="!departedOwners.length"
                @click="openTransferDialog('BY_DEPARTED')"
              >
                按离职员工分配
              </el-button>
              <el-button size="small" @click="openTransferDrawer()">分配记录</el-button>
            </template>
            <template v-else-if="isLostTab">
              <span class="lost-toolbar-hint">
                保留原昵称与备注；群发同步检测到非好友将自动标红「已被客户删除」
              </span>
              <el-button v-if="canBroadcast" size="small" @click="openBroadcastDrawer()">
                群发记录
              </el-button>
            </template>
            <template v-else-if="!isLegacyMode && (canBroadcast || canGroup)">
              <el-button
                v-if="canBroadcast"
                type="primary"
                size="small"
                @click="openBroadcastDialog()"
              >
                批量私发消息{{ selectedRows.length ? `（${selectedRows.length}）` : '' }}
              </el-button>
              <el-button
                v-if="canGroup"
                size="small"
                :disabled="!selectedRows.length"
                @click="openGroupDialog()"
              >
                一键拉群{{ selectedRows.length ? `（${selectedRows.length}）` : '' }}
              </el-button>
              <el-button v-if="canBroadcast" size="small" @click="openBroadcastDrawer()">
                群发记录
              </el-button>
              <el-button v-if="canGroup" size="small" @click="openGroupDrawer()">
                拉群记录
              </el-button>
            </template>
            <span v-else-if="showReconciliationKpi && (filter.relationState === 'UNASSIGNED' || dates?.length === 2)">
              仅待分配客户无添加时间，不参与日期筛选
            </span>
            <span v-else-if="data?.total != null">
              当前筛选命中 <strong>{{ data.total }}</strong> 位客户
            </span>
          </div>
        </div>

        <div
          v-if="isUnassignedTab && canTransfer && departedOwners.length > 0"
          class="departed-strip"
          aria-label="原离职员工筛选"
        >
          <span class="departed-strip__label">原离职员工：</span>
          <button
            type="button"
            class="departed-pill"
            :class="{ 'is-active': !filter.handoverUserid }"
            @click="selectDepartedOwner(undefined)"
          >
            全部（{{ departedOwners.length }} 人）
          </button>
          <button
            v-for="owner in departedOwners"
            :key="owner.handoverUserid"
            type="button"
            class="departed-pill"
            :class="{ 'is-active': filter.handoverUserid === owner.handoverUserid }"
            @click="selectDepartedOwner(owner.handoverUserid)"
          >
            <span>{{ owner.handoverName }}</span>
            <small v-if="owner.departmentName">{{ owner.departmentName }}</small>
            <strong>{{ owner.totalCount }}</strong>
          </button>
        </div>

        <div class="crm-sheet__table-wrap">
          <el-table
            ref="table"
            class="crm-ledger-table"
            :data="tableRows"
            :row-class-name="rowClassName"
            row-key="identityId"
            height="100%"
            @selection-change="onSelectionChange"
            @scroll="top = $event.scrollTop"
            :empty-text="
              busy
                ? '正在查询…'
                : data?.dataStatus === 'READY'
                  ? '当前范围暂无符合条件的企微客户'
                  : '暂无可展示的完整数据'
            "
          >
            <el-table-column
              v-if="!located && showSelectionColumn"
              type="selection"
              width="44"
              fixed
            />
            <el-table-column fixed label="企微客户" min-width="224">
              <template #default="{ row }">
                <button class="identity" type="button" @click="load(1, row as Customer)">
                  <img
                    v-if="avatar(row as Customer)"
                    :src="avatar(row as Customer)"
                    alt=""
                    referrerpolicy="no-referrer"
                    loading="lazy"
                    class="identity__img"
                    @error="broken.add(row.identityId)"
                  />
                  <span
                    v-else
                    class="fallback crm-avatar"
                    :class="`crm-avatar--${avatarTone(row.identityId)}`"
                  >
                    {{ initialChar(row.profile?.nickname, '企') }}
                  </span>
                  <span class="identity__meta">
                    <span class="identity__name">
                      {{
                        row.profile?.nickname ||
                        (row.relationState === 'ENDED' ? '历史记录' : '待更新')
                      }}
                    </span>
                    <small class="identity__id crm-mono">
                      {{ row.profile?.displayId || '尾号 ' + row.identityId.slice(-4) }}
                    </small>
                    <small
                      v-if="isHistoricalAnonymousUnassigned(row as Customer)"
                      class="identity__hint"
                    >
                      历史离职 · 企微未开放资料，接替后自动同步
                    </small>
                  </span>
                </button>
              </template>
            </el-table-column>

            <el-table-column label="跟进成员 / 部门" min-width="224">
              <template #default="{ row }">
                <div class="follow-stack">
                  <div
                    v-for="(r, index) in row.visibleFollowSummary.slice(0, 2)"
                    :key="index"
                    class="follow-line"
                  >
                    <span class="follow-line__name">
                      {{ r.employeeName || '历史区间' }}
                    </span>
                    <span v-if="r.mine" class="crm-chip is-blue">我</span>
                    <span
                      v-if="r.team"
                      class="crm-chip"
                      :class="r.state === 'DIRECTORY_OTHER' ? 'is-outline' : 'is-indigo'"
                    >
                      {{ r.team }}
                    </span>
                    <span
                      v-if="r.state === 'UNASSIGNED'"
                      class="crm-chip"
                      :class="transferBadgeTone(r.transferStatus)"
                    >
                      {{ transferBadgeText(r.transferStatus, r.takeoverName) }}
                    </span>
                    <span
                      v-else-if="r.state === 'CUSTOMER_DELETED' || r.lostReason === 'CUSTOMER_DELETED'"
                      class="crm-chip is-danger"
                    >
                      已被客户删除
                    </span>
                    <span
                      v-else-if="r.state === 'RELATION_LOST'"
                      class="crm-chip is-danger"
                    >
                      关系已失效
                    </span>
                  </div>
                  <span v-if="row.visibleFollowSummary.length > 2" class="follow-stack__more">
                    另有 {{ row.visibleFollowSummary.length - 2 }} 位成员
                  </span>
                </div>
              </template>
            </el-table-column>

            <el-table-column v-if="showColumn('channel')" label="添加渠道与时间" min-width="206">
              <template #default="{ row }">
                <div class="channel-stack">
                  <div
                    v-for="(r, index) in row.visibleFollowSummary.slice(0, 2)"
                    :key="index"
                    class="channel-line"
                  >
                    <span v-if="r.addWay != null" class="crm-chip is-outline">
                      {{ channelLabel(r.addWay) }}
                    </span>
                    <span
                      v-if="isLostTab && (r.lostAt || r.endedAt)"
                      class="crm-time is-lost-time"
                    >
                      {{ r.state === 'CUSTOMER_DELETED' ? '发现删除于 ' : '失效于 ' }}
                      {{ formatDateTime(r.lostAt || r.endedAt!) }}
                    </span>
                    <span v-else class="crm-time">
                      {{ r.state === 'UNASSIGNED' ? '离职于 ' : '' }}{{ formatDateTime(r.addedAt) }}
                    </span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              v-if="canNotes && showColumn('notes')"
              label="备注与标签"
              min-width="226"
            >
              <template #default="{ row }">
                <div class="note-cell">
                  <div
                    v-if="rowNoteSummary(row as Customer)"
                    class="note-cell__remark"
                    :title="rowNoteSummary(row as Customer)"
                  >
                    {{ rowNoteSummary(row as Customer) }}
                  </div>
                  <div v-if="rowTags(row as Customer).length" class="note-cell__tags">
                    <span
                      v-for="tag in rowTags(row as Customer).slice(0, 3)"
                      :key="tag"
                      class="crm-chip is-blue"
                    >
                      {{ tag }}
                    </span>
                    <span v-if="rowTags(row as Customer).length > 3" class="note-cell__more">
                      +{{ rowTags(row as Customer).length - 3 }}
                    </span>
                  </div>
                  <span
                    v-if="!rowNoteSummary(row as Customer) && !rowTags(row as Customer).length"
                    class="crm-time"
                  >
                    —
                  </span>
                </div>
              </template>
            </el-table-column>

            <el-table-column v-if="isLegacyMode" label="关联联系人与门店" min-width="210">
              <template #default="{ row }">
                <div class="link-cell">
                  <div class="link-cell__top">
                    <span class="link-cell__contact">{{ row.contactRef?.name || '未绑定联系人' }}</span>
                    <span v-if="row.linkState" class="crm-badge" :class="linkTone(row.linkState)">
                      <span class="crm-badge__dot" />
                      {{ links[row.linkState] ?? row.linkState }}
                    </span>
                  </div>
                  <div v-if="row.storeRefs.length" class="link-cell__stores">
                    <div
                      v-for="item in row.storeRefs.slice(0, 2)"
                      :key="item.id"
                      class="link-cell__store"
                    >
                      <el-button
                        v-if="canJump()"
                        link
                        type="primary"
                        class="link-cell__store-btn"
                        @click.stop="jump(item.id)"
                      >
                        {{ item.name }}
                      </el-button>
                      <span v-else>{{ item.name }}</span>
                      <span
                        v-if="ownershipLabel(item.ownershipState)"
                        class="crm-chip"
                        :class="ownershipTone(item.ownershipState)"
                      >
                        {{ ownershipLabel(item.ownershipState) }}
                      </span>
                    </div>
                    <span v-if="row.storeRefs.length > 2" class="crm-time">
                      共 {{ row.storeRefs.length }} 家门店
                    </span>
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column v-if="showColumn('state')" label="关系状态" min-width="120">
              <template #default="{ row }">
                <span
                  class="crm-badge"
                  :class="
                    rowHasCustomerDeleted(row as Customer)
                      ? 'is-danger'
                      : stateTone(row.relationState)
                  "
                >
                  <span class="crm-badge__dot" />
                  {{
                    rowHasCustomerDeleted(row as Customer)
                      ? '已被客户删除'
                      : (states[row.relationState] ?? row.relationState)
                  }}
                </span>
              </template>
            </el-table-column>

            <el-table-column
              label="操作"
              fixed="right"
              :width="(isUnassignedTab && canTransfer) || canRowQuickGroup ? 116 : 72"
              align="center"
            >
              <template #default="{ row }">
                <el-button
                  v-if="!located && isUnassignedTab && canTransfer"
                  link
                  type="primary"
                  @click="openTransferDialog('SELECTED', [row as Customer])"
                >
                  分配
                </el-button>
                <el-button
                  v-else-if="!located && canRowQuickGroup"
                  link
                  type="primary"
                  @click="openGroupDialog([row as Customer])"
                >
                  拉群
                </el-button>
                <el-button link type="primary" @click="load(1, row as Customer)">详情</el-button>
              </template>
            </el-table-column>
          </el-table>
        </div>

        <ListTableFooter v-if="data || uiMeta.mode !== 'unknown'" class="crm-sheet__footer">
          <template #actions>
            <span class="crm-footer-hint">同一企微身份仅列一次，重加不计新增</span>
          </template>
          <CompactPagination
            v-if="data"
            :has-next="Boolean(data.nextCursor)"
            :current-page="page"
            :total="data.total"
            :page-size="size"
            @current-change="load($event)"
            @size-change="resize"
          />
        </ListTableFooter>
      </div>

      <el-drawer
        v-model="drawer"
        destroy-on-close
        title="企微客户详情"
        size="min(560px, 96vw)"
        class="crm-directory-drawer"
        @close="closeDetail"
      >
        <div v-if="detail" class="crm-drawer__shell">
          <div class="crm-drawer__hero">
            <img
              v-if="avatar(detail)"
              :src="avatar(detail)"
              alt=""
              referrerpolicy="no-referrer"
              class="detail-avatar-img"
              @error="broken.add(detail.identityId)"
            />
            <span
              v-else
              class="fallback crm-avatar crm-avatar--lg"
              :class="`crm-avatar--${avatarTone(detail.identityId)}`"
            >
              {{ initialChar(detail.profile?.nickname, '企') }}
            </span>
            <div class="crm-drawer__hero-main">
              <div class="crm-drawer__hero-top">
                <h3>{{ detail.profile?.nickname || '历史区间' }}</h3>
                <span class="crm-badge" :class="stateTone(detail.relationState)">
                  <span class="crm-badge__dot" />
                  {{ states[detail.relationState] ?? detail.relationState }}
                </span>
              </div>
              <div v-if="detail.profile" class="detail-id-row">
                <span class="detail-id-row__label">客户企微 ID</span>
                <code class="detail-id-row__code crm-mono">
                  {{ revealed && canCopy ? canCopy : detail.profile.displayId }}
                </code>
                <el-button v-if="canCopy" link type="primary" size="small" @click="revealed = !revealed">
                  {{ revealed ? '收起' : '展开' }}
                </el-button>
                <el-button v-if="canCopy && revealed" link type="primary" size="small" @click="copyId">
                  复制
                </el-button>
                <span v-if="copyMessage" class="detail-id-row__msg">{{ copyMessage }}</span>
              </div>
            </div>
          </div>

          <div class="crm-drawer__body">
            <section
              v-if="detail.linkState || detail.contactRef || detail.storeRefs.length"
              class="crm-section"
            >
              <div class="crm-section__head">
                <h4>客户与门店关联</h4>
                <span v-if="detail.linkState" class="crm-badge" :class="linkTone(detail.linkState)">
                  <span class="crm-badge__dot" />
                  {{ links[detail.linkState] ?? detail.linkState }}
                </span>
              </div>
              <div class="crm-section__content link-detail-body">
                <div v-if="detail.contactRef" class="crm-kv">
                  <span class="crm-kv__label">关联联系人</span>
                  <div class="crm-kv__value">
                    <el-button
                      v-if="canContact"
                      link
                      type="primary"
                      @click="jump(detail.contactRef.id, true)"
                    >
                      {{ detail.contactRef.name }}
                    </el-button>
                    <span v-else>{{ detail.contactRef.name }}</span>
                  </div>
                </div>
                <div v-if="detail.storeRefs.length" class="crm-kv">
                  <span class="crm-kv__label">关联门店（{{ detail.storeRefs.length }}）</span>
                  <div class="detail-stores">
                    <div v-for="s in detail.storeRefs" :key="s.id" class="detail-store-item">
                      <el-button v-if="canJump()" link type="primary" @click="jump(s.id)">
                        {{ s.name }}
                      </el-button>
                      <span v-else>{{ s.name }}</span>
                      <span
                        v-if="ownershipLabel(s.ownershipState)"
                        class="crm-chip"
                        :class="ownershipTone(s.ownershipState)"
                      >
                        {{ ownershipLabel(s.ownershipState) }}
                      </span>
                    </div>
                  </div>
                </div>
                <p
                  v-if="detail.storeRefs.length && canJump() && access.can('crm:match:case-read')"
                  class="detail-hint"
                >
                  可在授权门店详情中查看核实卡。
                </p>
              </div>
            </section>

            <section class="crm-section">
              <div class="crm-section__head">
                <h4>成员跟进记录</h4>
                <span>{{ detail.followRows.length }} 条</span>
              </div>
              <div class="crm-section__content">
                <div class="crm-timeline follow-timeline">
                  <article
                    v-for="(r, index) in detail.followRows"
                    :key="index"
                    class="crm-timeline__item follow-card"
                  >
                    <span class="crm-timeline__dot" />
                    <div class="follow-card__head">
                      <div class="follow-card__who">
                        <strong>{{ r.employeeName || '历史区间' }}</strong>
                        <span v-if="r.mine" class="crm-chip is-blue">我</span>
                        <span v-if="r.team" class="crm-chip is-indigo">{{ r.team }}</span>
                      </div>
                      <span class="crm-badge" :class="stateTone(r.state)">
                        <span class="crm-badge__dot" />
                        {{ states[r.state] ?? r.state }}
                      </span>
                    </div>

                    <div class="follow-card__time crm-time">
                      <template v-if="r.state === 'UNASSIGNED'">
                        离职于 {{ formatDateTime(r.addedAt) }}
                      </template>
                      <template v-else>
                        {{ formatDateTime(r.addedAt) }} 至
                        {{ r.endedAt ? formatDateTime(r.endedAt) : '现在' }}
                      </template>
                    </div>

                    <div
                      v-if="r.fields?.userid || (r.fields?.addWay ?? r.addWay) != null"
                      class="crm-kv-grid follow-card__meta"
                    >
                      <div v-if="r.fields?.userid" class="crm-kv">
                        <span class="crm-kv__label">员工企微账号</span>
                        <span class="crm-kv__value crm-mono">{{ r.fields.userid }}</span>
                      </div>
                      <div v-if="(r.fields?.addWay ?? r.addWay) != null" class="crm-kv">
                        <span class="crm-kv__label">添加渠道</span>
                        <span class="crm-kv__value">
                          {{ channelLabel((r.fields?.addWay ?? r.addWay)!) }}
                        </span>
                      </div>
                    </div>

                    <div v-if="r.fields?.remark || r.fields?.description" class="follow-card__notes">
                      <div v-if="r.fields?.remark" class="follow-card__note-row">
                        <span class="follow-card__note-label">备注</span>
                        <span>{{ r.fields.remark }}</span>
                      </div>
                      <div v-if="r.fields?.description" class="follow-card__note-row">
                        <span class="follow-card__note-label">说明</span>
                        <span>{{ r.fields.description }}</span>
                      </div>
                    </div>

                    <div v-if="r.fields?.tags?.length" class="follow-card__tags">
                      <span v-for="(tag, i) in r.fields.tags" :key="i" class="crm-chip is-blue">
                        {{ tag }}
                      </span>
                    </div>
                  </article>
                </div>

                <el-button
                  v-if="more"
                  class="load-more-btn"
                  :loading="busy"
                  @click="load(1, detail, true)"
                >
                  更多跟进记录
                </el-button>
              </div>
            </section>
          </div>
        </div>
      </el-drawer>

      <WecomTransferDialog
        v-if="canTransfer"
        v-model="transferDialogVisible"
        :mode="transferDialogMode"
        :selected-rows="transferDialogRows"
        :initial-handover-userid="transferDialogHandoverUid"
        :departed-owners="departedOwners"
        :takeover-accounts="takeoverAccounts"
        :departments="uiMeta.departments"
        :department-tree="departmentTree"
        :default-expanded-department-ids="defaultExpandedDepartmentIds"
        @submitted="onTransferSubmitted"
      />

      <WecomTransferDrawer
        v-if="canTransfer"
        v-model="transferDrawerVisible"
        :initial-batch-id="transferDrawerBatchId"
        @reassign="onReassignItem"
      />

      <WecomBroadcastDialog
        v-if="canBroadcast"
        v-model="broadcastDialogVisible"
        :selected-rows="selectedRows"
        :current-filter="broadcastAudienceFilter"
        @submitted="onBroadcastSubmitted"
      />

      <WecomBroadcastDrawer
        v-if="canBroadcast"
        v-model="broadcastDrawerVisible"
        :initial-batch-id="broadcastDrawerBatchId"
        @deleted-detected="onBroadcastDeletedDetected"
      />

      <WecomGroupInviteDialog
        v-if="canGroup"
        v-model="groupDialogVisible"
        :selected-rows="groupDialogRows"
        @created="onGroupCreated"
      />

      <WecomGroupDrawer v-if="canGroup" v-model="groupDrawerVisible" />
    </template>
  </section>
</template>

<style scoped lang="scss">
@use './crm-directory.scss';

.wecom-dept-field {
  width: 184px;

  > :deep(.el-select) {
    width: 100%;
  }
}

.departed-strip {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 7px 14px;
  background: #f8fafc;
  border-bottom: 1px solid var(--crm-border-soft);

  &__label {
    font-size: 12px;
    font-weight: 600;
    color: var(--crm-ink-muted);
    white-space: nowrap;
  }
}

.departed-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 9px;
  border: 1px solid var(--crm-border);
  border-radius: 999px;
  background: var(--crm-surface);
  color: var(--crm-ink-body);
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;

  small {
    font-size: 11px;
    color: var(--crm-ink-muted);
  }

  strong {
    font-size: 11.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--crm-ink);
  }

  &:hover:not(.is-active) {
    border-color: var(--crm-accent-border);
    color: var(--crm-accent);
  }

  &.is-active {
    border-color: var(--crm-accent);
    background: var(--crm-accent-soft);
    color: var(--crm-accent);

    strong,
    small {
      color: var(--crm-accent);
    }
  }
}

.reconcile-info-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: transparent;
  padding: 2px 6px;
  border-radius: 5px;
  color: var(--crm-accent);
  font-size: 12px;
  cursor: pointer;

  &:hover {
    background: var(--crm-accent-soft);
  }
}

.reconcile-popover {
  font-size: 12.5px;
  line-height: 1.6;
  color: #334155;

  p {
    margin: 0;
  }

  p + p {
    margin-top: 6px;
  }
}

.emp-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;

  &__team {
    font-size: 12px;
    color: #64748b;
  }
}

.wecom-sheet-count {
  font-size: 13px;
  color: var(--crm-ink-muted);

  strong {
    color: var(--crm-ink);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
}

.identity {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  border: 0;
  background: none;
  padding: 0;
  text-align: left;
  cursor: pointer;

  &:hover .identity__name {
    color: var(--crm-accent);
  }

  &__img {
    width: 36px;
    height: 36px;
    border-radius: 9px;
    object-fit: cover;
    flex: none;
    border: 1px solid var(--crm-border-soft);
  }

  &__meta {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  &__name {
    font-size: 13.5px;
    font-weight: 600;
    color: var(--crm-ink);
    line-height: 1.3;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    transition: color 0.15s ease;
  }

  &__id {
    font-size: 11.5px;
    color: var(--crm-ink-muted);
    line-height: 1.3;
  }

  &__hint {
    font-size: 11px;
    color: #b45309;
    line-height: 1.35;
  }
}

.is-danger-val {
  color: var(--crm-danger) !important;
}

.is-danger-tab.is-active {
  color: var(--crm-danger) !important;

  &::after {
    background: var(--crm-danger) !important;
  }

  .crm-underline-tabs__count {
    background: var(--crm-danger-soft);
    color: var(--crm-danger);
  }
}

.wecom-mine-tabs {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.wecom-mine-tab {
  border: 1px solid var(--crm-border);
  background: var(--crm-surface);
  color: var(--crm-ink-muted);
  height: 26px;
  padding: 0 10px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;

  &.is-active {
    border-color: var(--crm-accent);
    background: var(--crm-accent-soft);
    color: var(--crm-accent);
    font-weight: 600;
  }

  &.is-danger-tab.is-active {
    border-color: #fca5a5;
    background: var(--crm-danger-soft);
    color: var(--crm-danger);
  }
}

.lost-toolbar-hint {
  font-size: 12px;
  color: #b91c1c;
}

.is-lost-time {
  color: #b91c1c;
  font-weight: 500;
}

.crm-chip.is-danger {
  background: #fef2f2;
  color: #b91c1c;
}

.follow-stack,
.channel-stack {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.follow-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;

  &__name {
    font-size: 13px;
    font-weight: 500;
    color: var(--crm-ink);
  }
}

.follow-stack__more {
  font-size: 11.5px;
  color: var(--crm-ink-muted);
}

.channel-line {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.note-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;

  &__remark {
    font-size: 12.5px;
    color: var(--crm-ink-body);
    line-height: 1.4;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
  }

  &__more {
    font-size: 11.5px;
    color: var(--crm-ink-muted);
    font-variant-numeric: tabular-nums;
  }
}

.link-cell {
  display: flex;
  flex-direction: column;
  gap: 5px;

  &__top {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__contact {
    font-size: 13px;
    font-weight: 600;
    color: var(--crm-ink);
  }

  &__stores {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  &__store {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    font-size: 12px;
    color: var(--crm-ink-muted);
  }

  &__store-btn {
    padding: 0;
    height: auto;
    font-size: 12.5px;
  }
}

.detail-avatar-img {
  width: 46px;
  height: 46px;
  border-radius: 12px;
  object-fit: cover;
  flex: none;
  border: 1px solid var(--crm-border);
}

.detail-id-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
  margin-top: 8px;
  padding: 6px 10px;
  border-radius: 7px;
  background: var(--crm-surface-subtle);
  border: 1px solid var(--crm-border-soft);

  &__label {
    font-size: 11.5px;
    color: var(--crm-ink-muted);
  }

  &__code {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--crm-ink);
    overflow-wrap: anywhere;
  }

  &__msg {
    font-size: 12px;
    color: var(--crm-emerald);
  }
}

.link-detail-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.detail-stores {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}

.detail-store-item {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 7px;
  background: var(--crm-surface-subtle);
  border: 1px solid var(--crm-border-soft);
}

.detail-hint {
  margin: 0;
  font-size: 12px;
  color: var(--crm-ink-muted);
}

.follow-timeline {
  gap: 14px;
}

.follow-card {
  padding: 12px 14px;
  border-radius: 9px;
  border: 1px solid var(--crm-border);
  background: var(--crm-surface);

  > .crm-timeline__dot {
    top: 17px;
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__who {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;

    strong {
      font-size: 13.5px;
      color: var(--crm-ink);
    }
  }

  &__time {
    margin-top: 4px;
  }

  &__meta {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--crm-border-soft);
  }

  &__notes {
    margin-top: 10px;
    padding: 8px 10px;
    border-radius: 7px;
    background: var(--crm-surface-subtle);
    border: 1px solid var(--crm-border-soft);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__note-row {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 12.5px;
    line-height: 1.5;
    color: var(--crm-ink-body);
    overflow-wrap: anywhere;
  }

  &__note-label {
    flex: 0 0 auto;
    font-size: 11.5px;
    font-weight: 600;
    color: var(--crm-ink-muted);
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 10px;
  }
}

.load-more-btn {
  width: 100%;
  margin-top: 12px;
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
