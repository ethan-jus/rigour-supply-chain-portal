<template>
  <main class="contacts">
    <div class="heading">
      <div>
        <a href="#/supply-chain/bi">‹ 返回经营总览</a>
        <h1>建联门店维护</h1>
      </div>
      <div class="day">
        <button :disabled="busy" @click="move(-1)">前一天</button>
        <input
          type="date"
          aria-label="填报日期"
          :value="day"
          :max="today()"
          min="1001-01-01"
          :disabled="busy"
          @change="changeDay"
        />
        <button :disabled="busy || day >= today()" @click="move(1)">后一天</button>
      </div>
    </div>
    <p>
      按城市填写当天首次建联的门店数。同一家门店仅计一次，请勿填月累计。未报留空，确认无新增填 0。
    </p>
    <div class="bar">
      <div>
        <strong>{{ total }} 家</strong>　已填 {{ filled }} / {{ rows.length }} 城市
        <span v-if="updated">　上次保存 {{ displayDateTime(updated) }}</span>
      </div>
      <div class="actions">
        <button :disabled="busy" @click="reload">重新读取</button>
        <button class="primary" :disabled="busy || !dirty || invalid" @click="save">
          保存当日数据
        </button>
      </div>
    </div>
    <div class="notice" :class="{ error: failed }" role="status">
      {{
        busy
          ? '处理中…'
          : message ||
            (invalid
              ? '请输入 0 至 999999 之间的整数'
              : dirty
                ? '修改尚未保存'
                : '可从表格复制一列数字，在对应的起始城市粘贴。')
      }}
    </div>
    <div class="groups">
      <section v-for="group in groups" :key="group.area">
        <h2>
          {{ group.area }} <span>{{ group.sum }} 家</span>
        </h2>
        <label v-for="row in group.items" :key="row.city">
          {{ row.city }}
          <input
            type="text"
            :aria-label="row.city"
            inputmode="numeric"
            autocomplete="off"
            :aria-invalid="!valid(row.value)"
            :disabled="busy"
            v-model.trim="row.value"
            placeholder="—"
            @input="resetMessage"
            @paste="paste($event, row)"
          />
        </label>
      </section>
    </div>
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { feedbackDialog } from '@/utils/feedback'
import { apiClient } from '@/api/core/client'
import { businessDate, displayDateTime } from '@/utils/business-date'

interface Report {
  day: string
  revision: number
  updatedAt: string | null
  cities: { area: string; city: string; count: number | null }[]
}
interface Row {
  area: string
  city: string
  value: string
}
const endpoint = '/analytics/supply/dashboard/regional-contacts'
const today = () => businessDate(new Date())
const day = ref(today())
const revision = ref(0)
const updated = ref<string | null>(null)
const rows = ref<Row[]>([])
const busy = ref(false)
const failed = ref(false)
const message = ref('')
const original = ref('[]')
const valid = (value: string) => /^\d{0,6}$/.test(value)
const signature = computed(() => JSON.stringify(rows.value.map((r) => r.value)))
const dirty = computed(() => original.value !== signature.value)
const invalid = computed(() => rows.value.some((r) => !valid(r.value)))
const filled = computed(() => rows.value.filter((r) => r.value !== '' && valid(r.value)).length)
const sum = (list: Row[]) => list.reduce((n, r) => n + (valid(r.value) ? Number(r.value) : 0), 0)
const total = computed(() => sum(rows.value))
const groups = computed(() =>
  Array.from(new Set(rows.value.map((r) => r.area)), (area) => {
    const items = rows.value.filter((r) => r.area === area)
    return { area, items, sum: sum(items) }
  }),
)
function resetMessage() {
  message.value = ''
  failed.value = false
}
function error(text: string) {
  message.value = text
  failed.value = true
}
async function confirmChange(message: string) {
  return feedbackDialog.confirm(message, '建联门店维护', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    type: 'warning',
  }).then(
    () => true,
    () => false,
  )
}
async function paste(event: ClipboardEvent, row: Row) {
  const text = event.clipboardData?.getData('text/plain')
  if (!text || !/[\n\r\t]/.test(text)) return
  event.preventDefault()
  const cells = text
    .replace(/\r\n?/g, '\n')
    .replace(/\n$/, '')
    .split('\n')
    .map((v) => v.trim())
  const offset = rows.value.indexOf(row)
  if (
    text.includes('\t') ||
    cells.some((v) => !valid(v)) ||
    offset + cells.length > rows.value.length
  ) {
    error('请核对粘贴范围，仅支持一列非负整数或空行。')
    return
  }
  const targets =
    offset === 0 && cells.length === 26 && rows.value.length === 28
      ? rows.value.filter((r) => !['唐山', '邯郸'].includes(r.city))
      : rows.value.slice(offset)
  if (
    cells.length > 1 &&
    !(await confirmChange(
      '将按顺序填入 ' +
        targets[0].city +
        ' 至 ' +
        targets[cells.length - 1].city +
        ' 共 ' +
        cells.length +
        ' 行' +
        (targets.length === 26 && cells.length === 26 && offset === 0
          ? '（沿用原表顺序，跳过唐山、邯郸）'
          : '') +
        '。保存前请核对城市顺序。',
    ))
  )
    return
  cells.forEach((value, i) => {
    targets[i].value = value
  })
  resetMessage()
}
async function canLeave() {
  return !busy.value && (!dirty.value || (await confirmChange('当前修改尚未保存，确定放弃吗？')))
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onBeforeRouteLeave(canLeave)
onBeforeRouteUpdate(canLeave)
onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void load(day.value)
})
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))
async function load(date: string) {
  busy.value = true
  resetMessage()
  try {
    const data = await apiClient.get<Report>(endpoint, {
      params: { day: date },
      cacheBypass: true,
      errorFeedback: 'inline',
    })
    if (data.day !== date || !Array.isArray(data.cities)) throw new Error()
    day.value = date
    revision.value = data.revision
    updated.value = data.updatedAt
    rows.value = data.cities.map((c) => ({
      area: c.area,
      city: c.city,
      value: String(c.count ?? ''),
    }))
    original.value = signature.value
  } catch {
    error('未能读取填报记录，请确认拥有全局经营管理权限并重试。')
  } finally {
    busy.value = false
  }
}
async function reload() {
  if (await canLeave()) void load(day.value)
}
async function move(offset: number) {
  const next = new Date(Date.parse(day.value) + offset * 86400000).toISOString().slice(0, 10)
  if (next >= '1001-01-01' && next <= today() && (await canLeave())) void load(next)
}
async function changeDay(event: Event) {
  const input = event.target as HTMLInputElement
  const next = input.value
  input.value = day.value
  if (next && next !== day.value && next >= '1001-01-01' && next <= today() && (await canLeave()))
    void load(next)
}
async function save() {
  if (busy.value || !dirty.value || invalid.value) return
  const previous = JSON.parse(original.value) as string[]
  const removed = rows.value.filter((r, i) => previous[i] && !r.value)
  if (
    removed.length &&
    !(await confirmChange(
      '将清空以下城市当天的已报数据，确认保存吗？' + removed.map((r) => r.city).join('、'),
    ))
  )
    return
  const counts = Object.fromEntries(
    rows.value.filter((r) => r.value !== '').map((r) => [r.city, Number(r.value)]),
  )
  busy.value = true
  resetMessage()
  try {
    const ok = await apiClient.post<boolean>(
      endpoint,
      { day: day.value, revision: revision.value, counts },
      { errorFeedback: 'inline' },
    )
    if (!ok) {
      error('记录已被更新或输入无效。请保留修改，重新读取后核对。')
      return
    }
    revision.value++
    original.value = signature.value
    updated.value = null
    message.value = '已保存，大屏将在下一次刷新时更新。'
  } catch {
    error('保存结果未确认，请重新读取并核对。')
  } finally {
    busy.value = false
  }
}
</script>
<style scoped>
.contacts {
  max-width: 1460px;
  margin: auto;
  padding: 24px;
  color: var(--el-text-color-primary);
  font-size: 14px;
}
.heading,
.day,
.bar,
.actions,
label,
h2 {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.heading,
.bar {
  flex-wrap: wrap;
}
a {
  color: var(--el-color-primary);
  text-decoration: none;
}
h1 {
  font-size: 25px;
  margin: 10px 0 0;
}
p,
.bar span {
  color: var(--el-text-color-regular);
  line-height: 1.7;
}
.bar,
section {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 12px;
  padding: 16px;
}
strong {
  font-size: 20px;
  color: var(--el-color-primary);
}
button,
input {
  border: 1px solid var(--el-border-color);
  background: var(--el-bg-color);
  color: inherit;
  padding: 8px 10px;
  font: inherit;
  border-radius: 6px;
  min-height: 36px;
  box-sizing: border-box;
}
button {
  cursor: pointer;
}
button:hover,
input:focus {
  border-color: var(--el-color-primary);
}
button.primary {
  color: white;
  background: var(--el-color-primary);
  border-color: transparent;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.notice {
  margin: 14px 0;
  color: var(--el-color-primary);
  min-height: 22px;
}
.notice.error,
input[aria-invalid='true'] {
  color: var(--el-color-danger);
  border-color: var(--el-color-danger);
}
.groups {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(192px, 100%), 1fr));
  align-items: start;
  gap: 12px;
}
h2 {
  font-size: 16px;
  margin: 0 0 12px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  padding-bottom: 12px;
}
h2 span {
  color: var(--el-color-primary);
  font-size: 14px;
}
label {
  min-height: 46px;
}
label input {
  width: 82px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 640px) {
  .contacts {
    padding: 10px;
  }
  .day {
    gap: 4px;
  }
  .day button {
    padding: 6px;
  }
}
</style>
