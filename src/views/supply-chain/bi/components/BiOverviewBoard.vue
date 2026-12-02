<template>
  <main
    ref="root"
    class="bi-overview"
    :class="{ 'is-city-overview': cityContext }"
    :aria-busy="loading"
    @scroll.passive="onScroll"
  >
    <header class="overview-header">
      <div class="overview-heading">
        <strong>供应链数字化平台</strong>
        <h1>{{ cityContext ? '部门经营' : '经营总览' }}</h1>
      </div>
      <div class="overview-filters">
        <BiDepartmentFilters :period="snapshot?.query.from && snapshot.query.to ? { from: snapshot.query.from, to: snapshot.query.to } : undefined" />
        <span>{{ scopeLabel }}</span>
        <label
          >年份
          <select aria-label="统计年份" :value="year" @change="selectYear">
            <option v-for="value in years" :key="value" :value="value">{{ value }}年</option>
          </select></label
        >
        <label
          >月份
          <select aria-label="统计月份" :value="selectedMonth ?? ''" @change="selectMonth">
            <option value="">全年</option>
            <option
              v-for="value in 12"
              :key="value"
              :value="value"
              :disabled="year === thisYear && value > thisMonth"
            >
              {{ value }}月
            </option>
          </select></label
        >
        <button class="outline" :class="{ active: annual }" @click="emit('period', year, null)">
          全年
        </button>
        <button
          class="icon-button"
          aria-label="刷新经营数据"
          :disabled="loading"
          @click="emit('refresh')"
        >
          <Refresh />
        </button>
        <button
          v-if="cityContext"
          class="icon-button"
          aria-label="全屏部门看板"
          @click="toggleFullscreen"
        >
          <FullScreen />
        </button>
      </div>
      <p class="overview-period">
        {{ periodLabel }}
        <span v-if="snapshot">· 对比 {{ previousLabel }} · 数据范围截至 {{ cutoff }}</span>
      </p>
    </header>
    <nav class="overview-anchors" :aria-label="cityContext ? '部门经营章节' : '经营总览章节'">
      <button
        v-for="(section, index) in sections"
        :key="section.id"
        :class="{ active: activeSection === index }"
        @click="go(index)"
      >
        {{ section.label }}
      </button>
    </nav>
    <div v-if="cityContext" class="city-context">
      <label v-if="!departmentScope"
        >当前部门
        <select
          aria-label="选择部门"
          :value="cityContext.code"
          :disabled="!cityContext.options.length"
          @change="emit('city', ($event.target as HTMLSelectElement).value)"
        >
          <option v-if="!cityContext.options.length" value="">暂无可查看部门</option>
          <option v-for="city in cityContext.options" :key="city.code" :value="city.code">
            {{ city.name }}
          </option>
        </select>
      </label>
      <h2>{{ cityContext.name || '部门经营' }}</h2>
    </div>
    <div v-if="loading" class="overview-state" role="status">正在读取经营数据…</div>
    <div v-else-if="error" class="overview-state is-error" role="alert">
      {{ error }} <button @click="emit('refresh')">重新读取</button>
    </div>
    <template v-else-if="snapshot">
      <p
        v-if="snapshot.analysisError || snapshot.comparisonError"
        class="overview-notice"
        role="status"
      >
        {{ snapshot.analysisError || snapshot.comparisonError }}；缺失指标显示为 —。
      </p>
      <section id="overview-summary" class="overview-kpis" aria-label="经营指标">
        <article v-for="(kpi, index) in kpis" :key="kpi.code">
          <h2>{{ kpi.label }}</h2>
          <p :class="['kpi-value', { blue: index === 0, cyan: index === 1 }]">
            {{ index < 2 ? money(kpi.value) : count(kpi.value)
            }}<small>{{ index < 2 ? amountUnit : index === 2 ? '家' : '单' }}</small>
          </p>
          <div v-if="index === 2" class="repeat-inline">
            复购客户 <b>{{ count(repeat) }}</b> 家
            <span
              >复购率 <b>{{ percentage(repeatRate) }}</b></span
            >
          </div>
          <p class="kpi-comparison">
            {{ comparisonLabel }} <b>{{ changeLabel(kpi.value, kpi.previous) }}</b>
          </p>
          <p v-if="index === 1" class="metric-note">按到账日期，包含历史订单本期到账</p>
        </article>
      </section>
      <section id="overview-trend" class="overview-trend-goals" aria-label="趋势与目标">
        <article class="overview-trend">
          <div class="section-title">
            <h2>{{ receiptMode ? '本期到账趋势' : '交易额趋势' }}</h2>
            <div class="segmented" aria-label="趋势指标">
              <button :class="{ active: !receiptMode }" @click="receiptMode = false">交易额</button
              ><button :class="{ active: receiptMode }" @click="receiptMode = true">
                本期到账
              </button>
            </div>
          </div>
          <div class="trend-summary">
            本期合计
            <strong :class="receiptMode ? 'cyan' : 'blue'"
              >{{ money(metric(receiptMode ? 'receipt_amount' : 'sales_amount'))
              }}<small>{{ amountUnit }}</small></strong
            >
          </div>
          <div class="trend-chart-scroll"><EchartsChart :option="chart" :height="360" /></div>
          <p v-if="partial" class="trend-notes">进行中 · 截至 {{ cutoff }}，按相同截止日期对比</p>
        </article>
        <aside class="overview-goals" aria-label="目标达成">
          <h2>{{ annual ? '年度' : '本月' }}目标达成</h2>
          <p class="section-description">
            {{
              goals
                ? cityContext
                  ? `${cityContext.name} · ${annual ? '12个月累计' : '部门目标'}`
                  : `覆盖 ${goals.cityCount} 个部门 · ${annual ? '12个月累计' : '按部门汇总'}`
                : '目标覆盖范围暂未就绪'
            }}
          </p>
          <div class="goal-grid">
            <article v-for="goal in goalCards" :key="goal.key" class="overview-goal">
              <h3 :title="goal.note">{{ goal.label }}</h3>
              <div
                role="img"
                :aria-label="`${goal.label}目标完成率 ${percentage(rate(goal.actual, goal.target))}`"
              >
                <EchartsChart :option="targetGauge(goal.actual, goal.target)" :height="114" />
              </div>
              <p class="goal-values">
                <strong :class="goal.key === 'receipt' ? 'cyan' : 'blue'">{{
                  goal.money ? money(goal.actual) : count(goal.actual)
                }}</strong>
                <span>{{ goal.money ? amountUnit : '家' }}</span>
              </p>
              <p class="goal-meta">
                <span
                  >目标 {{ goal.money ? money(goal.target) : count(goal.target)
                  }}{{ goal.money ? shortAmountUnit : '家' }}</span
                >
                <span v-if="goal.target === 0">不考核</span>
                <span v-else-if="goal.actual != null && goal.target != null">
                  {{ goal.actual >= goal.target ? '超额' : '差额' }}
                  {{
                    goal.money
                      ? money(Math.abs(goal.actual - goal.target))
                      : count(Math.abs(goal.actual - goal.target))
                  }}{{ goal.money ? shortAmountUnit : '家' }}
                </span>
                <span v-else>数据暂未就绪</span>
              </p>
            </article>
          </div>
          <p class="goal-explanation">
            <span v-if="snapshot?.query.customerRegionCode">实际值按所选客户地区统计，目标仍为部门完整目标。</span>目标取自人事指标设置，完成率按实际值 ÷ 对应目标计算；年度目标逐月累计，0 表示不考核。
          </p>
        </aside>
      </section>
      <section
        id="overview-cities"
        class="overview-cities"
        :aria-label="cityContext ? '销售业绩对比' : '部门经营对比'"
      >
        <slot name="comparison">
          <div class="section-title">
            <h2>部门经营对比</h2>
            <button class="text-button" @click="emit('city')">
              进入部门经营看板 <ArrowRight />
            </button>
          </div>
          <div class="ranking-toolbar">
            <div class="segmented">
              <button :class="{ active: !cityReceipt }" @click="cityReceipt = false">
                本期交易额排名</button
              ><button :class="{ active: cityReceipt }" @click="cityReceipt = true">
                本期到账排名
              </button>
            </div>
            <button
              v-if="cityCount > previewCount"
              type="button"
              class="outline"
              aria-controls="department-comparison-table"
              :aria-expanded="departmentsExpanded"
              @click="departmentsExpanded = !departmentsExpanded"
            >
              {{ departmentsExpanded ? `收起至前 ${previewCount} 名` : `展开全部 ${cityCount} 个部门` }}
            </button>
          </div>
          <div class="overview-table-scroll">
            <table id="department-comparison-table" class="supply-report-table" :class="{ 'with-cohort': !cityReceipt }">
              <thead>
                <tr>
                  <th>排名</th>
                  <th>部门</th>
                  <th>本期{{ cityReceipt ? '到账' : '交易额' }}<small>（万元）</small></th>
                  <th v-if="!cityReceipt">本期回款额<small>（万元）</small></th>
                  <th v-if="!cityReceipt">本期回款率</th>
                  <th>{{ annual ? '上年同期' : '上月同期' }}<small>（万元）</small></th>
                  <th>增减额<small>（万元）</small></th>
                  <th>结清业绩<small>（万元）</small></th>
                  <th>回款指标<small>（万元）</small></th>
                  <th>业绩达成率</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(city, index) in visibleDepartments" :key="city.code">
                  <td>
                    <span
                      :class="['rank', ['gold', 'silver', 'bronze'][index]]"
                      :aria-label="`第${index + 1}名${['，金牌', '，银牌', '，铜牌'][index] || ''}`"
                    >
                      <span v-if="index < 3" class="rank-medal" aria-hidden="true">{{
                        ['🥇', '🥈', '🥉'][index]
                      }}</span>
                      <span v-else>{{ index + 1 }}</span>
                    </span>
                  </td>
                  <th>
                    <button
                      class="city-link"
                      :disabled="['UNKNOWN', 'MULTI', ''].includes(city.code.trim().toUpperCase())"
                      @click="emit('city', city.code)"
                    >
                      {{ city.name }}
                    </button>
                  </th>
                  <td :class="['amount-cell', { cyan: cityReceipt }]">{{ money(city.amount) }}</td>
                  <td v-if="!cityReceipt" class="cohort-amount">{{ money(city.paid) }}</td>
                  <td v-if="!cityReceipt">{{ percentage(rate(city.paid, city.amount)) }}</td>
                  <td>{{ money(city.previous) }}</td>
                  <td
                    :class="{
                      negative:
                        city.previous != null && city.amount != null && city.amount < city.previous,
                    }"
                  >
                    {{
                      city.previous == null || city.amount == null
                        ? '—'
                        : `${city.amount - city.previous > 0 ? '+' : ''}${money(city.amount - city.previous)}`
                    }}
                  </td>
                  <td>{{ money(city.performance) }}</td>
                  <td>{{ city.target === 0 ? '不考核' : money(city.target) }}</td>
                  <td>
                    <div class="city-completion">
                      <b>{{ percentage(rate(city.performance, city.target)) }}</b>
                      <div
                        class="completion-track"
                        role="progressbar"
                        :aria-label="`${city.name}${cityReceipt ? '本期到账' : '交易额'}目标完成进度`"
                        :aria-valuenow="
                          rate(city.performance, city.target) == null
                            ? undefined
                            : Math.min(100, Math.max(0, rate(city.performance, city.target)!))
                        "
                        :aria-valuetext="percentage(rate(city.performance, city.target))"
                        aria-valuemin="0"
                        aria-valuemax="100"
                      >
                        <i
                          :style="{
                            width: `${Math.max(0, Math.min(100, rate(city.performance, city.target) ?? 0))}%`,
                            background: completionGradient(rate(city.performance, city.target)).css,
                          }"
                        />
                      </div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="!cityRows.length" class="empty-data">当前范围暂无部门数据</p>
          </div>
          <div class="ranking-footer">
            <div>
              <span>本期回款及回款率按本期订单统计；本期到账按到账日期统计，包含历史订单。</span>
              <p v-if="nonCitySummary" class="section-description">
                未纳入部门榜：{{ nonCitySummary }}；仍计入全国总额。
              </p>
            </div>
            <span>共 {{ cityCount }} 个部门</span>
          </div>
        </slot>
      </section>
      <section id="overview-customers" class="overview-customers-products" aria-label="客户与商品">
        <article>
          <h2>客户分析</h2>
          <div class="customer-metrics">
            <div>
              <strong>{{ count(customers) }}</strong
              ><span>成交客户（家）</span>
            </div>
            <div>
              <strong>{{ count(repeat) }}</strong
              ><span>复购客户（家）</span>
            </div>
            <div>
              <strong>{{ percentage(repeatRate) }}</strong
              ><span>复购率</span>
            </div>
            <div>
              <strong>{{ count(newCustomers) }}</strong
              ><span>新增合作客户（家）</span>
            </div>
          </div>
          <p class="section-description">
            新增合作：本期首次有效下单。{{
              annual
                ? '年度复购为各月复购客户的全年去重人数。'
                : '复购：本月下单且月初前已有有效订单。'
            }}
          </p>
        </article>
        <article ref="rankingSection">
          <div class="section-title">
            <h2>商品贡献</h2>
            <div class="segmented small">
              <button :class="{ active: !categoryMode }" @click="selectRanking(false)">商品</button
              ><button :class="{ active: categoryMode }" @click="selectRanking(true)">品类</button>
            </div>
          </div>
          <p v-if="lazyRanking && activeRanking?.status === 'loading'" class="empty-data" role="status">
            正在读取排名…
          </p>
          <p v-else-if="lazyRanking && activeRanking?.status === 'error'" class="empty-data" role="alert">
            {{ activeRanking.message }}
            <button class="text-button" @click="loadRanking(rankingKind)">重试</button>
          </p>
          <table v-if="!lazyRanking || activeRanking?.status === 'ready'" class="supply-report-table product-table">
            <thead>
              <tr>
                <th>{{ categoryMode ? '品类' : '商品名称' }}</th>
                <th>订货行金额（{{ amountUnit }}）</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="product in products" :key="product.dimensionCode">
                <td>{{ product.dimensionName }}</td>
                <td>{{ money(product.salesAmount) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="(!lazyRanking || activeRanking?.status === 'ready') && !products.length" class="empty-data">
            {{ categoryMode ? '暂无品类数据' : '暂无商品数据' }}
          </p>
          <p class="section-description">未扣整单优惠；显示金额前6项，不能与折后交易额直接核平。</p>
        </article>
      </section>
      <section id="overview-receipts" class="overview-receipts" aria-label="回款分析">
        <h2>回款分析</h2>
        <div class="receipt-metrics">
          <article class="receipt-rate">
            <h3>本期回款率</h3>
            <div
              role="img"
              :aria-label="`本期回款率 ${percentage(rate(metric('paid_amount'), metric('sales_amount')))}`"
            >
              <EchartsChart :option="collectionDonut(snapshot.current)" :height="210" />
            </div>
            <div class="collection-basis">
              <p>
                <span>本期订单额</span
                ><b
                  >{{ money(metric('sales_amount')) }}<small>{{ amountUnit }}</small></b
                >
              </p>
              <p>
                <span>本期回款额</span
                ><b
                  :style="{
                    color: completionGradient(rate(metric('paid_amount'), metric('sales_amount')))
                      .end,
                  }"
                  >{{ money(metric('paid_amount')) }}<small>{{ amountUnit }}</small></b
                >
              </p>
            </div>
            <p class="collection-note">含这些订单在后续月份收到的款</p>
          </article>
          <article>
            <h3>本期到账</h3>
            <button
              v-if="cityContext"
              class="receipt-detail-button cyan"
              aria-label="查看本期到账明细"
              :disabled="loading"
              @click="receiptDetail = 'receipts'"
            >
              <strong
                >{{ money(metric('receipt_amount')) }}<small>{{ amountUnit }}</small></strong
              >
            </button>
            <strong v-else class="cyan"
              >{{ money(metric('receipt_amount')) }}<small>{{ amountUnit }}</small></strong
            >
            <p>按到账日期统计，不论订单在哪个月成交。</p>
          </article>
          <article>
            <h3>本期回款</h3>
            <strong
              >{{ money(metric('paid_amount')) }}<small>{{ amountUnit }}</small></strong
            >
            <p>筛选本期订单，累计到账截至查询快照，包含后续月份回款。</p>
          </article>
          <article>
            <h3>本期订单未回款</h3>
            <button
              v-if="cityContext"
              class="receipt-detail-button"
              aria-label="查看本期订单未回款明细"
              :disabled="loading"
              @click="receiptDetail = 'unpaid'"
            >
              <strong
                >{{ money(metric('unpaid_amount')) }}<small>{{ amountUnit }}</small></strong
              >
            </button>
            <strong v-else
              >{{ money(metric('unpaid_amount')) }}<small>{{ amountUnit }}</small></strong
            >
            <p>同批订单截至查询快照的未收款，不等于全部历史欠款。</p>
          </article>
        </div>
      </section>
      <footer class="overview-footer">
        <span
          >{{ snapshot.trust?.overallDescription || '数据来源状态未就绪' }} · 查询时间
          {{ businessDateTime(snapshot.current.generatedAt) }}</span
        ><button class="text-button" @click="showDefinitions = true">
          查看统计口径 <ArrowRight />
        </button>
      </footer>
    </template>
    <el-dialog
      v-model="showDefinitions"
      :title="cityContext ? '部门经营统计口径' : '经营总览统计口径'"
      width="min(680px, 92vw)"
      append-to-body
      ><div class="overview-definitions">
        <p>
          本期回款指所选期间订单的累计回款，包含后续月份收到的款；回款和到账均包含待财务确认及已确认金额；本期回款率
          = 本期回款 ÷
          本期交易额。交易额按有效订单日期统计折后订单金额；本期到账按实际到账日期统计，包含任意历史月份订单在所选期间到账的金额。
        </p>
        <p>
          只选年份：按全年范围查询，趋势按月；选月份：1–7日、8–14日、15–21日、22日至月底。正在发生的期间按当前截止日对齐比较，未来时间留空。
        </p>
        <p>
          新增合作客户在期间内首次有效下单；复购客户在本月下单且月初前已有有效订单。年度复购为各月符合复购条件的客户全年去重。
        </p>
        <p>
          部门名单来自部门管理中销售部下的启用部门，包含零成交部门。交易额及本期到账均沿用订单历史部门；已冻结订单优先使用冻结部门，冻结部门缺失时使用冻结地区，未冻结订单按原始订单地区映射部门。人员调动不改变历史部门。无法确定部门的记录单独列示，不计入部门榜，但保留在全国总额中。目标按授权部门汇总，年度累计12个月；历史年度使用当前开通部门名单。
        </p>
        <p v-if="cityContext">
          销售交易额及本期回款按订单销售汇总；本期到账优先按回款经办人，缺失时按客户当前归属业务员汇总，均限定所选部门。个人月目标优先采用已配置值；未配置时交易额默认40,000元、到账默认20,000元，年度按12个月累计。
        </p>
        <p>
          部门成交客户不能直接相加替代全国去重客户。查询成功不代表来源已完整同步，缺失数据保持未知。
        </p>
      </div></el-dialog
    >
    <BiReceiptDetails
      v-if="receiptDetail && snapshot && cityContext"
      :kind="receiptDetail"
      :query="{ ...snapshot.query, from: snapshot.current.from, to: snapshot.current.to }"
      :city-name="cityContext.name"
      @close="receiptDetail = null"
    />
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, FullScreen, Refresh } from '@element-plus/icons-vue'
import { getOperatingOverviewRanking, type OverviewRankingKind, type SupplyDashboardProductSalesItem } from '@/api/core/bi'
import BiDepartmentFilters from './BiDepartmentFilters.vue'
import { settledTotal } from '../sales-dashboard-model'
import { useDashboardFilters } from '../department-filters'
import { businessDate, businessDateTime } from '@/utils/business-date'
import {
  changeLabel,
  count,
  finite,
  meetingMetric,
  money as moneyWan,
  moneyYuan,
  percentage,
  rate,
  type MeetingSnapshot,
} from '../meeting-model'
import {
  aggregateGoals,
  collectionDonut,
  completionGradient,
  overviewLine,
  overviewPeriods,
  targetGauge,
} from '../overview-model'
import EchartsChart from './EchartsChart.vue'
import BiReceiptDetails from './BiReceiptDetails.vue'
import { biErrorMessage } from '../bi-error'

const departmentScope = useDashboardFilters()
const receiptDetail = ref<'receipts' | 'unpaid' | null>(null)

const props = defineProps<{
  snapshot: MeetingSnapshot | null
  year: number
  selectedMonth: number | null
  scopeLabel: string
  loading: boolean
  error: string
  initialPage?: number
  cityContext?: { code: string; name: string; options: { code: string; name: string }[] }
}>()
const emit = defineEmits<{
  period: [year: number, month: number | null]
  refresh: []
  city: [code?: string]
}>()
const amountUnit = computed(() => (props.cityContext ? '元' : '万元'))
const shortAmountUnit = computed(() => (props.cityContext ? '元' : '万'))
const money = (value: number | null | undefined) =>
  props.cityContext ? moneyYuan(value) : moneyWan(value)
const root = ref<HTMLElement | null>(null)
const today = businessDate(new Date()),
  thisYear = Number(today.slice(0, 4)),
  thisMonth = Number(today.slice(5, 7))
const years = Array.from({ length: thisYear - 1999 }, (_, i) => thisYear - i)
const annual = computed(() => props.selectedMonth == null)
const receiptMode = ref(false),
  cityReceipt = ref(false),
  departmentsExpanded = ref(false),
  categoryMode = ref(false),
  showDefinitions = ref(false),
  activeSection = ref(0)
const sections = computed(() => [
  { id: 'overview-summary', label: '概览' },
  { id: 'overview-trend', label: '趋势与目标' },
  { id: 'overview-cities', label: props.cityContext ? '销售业绩' : '部门对比' },
  { id: 'overview-customers', label: '客户与商品' },
  { id: 'overview-receipts', label: '回款分析' },
])
const metric = (code: string) => meetingMetric(props.snapshot?.current, code)
const comparisonLabel = computed(() => (annual.value ? '较上年同期' : '较上月同期'))
const cutoff = computed(() => (props.snapshot ? businessDate(props.snapshot.current.to) : '—'))
const periodLabel = computed(() =>
  props.snapshot
    ? `${businessDate(props.snapshot.current.from)} — ${cutoff.value}`
    : `${props.year}年${props.selectedMonth ? `${props.selectedMonth}月` : '全年'}`,
)
const previousLabel = computed(() =>
  props.snapshot
    ? `${businessDate(props.snapshot.previousQuery.from!)} — ${businessDate(props.snapshot.previousQuery.to!)}`
    : '',
)
const partial = computed(() => {
  try {
    return overviewPeriods(props.year, props.selectedMonth).partial
  } catch {
    return false
  }
})
const analysisReady = computed(() => metric('sales_amount') != null)
const analysis = computed(() => props.snapshot?.current.operatingDetails ?? props.snapshot?.analysis)
const previousAnalysis = computed(
  () => props.snapshot?.previous?.operatingDetails ?? props.snapshot?.previousAnalysis,
)
const customers = computed(() =>
  analysisReady.value
    ? finite(analysis.value?.customerRetention?.orderingCustomerCount)
    : null,
)
const repeat = computed(() =>
  analysisReady.value
    ? finite(
        annual.value
          ? analysis.value?.customerRetention?.annualReturningCustomerCount
          : analysis.value?.customerRetention?.returningCustomerCount,
      )
    : null,
)
const newCustomers = computed(() =>
  analysisReady.value
    ? finite(analysis.value?.customerRetention?.newCustomerCount)
    : null,
)
const repeatRate = computed(() => rate(repeat.value, customers.value))
const kpis = computed(() =>
  [
    { code: 'sales_amount', label: '本期交易额' },
    { code: 'receipt_amount', label: '本期到账' },
    { code: 'cooperated_customer_count', label: '成交客户' },
    { code: 'order_count', label: '订单数' },
  ].map((row) => ({
    ...row,
    value: metric(row.code),
    previous: meetingMetric(props.snapshot?.previous, row.code),
  })),
)
const goals = computed(() => aggregateGoals(analysis.value, props.selectedMonth))
function departmentActual(metricCode: string) {
  const rows = props.snapshot?.current.cityTargetCompletions?.filter(
    (item) => item.metricCode === metricCode,
  )
  return rows?.length && rows.every((item) => item.actualValue != null)
    ? rows.reduce((sum, item) => sum + Number(item.actualValue), 0)
    : null
}
const settledPerformance = computed(() => props.cityContext
  ? settledTotal(props.snapshot?.personalGoals?.people)
  : departmentActual('RECEIPT_AMOUNT'))
const goalCards = computed(() => [
  {
    key: 'contactedStore',
    label: '建联门店数',
    money: false,
    actual: null,
    target: goals.value?.contactedStore ?? null,
    note: '当月新增企微建联门店；完成数待接入首次建联记录',
  },
  {
    key: 'orderedStore',
    label: '有效门店数',
    money: false,
    actual: customers.value,
    target: goals.value?.orderedStore ?? null,
    note: '本期有下单的去重合作门店',
  },
  {
    key: 'yangzhangguiSales',
    label: '杨掌柜品牌销售额',
    money: true,
    actual: departmentActual('YANGZHANGGUI_SALES_AMOUNT'),
    target: goals.value?.yangzhangguiSales ?? null,
    note: '本期杨掌柜品牌商品销售额',
  },
  {
    key: 'sales',
    label: '销售总额',
    money: true,
    actual: metric('sales_amount'),
    target: goals.value?.sales ?? null,
    note: '人事设置的销售总额目标',
  },
  {
    key: 'receipt',
    label: '结清业绩 / 回款指标',
    money: true,
    actual: settledPerformance.value,
    target: goals.value?.receipt ?? null,
    note: '订单结清当期按各回款人的贡献计入，除以人事回款指标计算达成率',
  },
])
const chart = computed(() =>
  overviewLine(
    props.snapshot?.current || null,
    props.snapshot?.previous || null,
    annual.value,
    receiptMode.value,
    !!props.cityContext,
  ),
)
const allCityRows = computed(() => {
  const rows = new Map<
    string,
    {
      code: string
      name: string
      amount: number | null
      previous: number | null
      paid: number | null
      performance: number | null
      target: number | null
    }
  >()
  const current = props.snapshot?.current,
    previous = props.snapshot?.previous
  const ready = cityReceipt.value
    ? analysis.value?.cityReceipts != null && metric('receipt_amount') != null
    : metric('sales_amount') != null
  const comparisonReady = cityReceipt.value
    ? previousAnalysis.value?.cityReceipts != null &&
      meetingMetric(previous, 'receipt_amount') != null
    : meetingMetric(previous, 'sales_amount') != null
  const ensure = (code: string, name: string) => {
    if (!rows.has(code))
      rows.set(code, {
        code,
        name,
        amount: ready ? 0 : null,
        previous: comparisonReady ? 0 : null,
        paid: metric('paid_amount') != null ? 0 : null,
        performance: null,
        target: null,
      })
    return rows.get(code)!
  }
  departmentScope?.options.value?.departments.forEach(dept => {
    if ((dept.parentCode || '') === (props.snapshot?.query.regionCode || '')) ensure(dept.code, dept.name)
  })
  goals.value?.cities.forEach((city) => {
    ensure(city.code, city.name).target = city.receipt
  })
  current?.cityTargetCompletions?.forEach((row) => {
    if (row.metricCode === 'RECEIPT_AMOUNT') ensure(row.dimensionCode, row.dimensionName).performance = row.actualValue
  })
  if (cityReceipt.value) {
    analysis.value?.cityReceipts?.forEach((row) => {
      ensure(row.regionCode, row.regionName || row.regionCode).amount = ready
        ? row.receiptAmount
        : null
    })
    previousAnalysis.value?.cityReceipts?.forEach((row) => {
      ensure(row.regionCode, row.regionName || row.regionCode).previous = comparisonReady
        ? row.receiptAmount
        : null
    })
  } else {
    current?.citySalesRanking?.forEach((row) => {
      const city = ensure(row.dimensionCode, row.dimensionName)
      city.amount = ready ? row.salesAmount : null
      city.paid = ready && metric('paid_amount') != null ? finite(row.paidAmount) : null
    })
    previous?.citySalesRanking?.forEach((row) => {
      ensure(row.dimensionCode, row.dimensionName).previous = comparisonReady
        ? row.salesAmount
        : null
    })
  }
  return [...rows.values()].sort(
    (a, b) => (b.amount ?? -Infinity) - (a.amount ?? -Infinity) || a.name.localeCompare(b.name),
  )
})
const visibleDepartmentCodes = computed(() => new Set(departmentScope?.options.value?.departments
  .filter(dept => (dept.parentCode || '') === (props.snapshot?.query.regionCode || ''))
  .map(dept => dept.code)))
const cityRows = computed(() => {
  const selected = departmentScope?.options.value?.departments.find(d => d.code === props.snapshot?.query.regionCode)
  if (selected && !props.cityContext) {
    const code = cityReceipt.value ? 'receipt_amount' : 'sales_amount'
    return [{ code: selected.code, name: selected.name, amount: metric(code),
      previous: meetingMetric(props.snapshot?.previous, code), paid: metric('paid_amount'),
      performance: settledPerformance.value, target: goals.value?.receipt ?? null }]
  }
  return allCityRows.value.filter((city) => departmentScope?.options.value
    ? visibleDepartmentCodes.value.has(city.code)
    : goals.value?.cities.has(city.code))
})
const cityCount = computed(() => cityRows.value.length)
const nonCitySummary = computed(() =>
  allCityRows.value
    .filter(
      (city) =>
        goals.value &&
        (departmentScope ? ['UNKNOWN', 'OUTSIDE_CITY', 'MULTI'].includes(city.code) : !goals.value.cities.has(city.code)) &&
        city.amount != null &&
        city.amount !== 0,
    )
    .map((city) => `${city.name} ${money(city.amount)} 万元`)
    .join('；'),
)
const previewCount = 8
const visibleDepartments = computed(() =>
  departmentsExpanded.value ? cityRows.value : cityRows.value.slice(0, previewCount),
)
type RankingState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; rows: SupplyDashboardProductSalesItem[] }
const rankingSection = ref<HTMLElement | null>(null)
const rankingVisible = ref(false)
const rankings = ref<Partial<Record<OverviewRankingKind, RankingState>>>({})
const rankingKind = computed<OverviewRankingKind>(() => (categoryMode.value ? 'CATEGORY' : 'PRODUCT'))
const lazyRanking = computed(() =>
  props.cityContext ? !!props.snapshot?.deferRankings : !!props.snapshot?.current.operatingDetails,
)
const rankingQuery = computed(() => (props.loading || !lazyRanking.value ? null : props.snapshot?.query ?? null))
const activeRanking = computed(() => rankings.value[rankingKind.value])
const products = computed(() => {
  if (lazyRanking.value) return activeRanking.value?.status === 'ready' ? activeRanking.value.rows : []
  return (categoryMode.value
    ? props.snapshot?.current.categorySalesRanking
    : props.snapshot?.current.productSalesRanking)?.slice(0, 6) ?? []
})
let rankingRequest = new AbortController()

watch(rankingQuery, () => {
  rankingRequest.abort()
  rankingRequest = new AbortController()
  rankings.value = {}
})
watch(rankingSection, (section, _, onCleanup) => {
  rankingVisible.value = false
  if (!section || !lazyRanking.value) return
  if (typeof IntersectionObserver === 'undefined') {
    rankingVisible.value = true
    return
  }
  const observer = new IntersectionObserver(
    ([entry]) => { rankingVisible.value = entry?.isIntersecting === true },
    { root: root.value },
  )
  observer.observe(section)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
watch([rankingQuery, rankingVisible, rankingKind], ([query, visible, kind]) => {
  if (query && visible) void loadRanking(kind)
}, { flush: 'post' })
onBeforeUnmount(() => rankingRequest.abort())

async function loadRanking(kind: OverviewRankingKind) {
  const query = rankingQuery.value
  const status = rankings.value[kind]?.status
  if (!query || status === 'loading' || status === 'ready') return
  const signal = rankingRequest.signal
  rankings.value[kind] = { status: 'loading' }
  try {
    const rows = await getOperatingOverviewRanking(query, kind, {
      cacheBypass: props.snapshot?.cacheBypass,
      errorFeedback: 'inline',
      signal,
    })
    if (!signal.aborted && rankingQuery.value === query) rankings.value[kind] = { status: 'ready', rows }
  } catch (reason) {
    if (!signal.aborted && rankingQuery.value === query) {
      rankings.value[kind] = { status: 'error', message: biErrorMessage(reason, '排名读取失败') }
    }
  }
}
function selectRanking(category: boolean) {
  categoryMode.value = category
  rankingVisible.value = true
}
async function toggleFullscreen() {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await root.value?.requestFullscreen?.()
}
function selectYear(event: Event) {
  const year = Number((event.target as HTMLSelectElement).value)
  emit(
    'period',
    year,
    year === thisYear && (props.selectedMonth || 0) > thisMonth ? null : props.selectedMonth,
  )
}
function selectMonth(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  emit('period', props.year, value ? Number(value) : null)
}
function go(index: number) {
  activeSection.value = index
  const el = root.value?.querySelector<HTMLElement>(`#${sections.value[index]?.id}`)
  if (el && root.value)
    root.value.scrollTo({
      top: index === 0 ? 0 : Math.max(0, el.offsetTop - 56),
      behavior: 'smooth',
    })
}
function onScroll() {
  if (!root.value) return
  if (
    root.value.scrollTop > 0 &&
    root.value.scrollTop + root.value.clientHeight >= root.value.scrollHeight - 2
  ) {
    activeSection.value = sections.value.length - 1
    return
  }
  const top = root.value.scrollTop + 80
  let index = 0
  sections.value.forEach((section, position) => {
    const el = root.value?.querySelector<HTMLElement>(`#${section.id}`)
    if (el != null && el.offsetTop <= top) index = position
  })
  activeSection.value = Math.max(0, index)
}
let initialSectionApplied = false
watch(
  () => props.loading,
  async (loading) => {
    if (loading || !props.snapshot) return
    await nextTick()
    if (!initialSectionApplied && props.initialPage) go(props.initialPage)
    initialSectionApplied = true
  },
  { immediate: true },
)
onActivated(() => {
  void nextTick(() => window.dispatchEvent(new Event('resize')))
})
</script>

<style lang="scss" src="../overview-board.scss" />
