<template>
  <main class="reach">
    <header>
      <div><a href="#/supply-chain/bi">经营总览</a> / 企微客户统计</div>
      <div class="actions">
        <template v-if="!editing">
          <el-button :disabled="busy" @click="month">本月</el-button>
          <el-button :disabled="busy" @click="all">累计</el-button>
          <input
            type="date"
            aria-label="起始日期"
            v-model="from"
            :max="to"
            :disabled="busy"
            @change="load"
          />
          至
          <input
            type="date"
            aria-label="结束日期"
            v-model="to"
            :min="from"
            :max="today()"
            :disabled="busy"
            @change="load"
          />
          <el-button :disabled="busy" @click="load">刷新</el-button>
        </template>
        <el-button v-if="data && writable && !editing" type="primary" @click="edit"
          >设置经营大区</el-button
        >
      </div>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-if="busy" role="status">正在核对组织和企微数据…</p>
    <template v-if="data">
      <p v-if="data.directory.unmatched.length" role="alert">
        以下销售部门无法对应行政城市，请核对部门名称和已发布的区划目录。{{
          data.directory.unmatched.join('、')
        }}
      </p>
      <form v-if="editing" @submit.prevent="save">
        <h2>五个经营大区</h2>
        <label>导入分组 <input type="file" accept=".json" @change="importPlan" /></label>
        <p v-if="hint" role="status">{{ hint }}</p>
        <p v-if="conflicts.length" role="alert">
          以下城市须与父部门同组。{{ conflicts.join('、') }}
        </p>
        <p>仅调整经营大屏和企微统计分组。每个开通城市归入一个大区，负责人姓名将在配对大屏展示。</p>
        <div class="group edit" v-for="(g, i) in draft" :key="i">
          <el-input
            v-model="g.name"
            :aria-label="'大区名称' + (i + 1)"
            maxlength="8"
            placeholder="经营大区名称"
          />
          <el-input
            v-model="g.leader"
            maxlength="12"
            placeholder="负责人，可用顿号分隔"
            :aria-label="'负责人' + (i + 1)"
          />
          <el-select
            v-model="g.cities"
            multiple
            filterable
            placeholder="选择已开通城市"
            :aria-label="'所管城市' + (i + 1)"
          >
            <el-option
              v-for="(name, code) in data.directory.cities"
              :key="code"
              :value="String(code)"
              :label="name"
              :disabled="!g.cities.includes(String(code)) && used.has(String(code))"
            />
          </el-select>
        </div>
        <p>已归组 {{ used.size }} / {{ Object.keys(data.directory.cities).length }} 个城市</p>
        <p v-if="pending.length">合并部门的城市在同一战区时，可留空按部门汇总，不拆分到单城。</p>
        <div class="group" v-for="m in pending" :key="m.id">
          <span>{{ m.name }} · {{ m.department }}</span>
          <el-select
            v-model="assignments[m.id]"
            :placeholder="sameGroup(m) ? '按合并部门汇总' : '确认归属城市'"
            :clearable="sameGroup(m)"
            :aria-label="m.name + '的城市'"
          >
            <el-option
              v-for="code in m.options"
              :key="code"
              :value="code"
              :label="data.directory.cities[code]"
            />
          </el-select>
        </div>
        <el-button :disabled="busy" @click="editing = false">取消</el-button>
        <el-button type="primary" native-type="submit" :disabled="busy || !valid"
          >保存分组</el-button
        >
      </form>
      <template v-else-if="data.configured">
        <section class="summary">
          <div>
            <h2>全国销售企微客户</h2>
            <strong>{{ format(data.counts.national) }}</strong>
          </div>
          <div v-if="data.counts.stores">
            <h2>全国建联门店</h2>
            <strong>{{ formatStores(data.counts.stores?.national) }}</strong>
          </div>
          <div>
            <p>
              按添加时间去重 · {{ from || '首次添加' }} 至 {{ to }} · 已同步
              {{ Object.keys(data.counts.sales).length }} / {{ data.directory.members.length }} 人
            </p>
            <p v-if="data.counts.stores">
              人数按期内添加去重。建联门店按当前有效关联取历史首次企微添加时间，同店多人只算一家，再次添加不计新增。
            </p>
            <p v-else>
              仅统计已匹配在岗销售当前可见的客户，按 HR 部门归属。同一客户在每个范围内只算一次。
              <template v-if="data.reconciliation">
                企业累计去重 {{ data.reconciliation.enterprise }} 人，其中在岗销售覆盖 {{ data.reconciliation.sales }} 人，
                其他账号净增 {{ data.reconciliation.otherNet }} 人，离职待分配净增 {{ data.reconciliation.pendingNet }} 人。
              </template>
              <template v-else>企微后台的企业全部客户数还包括重复跟进、其他账号和离职待继承的客户关系。</template>
            </p>
            <p
              v-if="
                data.counts.national != null &&
                Object.keys(data.counts.sales).length < data.directory.members.length
              "
              role="status"
            >
              以下销售待核，未计入统计和排名。{{ missingSales.join('、') }}。
            </p>
            <p v-if="data.counts.stores?.unlinkedCustomers" role="status">
              {{ data.counts.stores.unlinkedCustomers }} 位客户尚未关联有效门店，未计入建联门店。
            </p>
            <p v-if="data.quality?.ordersIncomplete" role="status">
              部分订货编码或区域待核对，合作门店仅计已归属的订货编码。
            </p>
            <p v-if="data.quality?.paymentsIncomplete" role="status">
              部分回款区域待核对，未归属回款不参与五区对比。
            </p>
            <p>大屏 TOP 1 只比较已归属五区的数据，累计也参与排名。并列第一同时标注。</p>
            <small v-if="data.quality?.syncedAt">
              经营数据更新于 {{ time(data.quality.syncedAt)
              }}{{ data.counts.observedAt ? ' · ' : '' }}
            </small>
            <small v-if="data.counts.observedAt"
              >企微核对 {{ time(data.counts.observedAt) }}（北京时间）</small
            >
          </div>
        </section>
        <p v-if="data.counts.national == null" role="status">
          企微授权或同步尚未完整覆盖。缺少数据的范围显示待同步，已核实的零人会显示 0 人。
        </p>
        <div class="cards">
          <section v-for="(g, i) in data.plan.groups" :key="g.name">
            <h3>{{ g.name }}</h3>
            <span>负责人 · {{ g.leader }}</span>
            <strong>{{ summary('groups', i) }}</strong>
            <div class="dept" v-for="dep in parents(g)" :key="dep">
              {{ data.directory.departments[dep] }}（含下级）
              <b>{{ summary('departments', dep) }}</b>
            </div>
            <details v-for="dep in combinedDepts(g)" :key="'dept:' + dep">
              <summary>
                {{ data.directory.departments[dep] }}（未拆分）
                <b>{{ summary('cities', 'dept:' + dep) }}</b>
              </summary>
              <div
                v-for="m in combined.filter((m) => m.departmentId === dep)"
                :key="m.id"
                class="seller"
              >
                <span>{{ m.name }}</span
                ><span>{{ summary('sales', m.id) }}</span>
              </div>
            </details>
            <details v-for="code in g.cities" :key="code">
              <summary>
                {{ data.directory.cities[code] }}
                <b>{{ combinedCities.has(code) ? '合并统计' : summary('cities', code) }}</b>
              </summary>
              <div v-for="m in members(code)" :key="m.id" class="seller">
                <span>{{ m.name }}</span
                ><span>{{ summary('sales', m.id) }}</span>
              </div>
              <small v-if="!members(code).length && !combinedCities.has(code)">暂无在岗销售</small>
            </details>
          </section>
        </div>
        <p>展开城市查看各销售的去重人数。大屏仅展示大区对比和负责人。</p>
      </template>
      <section v-else>
        <h2>等待确认经营大区</h2>
        <p>
          请核对五组负责人和城市归属。系统已识别
          {{ Object.keys(data.directory.cities).length }} 个开通城市。
        </p>
      </section>
    </template>
  </main>
</template>
<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { apiClient } from '@/api/core/client'
import { businessDate } from '@/utils/business-date'
import { useAuthStore } from '@/stores/auth'

interface Group {
  name: string
  leader: string
  cities: string[]
}
interface Member {
  id: string
  name: string
  path: string[]
  departmentId: string
  department: string
  city: string | null
  options: string[]
}
interface Report {
  reconciliation?: Record<string, number>
  quality?: {
    syncedAt: string | null
    ordersIncomplete: boolean
    paymentsIncomplete: boolean
  } | null
  configured: boolean
  plan: { revision: number; groups: Group[]; assignments: Record<string, string> }
  directory: {
    cities: Record<string, string>
    parents: Record<string, string>
    parentDepartments: Record<string, string[]>
    departments: Record<string, string>
    members: Member[]
    unmatched: string[]
  }
  counts: {
    stores?: {
      firstOnly?: boolean
      national: number | null
      unlinkedCustomers: number | null
      sales: Record<string, number>
      cities: Record<string, number>
      departments: Record<string, number>
      groups: Record<string, number>
    } | null
    national: number | null
    observedAt: number | null
    sales: Record<string, number>
    cities: Record<string, number>
    departments: Record<string, number>
    groups: Record<string, number>
  }
}
const today = () => businessDate(new Date())
const from = ref(today().slice(0, 7) + '-01'),
  to = ref(today()),
  hint = ref('')
function month() {
  from.value = today().slice(0, 7) + '-01'
  to.value = today()
  void load()
}
function all() {
  from.value = ''
  to.value = today()
  void load()
}
function parents(group: Group) {
  return Object.entries(data.value!.directory.parentDepartments)
    .filter(([, codes]) => codes.length && codes.every((code) => group.cities.includes(code)))
    .map(([id]) => id)
}
const conflicts = computed(() =>
  draft.value.flatMap((g) =>
    g.cities
      .filter((code) => {
        const parent = data.value?.directory.parents[code]
        return parent && !g.cities.includes(parent)
      })
      .map((code) => data.value!.directory.cities[code]),
  ),
)
async function importPlan(event: Event) {
  const field = event.target as HTMLInputElement
  const file = field.files?.[0]
  if (!file || !data.value) return
  const { cities, parents } = data.value.directory
  try {
    if (file.size > 65536) throw new Error()
    const rows: Group[] = JSON.parse(await file.text())
    if (
      !Array.isArray(rows) ||
      rows.length !== 5 ||
      rows.some(
        (g) =>
          typeof g.name !== 'string' ||
          typeof g.leader !== 'string' ||
          !Array.isArray(g.cities) ||
          g.cities.some((c) => typeof c !== 'string'),
      )
    )
      throw new Error()
    const missing = rows.flatMap((g) => g.cities).filter((c) => !Object.values(cities).includes(c))
    const inherited: string[] = []
    const assigned = new Map<string, Group>()
    const next = rows.map((g) => ({
      name: g.name,
      leader: g.leader,
      cities: Object.keys(cities).filter((code) => g.cities.includes(cities[code])),
    }))
    for (const group of next)
      for (const code of group.cities) {
        if (assigned.has(code)) {
          hint.value = cities[code] + ' 出现在多个经营大区，请修正后重新导入。'
          return
        }
        assigned.set(code, group)
      }
    let changed = true
    while (changed) {
      changed = false
      for (const [child, parent] of Object.entries(parents)) {
        const group = assigned.get(parent)
        if (!group || assigned.has(child)) continue
        group.cities.push(child)
        assigned.set(child, group)
        inherited.push(cities[child])
        changed = true
      }
    }
    draft.value = next
    hint.value = [
      missing.length ? '暂未开通 · ' + missing.join('、') : '',
      inherited.length ? '随父部门纳入 · ' + inherited.join('、') : '',
      '请核对后保存',
    ]
      .filter(Boolean)
      .join(' / ')
  } catch {
    hint.value = '文件格式不正确，请选择五组经营大区配置。'
  } finally {
    field.value = ''
  }
}
const endpoint = '/analytics/supply/dashboard/regional-reach'
const auth = useAuthStore()
const writable = computed(() => auth.hasPermission('analytics:refresh:write'))
const data = ref<Report>()
function time(value: number | string) {
  return new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
}
const missingSales = computed(() => {
  const report = data.value
  if (!report) return []
  return report.directory.members
    .filter((member) => !Object.hasOwn(report.counts.sales, member.id))
    .map((member) => member.name + '（' + member.department + '）')
})
const busy = ref(false),
  editing = ref(false),
  error = ref('')
const draft = ref<Group[]>([]),
  assignments = ref<Record<string, string>>({})
const format = (n?: number | null) => (n == null ? '待同步' : n.toLocaleString('zh-CN') + ' 人')
const formatStores = (n?: number | null) =>
  n == null ? '待同步' : n.toLocaleString('zh-CN') + ' 家'
function summary(level: 'cities' | 'groups' | 'departments' | 'sales', key: string | number) {
  const counts = data.value!.counts
  const people = counts[level][key]
  const stores = counts.stores?.[level][key]
  return people == null || stores == null
    ? format(people)
    : format(people) + ' · ' + formatStores(stores)
}
function members(code: string) {
  const report = data.value!
  return report.directory.members.filter((m) => (m.city ?? report.plan.assignments[m.id]) === code)
}
const pending = computed(() => data.value?.directory.members.filter((m) => !m.city) ?? [])
const combined = computed(() => pending.value.filter((m) => !data.value!.plan.assignments[m.id]))
const combinedCities = computed(() => new Set(combined.value.flatMap((m) => m.options)))
function combinedDepts(g: Group) {
  return [
    ...new Set(
      combined.value
        .filter((m) => m.options.every((c) => g.cities.includes(c)))
        .map((m) => m.departmentId),
    ),
  ]
}
function sameGroup(m: Member) {
  return (
    m.options.length > 1 && draft.value.some((g) => m.options.every((c) => g.cities.includes(c)))
  )
}
const used = computed(() => new Set(draft.value.flatMap((g) => g.cities)))
const valid = computed(
  () =>
    data.value &&
    !data.value.directory.unmatched.length &&
    !conflicts.value.length &&
    draft.value.flatMap((g) => g.cities).length === used.value.size &&
    draft.value.every((g) => g.leader.trim() && g.leader.length <= 12 && g.name.length <= 8) &&
    draft.value.every((g) => g.name.trim() && g.leader && g.cities.length) &&
    new Set(draft.value.map((g) => g.name.trim())).size === 5 &&
    used.value.size === Object.keys(data.value.directory.cities).length &&
    pending.value.every(
      (m) =>
        m.options.includes(assignments.value[m.id]) || (!assignments.value[m.id] && sameGroup(m)),
    ),
)
function edit() {
  hint.value = ''
  const { plan, directory } = data.value!
  draft.value = Array.from({ length: 5 }, (_, i) => {
    const g = plan.groups[i]
    return {
      name: g?.name ?? '',
      leader: g?.leader ?? '',
      cities: g?.cities.filter((c) => directory.cities[c]) ?? [],
    }
  })
  assignments.value = Object.fromEntries(
    pending.value
      .filter((m) => m.options.includes(plan.assignments[m.id]))
      .map((m) => [m.id, plan.assignments[m.id]]),
  )
  editing.value = true
}
async function load() {
  if (busy.value || editing.value) return
  busy.value = true
  error.value = ''
  try {
    if (!to.value || to.value > today() || from.value > to.value) {
      error.value = '请选择有效的起止日期'
      data.value = undefined
      return
    }
    const report = await apiClient.get<Report>(endpoint, {
      params: { from: from.value || undefined, to: to.value },
      errorFeedback: 'inline',
    })
    if (!report.counts.stores?.firstOnly) report.counts.stores = null
    data.value = report
  } catch {
    data.value = undefined
    error.value = '企微统计暂不可用，请确认具备全国经营数据权限，或稍后刷新。'
  } finally {
    busy.value = false
  }
}
async function save() {
  if (!valid.value || busy.value || !writable.value) return
  busy.value = true
  error.value = ''
  try {
    const saved = await apiClient.post<boolean>(
      endpoint,
      {
        revision: data.value!.plan.revision,
        groups: draft.value.map((g) => ({ ...g, leader: g.leader.trim(), name: g.name.trim() })),
        assignments: Object.fromEntries(
          Object.entries(assignments.value).filter(([, code]) => !!code),
        ),
      },
      { errorFeedback: 'inline' },
    )
    if (!saved) {
      error.value = '分组或组织已变化，请取消后刷新核对。'
      return
    }
    editing.value = false
  } catch {
    error.value = '分组未能保存，请检查权限或稍后重试。'
    return
  } finally {
    busy.value = false
  }
  await load()
}
let timer: number
onMounted(() => {
  void load()
  timer = window.setInterval(() => void load(), 30000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>
<style scoped>
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.actions input {
  border: 1px solid #d8dce5;
  color: inherit;
  padding: 6px;
  border-radius: 4px;
}
.dept {
  background: #edf4ff;
  padding: 6px;
  margin: 6px 0;
  font-size: 13px;
}
.dept {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.reach {
  max-width: 1600px;
  margin: auto;
  padding: 20px;
  color: #28364b;
  line-height: 1.6;
}
header,
.group,
.summary,
.seller {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
a {
  color: #2156cf;
  text-decoration: none;
}
h2,
h3 {
  margin: 0;
  font-size: 18px;
}
p,
small,
.cards span {
  color: #657186;
  font-size: 14px;
}
p[role] {
  color: #945415;
}
form,
section {
  padding: 20px;
  background: white;
  border: 1px solid #e1e6ef;
  border-radius: 10px;
  margin-top: 16px;
}
.summary {
  justify-content: flex-start;
  gap: 6%;
  background: linear-gradient(105deg, #f0f7ff, white);
}
.summary p {
  margin: 4px 0;
}
strong {
  display: block;
  margin: 8px 0;
  color: #184bba;
  font-size: 24px;
  font-variant-numeric: tabular-nums;
}
.summary strong {
  font-size: 32px;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
  gap: 12px;
}
details {
  border-top: 1px solid #eef1f6;
  padding: 10px 0;
}
summary {
  cursor: pointer;
  font-size: 14px;
}
summary b {
  float: right;
}
.seller {
  margin: 6px 0 0 14px;
}
.group {
  margin: 14px 0;
  justify-content: flex-start;
}
.group .el-select {
  max-width: 240px;
}
.edit {
  display: grid;
  grid-template-columns: 1fr 1.4fr 4fr;
}
.edit .el-select {
  max-width: none;
}
@media (max-width: 780px) {
  header,
  .summary,
  .group {
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
}
</style>
