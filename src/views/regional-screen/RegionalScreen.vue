<template>
  <main class="stage" @keydown="keys" @dblclick.self="fullscreen" @contextmenu.prevent>
    <div class="stage-bg" aria-hidden="true"></div>
    <div class="stage-vignette" aria-hidden="true"></div>

    <header class="top-bar">
      <button class="brand" aria-label="切换全屏" title="切换全屏（F）" @click="fullscreen">
        <i class="wordmark" role="img" aria-label="RIGOUR 瑞盖传媒"></i>
        <span class="brand-sep" aria-hidden="true"></span>
        <span class="brand-meta">
          <span class="brand-cn">瑞盖供应链</span>
          <small class="brand-en">RIGOUR SUPPLY CHAIN</small>
        </span>
      </button>

      <nav v-if="display" class="time-dock" aria-label="统计时间">
        <button
          v-for="(name, key) of presetPeriods"
          :key="key"
          class="period-btn"
          :aria-pressed="current.period === key"
          @click="choose(key)"
        >
          {{ name }}
        </button>
        <span class="dock-sep" aria-hidden="true"></span>
        <button
          class="range range-btn"
          :aria-pressed="current.period === 'custom'"
          aria-label="选择起止日期"
          title="点击自定义统计日期区间"
          @click="choose('custom')"
        >
          <Calendar /><span>{{ formatRange(display) }}</span>
        </button>
      </nav>
    </header>

    <section class="hero-crown">
      <h1>五大区域经营对比</h1>
      <div v-if="display" class="region-owners" role="list" aria-label="战区负责人">
        <span
          v-for="(c, i) in display.captions"
          :key="c.name"
          role="listitem"
          :title="c.name + ' · ' + c.leader + ' · ' + c.cities.join('、')"
        >
          <b>{{ labels[i]?.name }}</b> {{ c.leader }}
        </span>
      </div>
    </section>

    <section v-if="display" class="plots stages-grid">
      <ColumnChart
        v-for="(metric, i) in metrics"
        :key="metric.title"
        :title="metric.title"
        :captions="labels"
        :subtitle="metric.subtitle"
        :store-coverage="
          i === 0 ? display.peopleCoverage : i === 1 ? display.orderCoverage : undefined
        "
        :unreported="
          i === 1 && display.orderCoverage === 'UNLINKED'
            ? '订货编码或区域待核对'
            : i !== 0
              ? ''
              : !display.observedAt
                ? '等待企微完整同步'
                : ''
        "
        :unit="metric.unit"
        :palette="metric.palette"
        :values="display.heights[i]"
        :leaders="leaders[i] ?? []"
        :axis-max="display.axisMax?.[i]"
        :axis-step="display.axisStep?.[i]"
      />
    </section>

    <div v-else class="connection">
      <template v-if="pairCode">
        <h2>绑定展示设备</h2>
        <strong ref="codeText" @contextmenu.stop @copy="copySelection">{{
          pairCode.match(/.{1,4}/g)?.join(' ')
        }}</strong>
        <p>请在经营总览的「大屏设备」中输入配对码</p>
        <button type="button" aria-live="polite" @click="copyPairCode">
          {{ copyHint || '复制配对码' }}
        </button>
      </template>
      <template v-else>
        <h2>{{ pending }}</h2>
        <button v-if="!busy" @click="load(current)">重新连接</button>
      </template>
    </div>

    <footer v-if="display" class="bottom-strip">
      <div class="bottom-legend" aria-hidden="true">
        <span
          v-for="metric in metrics"
          :key="metric.title"
          class="legend-item"
          :style="{ '--sw': metric.swatch }"
        >
          <i class="legend-swatch"></i>{{ metric.title }}
        </span>
      </div>
      <div v-if="leaders.some((row) => row.length)" class="bottom-center" aria-hidden="true">
        <span class="top1-chip">TOP 1</span>
        <span>各指标领先经营区</span>
      </div>
      <div
        class="status bottom-status"
        role="status"
        :class="{ warning: notice || display.partial }"
      >
        <span class="dot" aria-hidden="true"></span>
        <span>{{ status }}</span>
      </div>
    </footer>

    <DateRange v-if="calendar && display" :dates="display" @cancel="close" @apply="apply" />
  </main>
</template>

<script setup lang="ts">
import { computed, watch, onMounted, onBeforeUnmount, ref, shallowRef, nextTick } from 'vue'
import { Calendar } from '@element-plus/icons-vue'
import ColumnChart, { type ChartPalette } from './ColumnChart.vue'
import DateRange from './DateRange.vue'
import {
  formatRange,
  presetPeriods,
  syncTime,
  type DisplayData,
  type Reader,
  type Selection,
  type Period,
  type WindowDates,
} from './screen'

const props = defineProps<{ read: Reader; example: boolean }>()

const metrics: {
  title: string
  subtitle: string
  unit: string
  swatch: string
  palette: ChartPalette
}[] = [
  {
    title: '企微客户',
    subtitle: 'WECOM CUSTOMERS',
    unit: '人',
    swatch: '#82e8c4',
    palette: {
      accentBright: '#9ef8d8',
      accentMid: 'rgba(82, 212, 168, 0.78)',
      spotGlow: 'rgba(82, 216, 174, 0.14)',
      badgeBorder: 'rgba(138, 240, 206, 0.44)',
      lit: [
        { offset: 0, color: 'rgba(176, 252, 224, 0.98)' },
        { offset: 0.42, color: 'rgba(76, 206, 168, 0.9)' },
        { offset: 1, color: 'rgba(20, 92, 74, 0.62)' },
      ],
      shade: [
        { offset: 0, color: 'rgba(104, 212, 178, 0.94)' },
        { offset: 0.45, color: 'rgba(38, 134, 108, 0.84)' },
        { offset: 1, color: 'rgba(12, 54, 42, 0.54)' },
      ],
      peakAura: 'rgba(116, 238, 198, 0.24)',
      cap: '#f2fffa',
      capGlow: 'rgba(116, 238, 198, 0.92)',
      louver: 'rgba(236, 255, 248, 0.14)',
      reflect: 'rgba(84, 206, 168, 0.28)',
    },
  },
  {
    title: '合作门店',
    subtitle: 'ACTIVE STORES',
    unit: '家',
    swatch: '#88d6fa',
    palette: {
      accentBright: '#a8e4ff',
      accentMid: 'rgba(88, 192, 242, 0.78)',
      spotGlow: 'rgba(88, 192, 242, 0.14)',
      badgeBorder: 'rgba(146, 222, 255, 0.44)',
      lit: [
        { offset: 0, color: 'rgba(184, 240, 255, 0.98)' },
        { offset: 0.42, color: 'rgba(84, 188, 236, 0.9)' },
        { offset: 1, color: 'rgba(22, 82, 124, 0.62)' },
      ],
      shade: [
        { offset: 0, color: 'rgba(108, 198, 242, 0.94)' },
        { offset: 0.45, color: 'rgba(42, 124, 174, 0.84)' },
        { offset: 1, color: 'rgba(14, 50, 78, 0.54)' },
      ],
      peakAura: 'rgba(126, 214, 252, 0.24)',
      cap: '#f5fcff',
      capGlow: 'rgba(126, 214, 252, 0.92)',
      louver: 'rgba(236, 250, 255, 0.14)',
      reflect: 'rgba(92, 190, 236, 0.28)',
    },
  },
  {
    title: '销售额',
    subtitle: 'SALES REVENUE',
    unit: '万元',
    swatch: '#f8d27c',
    palette: {
      accentBright: '#ffe8a8',
      accentMid: 'rgba(242, 194, 96, 0.82)',
      spotGlow: 'rgba(244, 196, 94, 0.15)',
      badgeBorder: 'rgba(254, 226, 150, 0.48)',
      lit: [
        { offset: 0, color: 'rgba(255, 242, 182, 0.98)' },
        { offset: 0.42, color: 'rgba(242, 190, 86, 0.92)' },
        { offset: 1, color: 'rgba(128, 84, 24, 0.64)' },
      ],
      shade: [
        { offset: 0, color: 'rgba(230, 180, 82, 0.95)' },
        { offset: 0.45, color: 'rgba(166, 114, 38, 0.86)' },
        { offset: 1, color: 'rgba(68, 44, 12, 0.56)' },
      ],
      peakAura: 'rgba(252, 210, 114, 0.26)',
      cap: '#fffcec',
      capGlow: 'rgba(252, 210, 114, 0.95)',
      louver: 'rgba(255, 250, 228, 0.16)',
      reflect: 'rgba(240, 188, 88, 0.3)',
    },
  },
  {
    title: '回款额',
    subtitle: 'CASH COLLECTION',
    unit: '万元',
    swatch: '#f2a280',
    palette: {
      accentBright: '#ffc6a8',
      accentMid: 'rgba(236, 146, 106, 0.78)',
      spotGlow: 'rgba(236, 146, 106, 0.15)',
      badgeBorder: 'rgba(250, 188, 154, 0.46)',
      lit: [
        { offset: 0, color: 'rgba(255, 208, 176, 0.98)' },
        { offset: 0.42, color: 'rgba(232, 138, 100, 0.92)' },
        { offset: 1, color: 'rgba(120, 56, 38, 0.64)' },
      ],
      shade: [
        { offset: 0, color: 'rgba(218, 130, 94, 0.95)' },
        { offset: 0.45, color: 'rgba(154, 78, 54, 0.86)' },
        { offset: 1, color: 'rgba(62, 28, 18, 0.56)' },
      ],
      peakAura: 'rgba(244, 160, 120, 0.25)',
      cap: '#fff5ee',
      capGlow: 'rgba(244, 160, 120, 0.92)',
      louver: 'rgba(255, 240, 232, 0.14)',
      reflect: 'rgba(228, 138, 100, 0.28)',
    },
  },
]

const display = shallowRef<DisplayData>()
// 简称仅用于大屏，保留配置名称及悬浮提示，重名时回退到全称。
const labels = computed(() => {
  const captions = display.value?.captions ?? []
  const shortened = captions.map((c) => ({ ...c, name: c.name.replace(/(.+)战区$/, '$1') }))
  return new Set(shortened.map((c) => c.name)).size === captions.length ? shortened : captions
})
const current = ref<Selection>({ period: 'month' })
const pairCode = ref('')
const codeText = ref<HTMLElement>()
const copyHint = ref('')
watch(pairCode, () => {
  copyHint.value = ''
})

function copySelection(event: ClipboardEvent) {
  if (!event.clipboardData || !pairCode.value) return
  event.clipboardData.setData('text/plain', pairCode.value)
  event.preventDefault()
}

async function copyPairCode() {
  const value = pairCode.value
  if (!value) return
  let copied = false
  try {
    await navigator.clipboard.writeText(value)
    copied = true
  } catch {
    if (value !== pairCode.value || !codeText.value) return
    // HTTP 或网页剪贴板不可用时，保留选区供手动复制。
    const selection = window.getSelection()
    if (selection) {
      selection.selectAllChildren(codeText.value)
      try {
        copied = document.execCommand('copy')
      } catch {
        copied = false
      }
      if (copied) selection.removeAllRanges()
    }
  }
  if (value === pairCode.value) copyHint.value = copied ? '已复制配对码' : '请长按或选中配对码复制'
}
const notice = ref('')
const pending = ref('正在连接')
const busy = ref(false)
const calendar = ref(false)

const leaders = computed(() =>
  current.value.period === 'all' ? [] : (display.value?.leaders ?? []),
)

const status = computed(() => {
  if (!display.value) return ''
  if (notice.value) return notice.value
  if (props.example) return '示例数据'
  const { partial, syncedAt, peopleCoverage, observedAt } = display.value
  const updated = (partial ? '部分数据 · ' : '数据截至 ') + syncTime(syncedAt)
  const warnings = []
  if (observedAt) warnings.push('企微核对 ' + syncTime(observedAt))
  if (peopleCoverage === 'PARTIAL')
    warnings.push(
      '仅含已匹配销售 ' + display.value.matchedSales + '/' + display.value.totalSales + ' 人',
    )
  if (display.value.orderCoverage === 'PARTIAL') warnings.push('部分订货编码或区域待核对')
  if (warnings.length) return warnings.join(' · ') + ' · ' + updated
  return updated
})

let controller: AbortController | undefined
let timer: number | undefined
let expires: number | undefined
let retry = 0
let previousFocus: HTMLElement | null = null

function choose(period: Period) {
  if (period === 'custom') {
    previousFocus = document.activeElement as HTMLElement | null
    calendar.value = true
  } else void load({ period })
}

function close() {
  calendar.value = false
  nextTick(() => previousFocus?.focus())
}

function apply(dates: WindowDates) {
  close()
  void load({ period: 'custom', ...dates })
}

function clearScreen(reason: string) {
  clearTimeout(expires)
  calendar.value = false
  display.value = undefined
  pairCode.value = ''
  pending.value = reason
}

async function load(selected: Selection) {
  clearTimeout(timer)
  controller?.abort()
  const request = new AbortController()
  controller = request
  busy.value = true
  const timeout = window.setTimeout(() => request.abort(), 12000)
  let delay = 30000
  try {
    const data = await props.read(selected, request.signal)
    if (controller !== request) return
    retry = 0
    if (data.state === 'READY') {
      display.value = data
      current.value = selected
      pairCode.value = ''
      notice.value = ''
      clearTimeout(expires)
      // 失联期间只短暂保留最近一次授权画面。
      expires = window.setTimeout(() => clearScreen('等待重新核验设备授权'), 120000)
    } else if (data.state === 'PAIRING') {
      clearScreen('等待设备绑定')
      pairCode.value = data.code
      delay = 5000
    } else if (data.state === 'INVALID') {
      notice.value = '所选时段暂不可用'
      if (!display.value) pending.value = notice.value
    } else {
      clearScreen(
        data.state === 'CONFIGURE'
          ? '请在经营总览核对五个经营大区和负责人'
          : data.state === 'REVOKED'
            ? '设备已停用'
            : '等待业务数据同步',
      )
    }
  } catch {
    if (controller !== request) return
    notice.value = '连接中断 · 正在重试'
    pending.value = '连接中断 · 正在重试'
    pairCode.value = ''
    delay = Math.min(30000, 3000 * 2 ** Math.min(retry++, 4))
  } finally {
    clearTimeout(timeout)
    if (controller === request) {
      busy.value = false
      timer = window.setTimeout(refresh, delay)
    }
  }
}

function refresh() {
  void load(current.value)
}

function resume() {
  if (!document.hidden) refresh()
}

async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
  } catch {
    notice.value = '请使用设备全屏模式'
  }
}

function keys(event: KeyboardEvent) {
  if (calendar.value || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.key.toLowerCase() === 'f') {
    event.preventDefault()
    void fullscreen()
    return
  }
  const controls = Array.from(document.querySelectorAll<HTMLButtonElement>('.stage header button'))
  const index = controls.indexOf(document.activeElement as HTMLButtonElement)
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    controls[
      (index < 0 ? 1 : index + (event.key === 'ArrowLeft' ? -1 : 1) + controls.length) %
        controls.length
    ]?.focus()
  }
}

function handleKeys(e: KeyboardEvent) {
  if (e.target === document.body) keys(e)
}

onMounted(() => {
  refresh()
  window.addEventListener('online', refresh)
  document.addEventListener('visibilitychange', resume)
  window.addEventListener('keydown', handleKeys)
})

onBeforeUnmount(() => {
  controller?.abort()
  controller = undefined
  clearTimeout(timer)
  clearTimeout(expires)
  window.removeEventListener('online', refresh)
  document.removeEventListener('visibilitychange', resume)
  window.removeEventListener('keydown', handleKeys)
})
</script>
