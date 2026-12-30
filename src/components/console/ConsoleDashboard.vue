<template>
  <section class="workbench" aria-label="业务首页">
    <!-- 顶部深墨蓝门面指挥带（与经营总览套系化统一） -->
    <div class="home-hero">
      <header class="workbench__heading">
        <div class="heading-left">
          <div class="welcome-eyebrow">
            <SupplyPageTitle class="page-kicker">首页</SupplyPageTitle>
            <span v-if="overview" class="scope-badge">{{ scopeLabel }}</span>
            <span class="heading-date">{{ todayText }}</span>
            <span v-if="dataTime" class="data-time">· 数据更新 {{ dataTime }}</span>
          </div>
          <div class="welcome-hero-copy">
            <div class="welcome-title-line">
              <strong class="welcome-greeting-text">{{ greetingHeadline }}</strong>
              <span v-if="greetingTag" class="welcome-occasion-pill">{{ greetingTag }}</span>
            </div>
            <p class="welcome-quote">
              <svg class="welcome-sparkle" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M8 1.2L9.55 6.45L14.8 8L9.55 9.55L8 14.8L6.45 9.55L1.2 8L6.45 6.45L8 1.2Z"
                  fill="currentColor"
                />
              </svg>
              <span>{{ greetingQuote }}</span>
            </p>
          </div>
        </div>
        <div class="heading-actions">
          <button
            class="hero-icon-btn"
            type="button"
            :disabled="summaryLoading"
            aria-label="刷新首页数据"
            title="刷新首页数据"
            @click="refresh"
          >
            <Refresh />
          </button>
          <button
            v-if="biEntry"
            type="button"
            class="hero-icon-btn"
            aria-label="打开经营总览大屏"
            title="打开经营总览大屏"
            @click="meetingOpen = true"
          >
            <FullScreen />
          </button>
          <router-link v-if="biEntry" class="hero-ghost-btn" :to="biEntry.path">
            经营总览<TopRight />
          </router-link>
          <router-link v-if="orderEntry" class="primary-action" :to="monthlyOrderLink">
            <Document />查看本月订单<ArrowRight />
          </router-link>
        </div>
      </header>

      <div v-if="!ready" class="home-state home-state--hero" :role="navigationError ? 'alert' : 'status'">
        {{ navigationLoading ? '正在加载业务入口…' : navigationError || '业务入口尚未加载' }}
        <button v-if="!navigationLoading" class="text-action" type="button" @click="retryNavigation">
          重新加载
        </button>
      </div>

      <section v-else class="home-summary" aria-label="本月经营" :aria-busy="summaryLoading">
        <div class="summary-bar">
          <h2>本月经营</h2>
          <span class="month-pill">{{ monthText }}</span>
          <p v-if="!canReadSummary" class="home-notice">当前账号暂无经营数据访问权限</p>
          <p v-else-if="summaryError" class="home-notice is-error" role="alert">{{ summaryError }}</p>
          <p v-else-if="summaryLoading" class="home-notice" role="status">正在读取经营数据…</p>
        </div>

        <div class="summary-metrics">
          <!-- 1. 本月交易额（主焦点卡） -->
          <div class="summary-metric summary-metric--sales">
            <div class="metric-head">
              <span class="metric-dot dot-blue" aria-hidden="true" />
              <span>本月交易额</span>
            </div>
            <strong :title="currency(sales)">{{ summaryCurrency(sales) }}</strong>
            <div
              class="metric-target"
              title="目标完成率按已配置目标的城市汇总；未配置目标的城市不计入此进度"
            >
              <span>
                {{ salesTarget?.target ? '目标完成' : missingTargetLabel }}
                <b>{{ percentage(salesTarget?.rate ?? null) }}</b>
              </span>
              <small v-if="salesTarget?.target">
                {{ number(salesTarget.actual) }} / {{ number(salesTarget.target) }}
              </small>
            </div>
            <el-progress
              :percentage="progress(salesTarget?.rate)"
              :show-text="false"
              :stroke-width="6"
              color="#60a5fa"
            />
            <small v-if="salesTarget?.incomplete" class="target-note">
              按已配置{{ salesTarget.level }}目标汇总{{ salesTarget.incomplete ? ' · 覆盖不完整' : '' }}
            </small>
          </div>

          <!-- 2. 本月到账 -->
          <div class="summary-metric summary-metric--receipts">
            <div class="metric-head">
              <span class="metric-dot dot-cyan" aria-hidden="true" />
              <span>本月到账</span>
              <small class="metric-description">按实际到账日期</small>
            </div>
            <strong :title="currency(receipts)">{{ summaryCurrency(receipts) }}</strong>
            <small class="metric-description">
              已确认 {{ currency(meetingMetric(overview, 'receipt_confirmed_amount')) }}
              · 待确认 {{ currency(meetingMetric(overview, 'receipt_pending_amount')) }}
            </small>
            <div
              class="metric-target"
              title="按结清日期计算绩效回款，目标完成率为绩效回款除以回款目标"
            >
              <span>
                {{ receiptTarget?.target ? '绩效回款达成' : missingTargetLabel }}
                <b>{{ percentage(receiptTarget?.rate ?? null) }}</b>
              </span>
              <small v-if="receiptTarget?.target">
                {{ number(receiptTarget.actual) }} / {{ number(receiptTarget.target) }}
              </small>
            </div>
            <el-progress
              :percentage="progress(receiptTarget?.rate)"
              :show-text="false"
              :stroke-width="6"
              color="#34d399"
            />
            <small v-if="receiptTarget?.incomplete" class="target-note">
              按已配置{{ receiptTarget.level }}目标汇总{{ receiptTarget.incomplete ? ' · 覆盖不完整' : '' }}
            </small>
          </div>

          <!-- 3. 成交客户 & 本月订单数 -->
          <div class="summary-metric summary-metric--customers">
            <div class="metric-head">
              <span class="metric-dot dot-amber" aria-hidden="true" />
              <span>成交客户</span>
            </div>
            <strong>{{ number(customers) }}<small v-if="customers != null">家</small></strong>
            <div class="metric-sub-row">
              <span>本月有效订单</span>
              <b>{{ number(orderCount) }} 单</b>
            </div>
            <div v-if="newCustomers != null" class="metric-sub-row">
              <span>本月新增合作</span>
              <b>{{ number(newCustomers) }} 家</b>
            </div>
          </div>

          <!-- 4. 复购率 -->
          <div class="summary-metric summary-metric--retention">
            <div class="metric-head">
              <span class="metric-dot dot-purple" aria-hidden="true" />
              <span>复购率</span>
            </div>
            <strong>{{ percentage(retentionRate) }}</strong>
            <small
              class="retention-definition"
              title="本月下单且本月之前已有订单的客户，除以本月成交客户"
            >
              本月复购客户 / 本月成交客户
            </small>
            <b>{{ number(returning) }} / {{ number(retentionCustomers) }}</b>
            <div v-if="retentionRate != null" class="retention-bar" aria-hidden="true">
              <i :style="{ width: `${progress(retentionRate)}%` }" />
            </div>
            <small v-if="retentionError" class="target-note">{{ retentionError }}</small>
          </div>
        </div>
      </section>
    </div>

    <template v-if="ready">
      <div class="home-main">
        <!-- 中枢洞察三栏：本月走势图 + 本月回款追踪（重点）+ 部门业绩领跑（交易额） -->
        <div v-if="canReadSummary && (hasTrendData || allCities.length)" class="home-insights">
          <section class="home-card home-trend-card" aria-label="本月每日经营走势">
            <header class="card-head">
              <div>
                <h3>本月交易与到账走势</h3>
                <p class="card-sub">{{ monthText }} · 按日统计（元）</p>
              </div>
              <router-link v-if="biEntry" class="card-link" :to="biEntry.path">
                完整趋势分析<ArrowRight />
              </router-link>
            </header>
            <div class="home-chart-wrap">
              <EchartsChart v-if="hasTrendData" :option="homeTrendOption" :height="282" />
              <div v-else class="home-state">本月暂无每日趋势数据</div>
            </div>
          </section>

          <section class="home-card home-ranking-card home-collection-card" aria-label="本月回款追踪">
            <header class="card-head">
              <div>
                <h3>本月回款追踪</h3>
                <p class="card-sub">{{ monthText }} · 本期到账与待收分布</p>
              </div>
              <div class="ranking-tools">
                <div class="mini-seg" role="group" aria-label="城市排序方式">
                  <button
                    type="button"
                    :class="{ 'is-active': citySortMode === 'paid' }"
                    @click="citySortMode = 'paid'"
                  >
                    按已收
                  </button>
                  <button
                    type="button"
                    :class="{ 'is-active': citySortMode === 'unpaid' }"
                    @click="citySortMode = 'unpaid'"
                  >
                    按待收
                  </button>
                </div>
              </div>
            </header>

            <!-- 全盘回款汇总条（本月已收 / 本月未收差额 / 回款率） -->
            <div v-if="overview" class="collection-overview-strip">
              <div class="strip-metric">
                <span>本月已收（到账）</span>
                <strong class="is-paid">{{ summaryCurrency(receipts) }}</strong>
              </div>
              <div class="strip-divider" aria-hidden="true" />
              <div class="strip-metric">
                <span>本月待收（未回款）</span>
                <strong class="is-unpaid">{{ summaryCurrency(unpaidTotal) }}</strong>
              </div>
              <div class="strip-divider" aria-hidden="true" />
              <div class="strip-metric strip-metric--rate">
                <span>回款率</span>
                <strong>{{ percentage(overallCollectionRate) }}</strong>
              </div>
            </div>

            <div v-if="visibleCities.length" class="city-top-list" :class="{ 'is-expanded': showAllCities }">
              <button
                v-for="(city, idx) in visibleCities"
                :key="city.dimensionCode"
                type="button"
                class="city-top-item"
                :disabled="!cityEntry"
                @click="openCity(city.dimensionCode)"
              >
                <span :class="['top-rank', ['is-1', 'is-2', 'is-3'][idx]]">{{ idx + 1 }}</span>
                <div class="top-info">
                  <div class="top-row">
                    <span class="top-name">{{ city.dimensionName }}</span>
                    <span class="top-amounts">
                      <b class="top-paid">已收 {{ currency(city.paidAmount) }}</b>
                      <small class="top-unpaid">待收 {{ currency(city.unpaidAmount) }}</small>
                    </span>
                  </div>
                  <div class="top-progress-row">
                    <div class="top-bar-track" aria-hidden="true">
                      <i
                        :class="{ 'is-unpaid-bar': citySortMode === 'unpaid' }"
                        :style="{ width: `${cityBarWidth(city)}%` }"
                      />
                    </div>
                    <span class="top-rate">{{ percentage(city.rate) }}</span>
                  </div>
                </div>
              </button>
            </div>
            <div v-else class="home-state">暂无城市回款数据</div>

            <div v-if="allCities.length > 5" class="ranking-footer">
              <button type="button" class="expand-cities-btn" @click="showAllCities = !showAllCities">
                {{ showAllCities ? '收起至前 5 个城市' : `展开查看全部 ${allCities.length} 个城市` }}
              </button>
            </div>
          </section>

          <section class="home-card home-ranking-card home-sales-card" aria-label="部门业绩领跑">
            <header class="card-head">
              <div>
                <h3>部门业绩领跑 Top 5</h3>
                <p class="card-sub">{{ monthText }} · 本期交易额排行</p>
              </div>
              <router-link v-if="cityEntry" class="card-link" :to="cityEntry.path">
                全部部门<ArrowRight />
              </router-link>
            </header>
            <div v-if="salesTopCities.length" class="city-top-list">
              <button
                v-for="(city, idx) in salesTopCities"
                :key="city.dimensionCode"
                type="button"
                class="city-top-item city-top-item--sales"
                :disabled="!cityEntry"
                @click="openCity(city.dimensionCode)"
              >
                <span :class="['top-rank', ['is-1', 'is-2', 'is-3'][idx]]">{{ idx + 1 }}</span>
                <div class="top-info">
                  <div class="top-row">
                    <span class="top-name">{{ city.dimensionName }}</span>
                    <b class="top-sales-amount">{{ currency(city.salesAmount) }}</b>
                  </div>
                  <div class="top-bar-track" aria-hidden="true">
                    <i class="is-sales-bar" :style="{ width: `${salesBarWidth(city.salesAmount)}%` }" />
                  </div>
                </div>
              </button>
            </div>
            <div v-else class="home-state">暂无部门业绩数据</div>
          </section>
        </div>

        <!-- 作业与导航双栏：待处理业务 + 常用业务宫格 & 经营分析 & 最近访问 -->
        <div class="home-columns">
          <section class="home-card home-tasks" aria-label="待处理业务">
            <header class="card-head">
              <div>
                <h2>待处理业务</h2>
                <p class="card-sub">聚焦当前需要跟进核对的高频订单与回款事项</p>
              </div>
              <div v-if="availableTasks.length" class="task-tabs" role="tablist" aria-label="待办类型">
                <button
                  v-for="key in availableTasks"
                  :id="`home-task-${key}`"
                  :key="key"
                  class="task-tab"
                  :class="{ 'is-active': task === key }"
                  role="tab"
                  type="button"
                  :aria-selected="task === key"
                  aria-controls="home-task-panel"
                  @click="task = key"
                >
                  {{ homeTaskLabels[key] }}
                  <span class="tab-count">{{ number(tasks[key].count) }}</span>
                </button>
              </div>
            </header>

            <div
              id="home-task-panel"
              role="tabpanel"
              :aria-labelledby="`home-task-${task}`"
              :aria-busy="currentTask.loading"
            >
              <div v-if="!availableTasks.length" class="home-state">暂无已授权的业务待办</div>
              <div v-else-if="currentTask.loading" class="home-state" role="status">
                正在加载待办…
              </div>
              <div v-else-if="currentTask.error" class="home-state" role="alert">
                {{ currentTask.error }}
                <button type="button" class="text-action" @click="refresh">重试</button>
              </div>
              <div v-else-if="!currentTask.rows.length" class="home-state">
                暂无{{ homeTaskLabels[task] }}事项
              </div>
              <div v-else class="task-table-scroll">
                <table class="task-table">
                  <thead>
                    <tr>
                      <th>客户</th>
                      <th class="amount">
                        {{
                          task === 'payment'
                            ? '到账金额'
                            : task === 'unpaid'
                              ? '待回款金额'
                              : '订单金额'
                        }}
                      </th>
                      <th>{{ task === 'payment' ? '到账日期' : '订单日期' }}</th>
                      <th>状态</th>
                      <th class="action-col">操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="row in currentTask.rows" :key="row.id">
                      <td class="customer-cell" :title="row.customer">{{ row.customer }}</td>
                      <td class="amount">{{ currency(row.amount) }}</td>
                      <td class="date-cell">{{ rowDate(row.date) }}</td>
                      <td>
                        <span :class="['task-status', `is-${task}`]">{{ homeTaskLabels[task] }}</span>
                      </td>
                      <td class="action-col">
                        <router-link class="task-row-action" :to="taskLink(row.orderNo)">
                          {{ task === 'payment' ? '核对' : task === 'unpaid' ? '跟进' : '查看' }}
                          <ArrowRight />
                        </router-link>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <footer v-if="availableTasks.length" class="task-footer">
              <span class="footer-hint">展示最新 5 条待处理记录</span>
              <router-link :to="taskLink()">查看全部<ArrowRight /></router-link>
            </footer>
          </section>

          <aside class="home-support">
            <section v-if="shortcuts.length" class="home-card home-shortcuts-card" aria-label="常用业务">
              <h3>常用业务</h3>
              <nav class="home-shortcuts">
                <router-link
                  v-for="(entry, idx) in shortcuts"
                  :key="entry.path"
                  :to="entry.path"
                  class="shortcut-tile"
                >
                  <span :class="['shortcut-icon', `tone-${idx % 4}`]">
                    <ConsoleNavIcon :icon-key="entry.iconKey" />
                  </span>
                  <span class="shortcut-label">{{ entry.name }}</span>
                </router-link>
              </nav>
            </section>

            <section v-if="analysisEntries.length" class="home-card home-analysis" aria-label="经营分析">
              <h3>经营分析</h3>
              <div class="analysis-list">
                <router-link
                  v-for="(entry, idx) in analysisEntries"
                  :key="entry.path"
                  :to="entry.path"
                  class="analysis-item"
                >
                  <span :class="['analysis-icon', `tone-${idx % 3}`]">
                    <ConsoleNavIcon :icon-key="entry.iconKey" />
                  </span>
                  <span class="analysis-meta">
                    <strong>{{ entry.name }}</strong>
                    <small>{{ analysisDescription(entry.path) }}</small>
                  </span>
                  <ArrowRight class="item-arrow" />
                </router-link>
              </div>
            </section>

            <section class="home-card home-recent" aria-label="最近访问">
              <h3>最近访问</h3>
              <div v-if="recent.length" class="recent-list">
                <router-link v-for="entry in recent" :key="entry.path" :to="entry.path" class="recent-item">
                  <ConsoleNavIcon :icon-key="entry.iconKey" />
                  <span class="recent-name">{{ entry.name }}</span>
                  <small>{{ recentTime(entry.path) }}</small>
                  <ArrowRight class="item-arrow" />
                </router-link>
              </div>
              <p v-else class="recent-empty">访问过的业务页面会显示在这里</p>
            </section>
          </aside>
        </div>

        <div v-if="!entries.some((entry) => entry.path !== '/supply-chain')" class="home-state">
          暂无已授权的业务入口
          <button type="button" class="text-action" @click="retryNavigation">重新加载</button>
        </div>
      </div>
    </template>

    <BiMeetingPresentation
      v-if="meetingOpen && biEntry"
      :query="query"
      :scope-label="scopeLabel"
      @close="meetingOpen = false"
      @report="openReport"
    />
  </section>
</template>

<script setup lang="ts">
import SupplyPageTitle from '@/components/supply/SupplyPageTitle.vue'
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { EChartsCoreOption } from 'echarts/core'
import type { SupplyDashboardQuery } from '@/api/core/bi'
import { ArrowRight, Document, FullScreen, Refresh, TopRight } from '@element-plus/icons-vue'
import { useNavigationStore } from '@/stores/navigation'
import { useConsoleWorkspace } from '@/stores/console-workspace'
import { useAuthStore } from '@/stores/auth'
import {
  consoleEntries,
  homeAnalysisPaths,
  homeShortcutPaths,
  selectEntries,
} from '@/utils/console-navigation'
import { businessDate, displayDateTime } from '@/utils/business-date'
import {
  finite,
  meetingMetric,
  meetingTarget,
  percentage,
} from '@/views/supply-chain/bi/meeting-model'
import { homeTaskLabels, useConsoleHomeData, type HomeTask } from '@/composables/useConsoleHomeData'
import ConsoleNavIcon from './ConsoleNavIcon.vue'

const BiMeetingPresentation = defineAsyncComponent(
  () => import('@/views/supply-chain/bi/components/BiMeetingPresentation.vue'),
)
const EchartsChart = defineAsyncComponent(
  () => import('@/views/supply-chain/bi/components/EchartsChart.vue'),
)

const navigation = useNavigationStore()
const workspace = useConsoleWorkspace()
const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const code = computed(() => String(route.meta.applicationCode || 'SUPPLY_CHAIN'))
const navigationLoading = ref(false)
const navigationError = ref('')
let navRequest = 0

const ready = computed(
  () => !navigationLoading.value && !navigationError.value && navigation.isLoaded(code.value),
)
const entries = computed(() =>
  ready.value ? consoleEntries(navigation.getNavigation(code.value)) : [],
)

const stop = navigation.$onAction(({ name, args, after, onError }) => {
  if (name !== 'fetchNavigation' || args[0] !== code.value) return
  const request = ++navRequest
  navigationLoading.value = true
  navigationError.value = ''
  after(() => {
    if (request === navRequest) navigationLoading.value = false
  })
  onError(() => {
    if (request === navRequest) {
      navigationLoading.value = false
      navigationError.value = '业务入口加载失败，请重试'
    }
  })
})
onBeforeUnmount(stop)

async function retryNavigation() {
  if (!navigationLoading.value) await navigation.fetchNavigation(code.value).catch(() => {})
}

const {
  overview,
  analysis,
  query,
  today,
  summaryLoading,
  summaryError,
  retentionError,
  scopeLabel,
  tasks,
  canReadSummary,
  availableTasks,
  refresh,
} = useConsoleHomeData(entries)

const currentUserName = computed(
  () => auth.user?.displayName?.trim() || auth.user?.username?.trim() || '',
)

function resolveChineseFestival(date: Date): { tag: string; quote: string } | null {
  try {
    const parts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      timeZone: 'Asia/Shanghai',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(date)
    const m = parts.find((p) => p.type === 'month')?.value || ''
    const d = Number(parts.find((p) => p.type === 'day')?.value || 0)
    if ((m === '1' || m === '正月') && d >= 1 && d <= 7) {
      return { tag: '新春佳节', quote: '新春伊始万象更新，愿新岁业绩长虹、顺遂安康。' }
    }
    if ((m === '1' || m === '正月') && d === 15) {
      return { tag: '元宵节', quote: '灯火可亲、喜乐团圆，祝你元宵佳节事事圆满。' }
    }
    if ((m === '5' || m === '五月') && d === 5) {
      return { tag: '端午安康', quote: '粽香寄情、端午安康，愿每一份奔赴都有回响。' }
    }
    if ((m === '8' || m === '八月') && d === 15) {
      return { tag: '中秋佳节', quote: '月满人团圆，感恩一路同行，祝中秋阖家幸福。' }
    }
  } catch {
    // 浏览器不支持农历格式化时静默跳过
  }
  return null
}

const greetingInfo = computed(() => {
  const now = new Date()
  const hour = now.getHours()
  const dayOfWeek = now.getDay() // 0 周日, 6 周六
  const mmdd = today.value.slice(5, 10)
  const dayNum = Number(today.value.slice(8, 10)) || 1
  const yearNum = Number(today.value.slice(0, 4)) || now.getFullYear()
  const monthNum = Number(today.value.slice(5, 7)) || now.getMonth() + 1
  const daysInMonth = new Date(yearNum, monthNum, 0).getDate()
  const seed = yearNum * 37 + monthNum * 13 + dayNum

  const period =
    hour < 6
      ? '夜深了'
      : hour < 9
        ? '早上好'
        : hour < 12
          ? '上午好'
          : hour < 14
            ? '中午好'
            : hour < 18
              ? '下午好'
              : '晚上好'

  // 1. 农历传统节日
  const lunar = resolveChineseFestival(now)
  if (lunar) return { period, tag: lunar.tag, quote: lunar.quote }

  // 2. 公历节假日与重要节点
  const solarFestivals: Record<string, { tag: string; quote: string }> = {
    '01-01': { tag: '元旦快乐', quote: '新岁启封，愿今年每一步都走得笃定而精彩。' },
    '03-08': { tag: '女神节', quote: '致敬闪闪发光的每一份力量，愿你自在从容、熠熠生辉。' },
    '05-01': { tag: '劳动节', quote: '致敬每一位脚踏实地的奋斗者，假期也要记得放松身心。' },
    '05-02': { tag: '劳动节', quote: '假期仍在坚守的你，星光不负赶路人，辛苦了。' },
    '05-03': { tag: '劳动节', quote: '蓄满能量再出发，愿每一份耕耘都能迎来丰收。' },
    '06-01': { tag: '儿童节', quote: '保持热忱与好奇心，愿你在忙碌中也能收获纯粹的快乐。' },
    '10-01': { tag: '国庆节', quote: '山河锦绣、家国同庆，祝你国庆假期顺心惬意。' },
    '10-02': { tag: '国庆节', quote: '节日期间辛苦值守，愿美好与好运常伴左右。' },
    '10-03': { tag: '国庆节', quote: '金秋十月、收获时节，注意劳逸结合、享受秋光。' },
    '12-21': { tag: '冬至安康', quote: '冬至阳生春又来，天寒添衣，记得吃碗热腾腾的饺子。' },
    '12-22': { tag: '冬至安康', quote: '冬至已至，春归有期，愿温暖常伴你的每一天。' },
    '12-31': { tag: '岁末收官', quote: '凡是过往皆为序章，感谢一整年的全力以赴，新年可期。' },
  }
  if (solarFestivals[mmdd]) {
    return { period, ...solarFestivals[mmdd] }
  }

  // 3. 周末值守/陪伴文案（周六、周日）
  if (dayOfWeek === 0 || dayOfWeek === 6) {
    const weekendQuotes = [
      '周末仍在跟进业务的你辛苦了，星光不问赶路人，忙完记得好好犒劳自己。',
      '周末愉快，稳住节奏处理核心事项，工作与生活都要热气腾腾。',
      '感谢周末的坚守与付出，岁月从不辜负每一个认真前行的人。',
    ]
    return {
      period,
      tag: dayOfWeek === 6 ? '周六坚守' : '周日时光',
      quote: weekendQuotes[seed % weekendQuotes.length],
    }
  }

  // 4. 月末冲刺 / 月初启航 / 周一&周五节奏
  if (dayNum >= daysInMonth - 2) {
    return {
      period,
      tag: '月末收官',
      quote: '本月进入收官冲刺期，盯紧关键回款与履约，稳扎稳打拿下目标。',
    }
  }
  if (dayNum <= 3) {
    return {
      period,
      tag: '月初启航',
      quote: '新的一月正式启航，理清重点客户与回款节奏，开个好头。',
    }
  }
  if (dayOfWeek === 1 && hour < 12) {
    return {
      period,
      tag: '新周启程',
      quote: '新的一周元气满满，专注核心目标，让每一次推进都掷地有声。',
    }
  }
  if (dayOfWeek === 5 && hour >= 14) {
    return {
      period,
      tag: '周五收尾',
      quote: '本周工作即将画上句号，核对完待办与回款，安心迎接周末吧。',
    }
  }

  // 5. 工作日分时段自动轮换
  const slotQuotes =
    hour < 6
      ? [
          '夜深人静，星光不问赶路人，辛苦了，记得早点休息。',
          '万籁俱寂时仍在奔赴，注意保重身体，明天会更好。',
        ]
      : hour < 9
        ? [
            '晨光正好，愿你今天顺心顺意，收获满满。',
            '清风拂面启新程，把今天最重要的一件事先拿下。',
            '早安，保持清晰节奏，让每份努力都转化为实实在在的回款。',
          ]
        : hour < 12
          ? [
              '每一步扎实前行，都在靠近更好的结果。',
              '专注当下，高效协同，让订单与回款都跑在计划前面。',
              '道阻且长，行则将至，上午正是高效推进的黄金时段。',
            ]
          : hour < 14
            ? [
                '午间稍作休整，给大脑充个电，下午继续稳步推进。',
                '忙碌之余别忘了按时吃午饭，劳逸结合效率更高。',
              ]
            : hour < 18
              ? [
                  '行而不辍，未来可期，今天也辛苦了。',
                  '稳步推进每一笔订单与回款，时间会给你最踏实的答案。',
                  '保持专注与耐心，下午一起把关键事项稳稳落地。',
                ]
              : [
                  '星光不问赶路人，今天辛苦了，注意劳逸结合。',
                  '暮色四合，感谢今天的全力以赴，忙完早点休息。',
                  '白天的耕耘都在沉淀为业绩与口碑，晚间记得放松片刻。',
                ]

  return {
    period,
    tag: '',
    quote: slotQuotes[seed % slotQuotes.length],
  }
})
const greetingHeadline = computed(() =>
  currentUserName.value
    ? `${greetingInfo.value.period}，${currentUserName.value}`
    : greetingInfo.value.period,
)
const greetingTag = computed(() => greetingInfo.value.tag)
const greetingQuote = computed(() => greetingInfo.value.quote)
const todayText = computed(() =>
  new Date(`${today.value}T12:00:00+08:00`).toLocaleDateString('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  }),
)
const currentMonth = computed(() => today.value.slice(0, 7))
const monthText = computed(() => `${today.value.slice(0, 4)}年${Number(today.value.slice(5, 7))}月`)
const orderEntry = computed(() =>
  entries.value.find((entry) => entry.path === homeShortcutPaths[0]),
)
const monthlyOrderLink = computed(() =>
  orderEntry.value ? `${orderEntry.value.path}?month=${currentMonth.value}` : '',
)
const biEntry = computed(() => entries.value.find((entry) => entry.path === homeAnalysisPaths[0]))
const cityEntry = computed(() =>
  entries.value.find((entry) => entry.path === '/supply-chain/bi/city-operating'),
)
const shortcuts = computed(() => selectEntries(entries.value, homeShortcutPaths))
const analysisEntries = computed(() => selectEntries(entries.value, homeAnalysisPaths))
const recent = computed(() =>
  selectEntries(
    entries.value,
    workspace.recent.map((item) => item.path),
  ).slice(0, 4),
)

const sales = computed(() => meetingMetric(overview.value, 'sales_amount'))
const receipts = computed(() => meetingMetric(overview.value, 'receipt_amount'))
const paidOrdersAmount = computed(() => meetingMetric(overview.value, 'paid_amount'))
const unpaidTotal = computed(() => {
  const direct = meetingMetric(overview.value, 'unpaid_amount')
  if (direct != null) return direct
  if (sales.value != null && paidOrdersAmount.value != null) {
    return Math.max(0, sales.value - paidOrdersAmount.value)
  }
  return null
})
const overallCollectionRate = computed(() => {
  if (sales.value == null || sales.value <= 0) return null
  const collected = paidOrdersAmount.value ?? receipts.value
  return collected != null ? (collected / sales.value) * 100 : null
})
const customers = computed(() => meetingMetric(overview.value, 'cooperated_customer_count'))
const orderCount = computed(() => meetingMetric(overview.value, 'order_count'))
const newCustomers = computed(() =>
  customers.value != null ? finite(analysis.value?.customerRetention?.newCustomerCount) : null,
)
const missingTargetLabel = computed(() =>
  overview.value ? '尚未设置目标' : summaryLoading.value ? '正在读取目标' : '目标暂不可用',
)
const salesTarget = computed(() =>
  overview.value ? meetingTarget(overview.value, 'SALES_AMOUNT') : null,
)
const receiptTarget = computed(() =>
  overview.value ? meetingTarget(overview.value, 'RECEIPT_AMOUNT') : null,
)
const returning = computed(() =>
  customers.value != null
    ? finite(analysis.value?.customerRetention?.returningCustomerCount)
    : null,
)
const retentionCustomers = computed(() =>
  customers.value != null ? finite(analysis.value?.customerRetention?.orderingCustomerCount) : null,
)
const retentionRate = computed(() =>
  returning.value != null && retentionCustomers.value != null && retentionCustomers.value > 0
    ? (returning.value / retentionCustomers.value) * 100
    : null,
)
const dataTime = computed(() => {
  const times = overview.value?.freshness
    ?.filter((source) => ['ORDER_SALES_ORDER', 'ORDER_PAYMENT_RECORD'].includes(source.sourceCode))
    .map((source) => source.latestUpdatedTime)
    .filter(Boolean)
  return times?.length ? displayDateTime([...times].sort()[0]) : ''
})

// 本月每日交易与到账趋势（完全基于 overview 真实数据）
const dailyTrendPoints = computed(() => {
  const salesMap = new Map<string, number>()
  const receiptMap = new Map<string, number>()
  for (const p of overview.value?.salesTrend || []) {
    const day = p.period.slice(0, 10)
    const val = finite(p.value)
    if (val != null) salesMap.set(day, (salesMap.get(day) || 0) + val)
  }
  for (const p of overview.value?.collectionTrend || []) {
    const day = p.period.slice(0, 10)
    const val = finite(p.value)
    if (val != null) receiptMap.set(day, (receiptMap.get(day) || 0) + val)
  }
  const days = [...new Set([...salesMap.keys(), ...receiptMap.keys()])].sort()
  return {
    labels: days.map((d) => d.slice(5)),
    sales: days.map((d) => salesMap.get(d) ?? 0),
    receipts: days.map((d) => receiptMap.get(d) ?? 0),
  }
})
const hasTrendData = computed(() => dailyTrendPoints.value.labels.length > 0)
const homeTrendOption = computed<EChartsCoreOption>(() => ({
  animation: false,
  textStyle: { fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif' },
  tooltip: {
    trigger: 'axis',
    confine: true,
    backgroundColor: '#0f172a',
    borderColor: '#1e293b',
    borderWidth: 1,
    textStyle: { color: '#f8fafc', fontSize: 12 },
    valueFormatter: (v: unknown) =>
      v == null
        ? '—'
        : `¥${Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  },
  legend: {
    top: 0,
    right: 4,
    itemWidth: 12,
    itemHeight: 8,
    textStyle: { color: '#64748b', fontSize: 12 },
  },
  grid: { left: 10, right: 16, top: 36, bottom: 8, containLabel: true },
  xAxis: {
    type: 'category',
    data: dailyTrendPoints.value.labels,
    boundaryGap: false,
    axisTick: { show: false },
    axisLine: { lineStyle: { color: '#cbd5e1' } },
    axisLabel: { color: '#64748b', fontSize: 11 },
  },
  yAxis: {
    type: 'value',
    axisLabel: { color: '#64748b', fontSize: 11 },
    splitLine: { lineStyle: { color: '#e2e8f0', type: 'dashed' } },
  },
  series: [
    {
      name: '交易额',
      type: 'line',
      smooth: 0.25,
      symbol: 'circle',
      symbolSize: 6,
      data: dailyTrendPoints.value.sales,
      itemStyle: { color: '#2563eb', borderColor: '#fff', borderWidth: 1.5 },
      lineStyle: { color: '#2563eb', width: 2.5 },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(37, 99, 235, 0.18)' },
            { offset: 1, color: 'rgba(37, 99, 235, 0.01)' },
          ],
        },
      },
    },
    {
      name: '到账额',
      type: 'line',
      smooth: 0.25,
      symbol: 'circle',
      symbolSize: 6,
      data: dailyTrendPoints.value.receipts,
      itemStyle: { color: '#059669', borderColor: '#fff', borderWidth: 1.5 },
      lineStyle: { color: '#059669', width: 2.5 },
      areaStyle: {
        color: {
          type: 'linear',
          x: 0,
          y: 0,
          x2: 0,
          y2: 1,
          colorStops: [
            { offset: 0, color: 'rgba(5, 150, 105, 0.16)' },
            { offset: 1, color: 'rgba(5, 150, 105, 0.01)' },
          ],
        },
      },
    },
  ],
}))

// 本月城市回款追踪（支持按已收/按待收排序，以及查看全部城市）
const citySortMode = ref<'paid' | 'unpaid'>('paid')
const showAllCities = ref(false)
const allCities = computed(() => {
  const rows = (overview.value?.citySalesRanking || []).filter(
    (row) => !['UNKNOWN', 'OUTSIDE_CITY', 'MULTI', ''].includes((row.dimensionCode || '').toUpperCase()),
  )
  return [...rows].sort((a, b) =>
    citySortMode.value === 'paid'
      ? (Number(b.paidAmount) || 0) - (Number(a.paidAmount) || 0)
      : (Number(b.unpaidAmount) || 0) - (Number(a.unpaidAmount) || 0),
  )
})
const visibleCities = computed(() =>
  showAllCities.value ? allCities.value : allCities.value.slice(0, 5),
)
const maxCityMetric = computed(() =>
  Math.max(
    ...allCities.value.map((c) =>
      Math.max(0, Number(citySortMode.value === 'paid' ? c.paidAmount : c.unpaidAmount) || 0),
    ),
    0,
  ),
)
const cityBarWidth = (city: { paidAmount?: number; unpaidAmount?: number }) => {
  const val = Number(citySortMode.value === 'paid' ? city.paidAmount : city.unpaidAmount) || 0
  if (!maxCityMetric.value || val <= 0) return 0
  return Math.max(6, Math.round((val / maxCityMetric.value) * 100))
}
// 本月部门业绩领跑 Top 5（交易额排行，完整保留）
const salesTopCities = computed(() =>
  [...allCities.value]
    .sort((a, b) => (Number(b.salesAmount) || 0) - (Number(a.salesAmount) || 0))
    .slice(0, 5),
)
const maxSalesCity = computed(() =>
  Math.max(...salesTopCities.value.map((c) => Math.max(0, Number(c.salesAmount) || 0)), 0),
)
const salesBarWidth = (amount: number | null | undefined) => {
  if (!maxSalesCity.value || !amount || amount <= 0) return 0
  return Math.max(6, Math.round((amount / maxSalesCity.value) * 100))
}

function openCity(regionCode: string) {
  if (!cityEntry.value) return
  void router.push({
    path: cityEntry.value.path,
    query: { regionCode, from: query.value.from, to: query.value.to },
  })
}

const task = ref<HomeTask>('unpaid')
const currentTask = computed(() => tasks[task.value])
watch(
  availableTasks,
  (keys) => {
    if (!keys.includes(task.value)) task.value = keys[0] || 'payment'
  },
  { immediate: true },
)

const meetingOpen = ref(false)
watch(biEntry, (allowed) => {
  if (!allowed) meetingOpen.value = false
})

const number = (value: number | null | undefined) =>
  value == null ? '—' : value.toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const currency = (value: number | null) => (value == null ? '—' : `¥${number(value)}`)
const summaryCurrency = (value: number | null) =>
  value != null && Math.abs(value) >= 1_000_000 ? `¥${number(value / 10000)}万` : currency(value)
const progress = (value: number | null | undefined) => Math.min(100, Math.max(0, value || 0))

function rowDate(value: string | null) {
  if (!value) return '—'
  try {
    return businessDate(value)
  } catch {
    return value.slice(0, 10)
  }
}
function taskLink(orderNo?: string) {
  return {
    path: task.value === 'payment' ? homeShortcutPaths[1] : homeShortcutPaths[0],
    query: { homeTask: task.value, ...(orderNo ? { orderNo } : {}) },
  }
}
function recentTime(path: string) {
  return displayDateTime(workspace.recent.find((item) => item.path === path)?.visitedAt).slice(
    5,
    16,
  )
}
function analysisDescription(path: string) {
  return path.endsWith('city-operating')
    ? '各部门交易与到账排名'
    : path.endsWith('/sales')
      ? '销售排名与产品表现'
      : '经营全貌与目标进度'
}
function openReport(page: number, reportQuery: SupplyDashboardQuery) {
  meetingOpen.value = false
  const section = (
    { 2: 'city-operating', 3: 'product-sales', 4: 'sales' } as Record<number, string>
  )[page]
  const target =
    entries.value.find((entry) => entry.path === `/supply-chain/bi/${section}`) || biEntry.value
  if (target)
    void router.push({
      path: target.path,
      query: {
        ...reportQuery,
        ...(page === 4 && target.path === '/supply-chain/bi/sales' ? { view: 'collection' } : {}),
        from: reportQuery.from ? businessDate(reportQuery.from) : undefined,
        to: reportQuery.to ? businessDate(reportQuery.to) : undefined,
      },
    })
}
</script>

<style scoped src="./console-dashboard.css"></style>
