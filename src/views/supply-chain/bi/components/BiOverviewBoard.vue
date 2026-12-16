<template>
  <main
    ref="root"
    class="bi-overview"
    :class="{ 'is-city-overview': cityContext }"
    :aria-busy="loading"
    @scroll.passive="onScroll"
  >
    <div class="overview-hero">
      <div class="overview-container">
        <header class="overview-header">
          <div class="overview-heading">
            <h1>{{ cityContext ? '部门经营' : '经营总览' }}</h1>
            <span class="scope-pill">{{ scopeLabel }}</span>
          </div>
          <div class="overview-filters">
            <BiDepartmentFilters :period="snapshot?.query.from && snapshot.query.to ? { from: snapshot.query.from, to: snapshot.query.to } : undefined" />
            <div class="bi-scope-field bi-scope-dark period-tree-field">
              <el-tree-select
                :model-value="periodTreeValue"
                :data="periodTreeOptions"
                :props="{ label: 'label', children: 'children' }"
                :default-expanded-keys="defaultExpandedPeriodKeys"
                popper-class="bi-scope-tree-popper bi-period-tree-popper"
                :show-arrow="false"
                node-key="value"
                check-strictly
                clearable
                :render-after-expand="false"
                aria-label="统计周期"
                placeholder="全部时间"
                class="bi-period-select"
                @update:model-value="selectPeriodTree"
              />
            </div>
            <div class="toolbar-actions">
              <button
                class="icon-button"
                aria-label="刷新经营数据"
                title="刷新经营数据"
                :disabled="loading"
                @click="emit('refresh')"
              >
                <Refresh />
              </button>
              <button
                class="icon-button"
                :aria-label="cityContext ? '全屏部门看板' : '全屏经营总览'"
                :title="cityContext ? '全屏部门看板' : '全屏经营总览'"
                @click="toggleFullscreen"
              >
                <FullScreen />
              </button>
            </div>
          </div>
          <p class="overview-period">
            {{ periodLabel }}
            <span v-if="snapshot && previousLabel">· 对比 {{ previousLabel }}</span>
            <span v-if="snapshot">· 数据范围截至 {{ cutoff }}</span>
          </p>
        </header>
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
        <section v-if="!loading && !error && snapshot" id="overview-summary" class="overview-kpis" aria-label="经营指标">
          <article
            v-for="(kpi, index) in kpis"
            :key="kpi.code"
            :class="[
              'kpi-card',
              { 'is-hero': index === 0, 'is-finance': index === 1 || index === 2, 'is-ops': index >= 3 },
            ]"
          >
            <div class="kpi-head">
              <div class="kpi-title-wrap">
                <span class="kpi-dot" :class="`dot-${index}`" aria-hidden="true" />
                <h2>{{ kpi.label }}</h2>
              </div>
              <span
                v-if="kpi.code !== 'settledPerformance' && !allTime"
                :class="['kpi-delta', kpiDeltaClass(kpi.value, kpi.previous)]"
                :title="comparisonLabel"
              >
                <span v-if="kpiDeltaClass(kpi.value, kpi.previous) === 'is-up'" aria-hidden="true">↑</span>
                <span v-else-if="kpiDeltaClass(kpi.value, kpi.previous) === 'is-down'" aria-hidden="true">↓</span>
                {{ changeLabel(kpi.value, kpi.previous) }}
              </span>
              <span
                v-else-if="settledGoalRate != null"
                class="kpi-delta is-goal"
                title="绩效回款达成率"
              >
                达成 {{ percentage(settledGoalRate) }}
              </span>
            </div>
            <p :class="['kpi-value', { blue: index === 0, cyan: kpi.code === 'settledPerformance' }]">
              {{ index < 3 ? moneyWan(kpi.value) : count(kpi.value)
              }}<small>{{ index < 3 ? '万元' : index === 3 ? '家' : '单' }}</small>
            </p>
            <div v-if="index === 0 && salesGoalRate != null" class="kpi-mini-progress">
              <div class="kpi-mini-track">
                <i :style="{ width: `${Math.max(0, Math.min(100, salesGoalRate))}%` }" />
              </div>
              <span>目标达成 <b>{{ percentage(salesGoalRate) }}</b></span>
            </div>
            <div v-if="index === 2 && settledGoalRate != null" class="kpi-mini-progress is-cyan">
              <div class="kpi-mini-track">
                <i :style="{ width: `${Math.max(0, Math.min(100, settledGoalRate))}%` }" />
              </div>
              <span>回款目标 <b>{{ moneyWan(goals?.receipt) }}</b> 万元</span>
            </div>
            <div v-if="index === 3" class="repeat-inline">
              复购客户 <b>{{ count(repeat) }}</b> 家
              <span>复购率 <b>{{ percentage(repeatRate) }}</b></span>
            </div>
            <p v-if="kpi.code !== 'settledPerformance' && !allTime" class="kpi-comparison">
              {{ comparisonLabel }}
              <b v-if="kpi.previous != null">
                {{ index < 3 ? `${moneyWan(kpi.previous)} 万` : count(kpi.previous) }}
              </b>
            </p>
            <p v-if="index === 1" class="metric-note">按到账日期，包含历史订单本期到账</p>
            <p v-if="kpi.code === 'settledPerformance'" class="metric-note">按结清日期计入，含以前月份到账的贡献</p>
          </article>
        </section>
      </div>
    </div>
    <div v-if="loading" class="overview-container">
      <div class="overview-skeleton" role="status" aria-label="正在读取经营数据">
        <div class="sk-row">
          <div class="sk-panel sk-lg" />
          <div class="sk-panel sk-sm" />
        </div>
        <div class="sk-panel sk-wide" />
      </div>
    </div>
    <div v-else-if="error" class="overview-container">
      <div class="overview-state is-error" role="alert">
        {{ error }} <button @click="emit('refresh')">重新读取</button>
      </div>
    </div>
    <div v-else-if="snapshot" class="overview-body overview-container">
      <p
        v-if="snapshot.analysisError || snapshot.comparisonError"
        class="overview-notice"
        role="status"
      >
        {{ snapshot.analysisError || snapshot.comparisonError }}；缺失指标显示为 —。
      </p>
      <section id="overview-trend" class="overview-trend-goals" aria-label="趋势与指标">
        <article class="overview-trend">
          <div class="section-title">
            <h2>{{ allTime ? '年度' : annual ? '每月' : '每日' }}{{ receiptMode ? '到账' : '交易额' }}趋势</h2>
            <div class="segmented" role="group" aria-label="趋势指标">
              <button :class="{ active: !receiptMode }" :aria-pressed="!receiptMode" @click="receiptMode = false">
                交易额
              </button>
              <button :class="{ active: receiptMode }" :aria-pressed="receiptMode" @click="receiptMode = true">
                本期到账
              </button>
            </div>
          </div>
          <div class="trend-summary-bar">
            <div class="trend-summary">
              <span>本期合计</span>
              <strong :class="receiptMode ? 'cyan' : 'blue'"
                >{{ money(metric(receiptMode ? 'receipt_amount' : 'sales_amount'))
                }}<small>{{ amountUnit }}</small></strong
              >
            </div>
            <div v-if="trendCompareSummary" class="trend-compare-chips">
              <span class="trend-chip">
                {{ annual ? '上年同期' : '上月同期' }}
                <b>{{ money(trendCompareSummary.previous) }}{{ shortAmountUnit }}</b>
              </span>
              <span :class="['trend-chip', 'is-delta', trendCompareSummary.deltaClass]">
                {{ trendCompareSummary.deltaText }}
              </span>
            </div>
          </div>
          <div class="trend-chart-scroll" :class="{ 'is-history': allTime }">
            <EchartsChart :option="chart" :height="360" />
          </div>
          <p v-if="trendNote" class="trend-notes">{{ trendNote }}</p>
        </article>
        <aside class="overview-goals" aria-label="指标达成">
          <h2>{{ allTime ? '累计' : annual ? '年度' : '本月' }}指标达成</h2>
          <p class="section-description">
            {{
              goals
                ? cityContext
                  ? `${cityContext.name} · ${allTime ? '历史累计' : annual ? '12个月累计' : '部门指标'}`
                  : `覆盖 ${goals.cityCount} 个部门 · ${allTime ? '历史累计' : annual ? '12个月累计' : '按部门汇总'}`
                : '指标覆盖范围暂未就绪'
            }}
          </p>
          <div class="goal-grid">
            <article
              v-for="goal in goalCards"
              :key="goal.key"
              class="overview-goal"
              :class="{ 'is-exempt': goal.target === 0 }"
            >
              <div class="goal-head">
                <h3 :title="goal.note">{{ goal.label }}</h3>
                <div
                  class="goal-rate-badge"
                  role="img"
                  :aria-label="`${goal.label}指标达成率 ${percentage(rate(goal.actual, goal.target))}`"
                >
                  <span v-if="goal.target === 0" class="goal-exempt-tag">不考核</span>
                  <strong
                    v-else
                    :style="{ color: completionGradient(rate(goal.actual, goal.target), 'light').end }"
                  >
                    {{ percentage(rate(goal.actual, goal.target)) }}
                  </strong>
                </div>
              </div>
              <div class="goal-values-row">
                <p class="goal-values">
                  <strong :class="goal.key === 'receipt' ? 'cyan' : 'blue'">{{
                    goal.unit === '元' ? money(goal.actual) : count(goal.actual)
                  }}</strong>
                  <span>{{ goal.unit === '元' ? amountUnit : '家' }}</span>
                </p>
                <p class="goal-meta">
                  <span
                    >目标 {{ goal.unit === '元' ? money(goal.target) : count(goal.target)
                    }}{{ goal.unit === '元' ? shortAmountUnit : '家' }}</span
                  >
                  <span v-if="goal.target !== 0 && goal.actual != null && goal.target != null">
                    {{ goal.actual >= goal.target ? '超额' : '差额' }}
                    {{
                      goal.unit === '元'
                        ? money(Math.abs(goal.actual - goal.target))
                        : count(Math.abs(goal.actual - goal.target))
                    }}{{ goal.unit === '元' ? shortAmountUnit : '家' }}
                  </span>
                  <span v-else-if="goal.target !== 0">数据暂未就绪</span>
                </p>
              </div>
              <div v-if="goal.target !== 0" class="goal-bar-track" aria-hidden="true">
                <i
                  :style="{
                    width: `${Math.max(0, Math.min(100, rate(goal.actual, goal.target) ?? 0))}%`,
                    background: completionGradient(rate(goal.actual, goal.target), 'light').css,
                  }"
                />
              </div>
            </article>
          </div>
          <p class="goal-explanation">
            <span v-if="snapshot?.query.customerRegionCode">实际值按所选客户地区统计，指标取部门完整指标。</span>各项达成率按实际值除以对应人事指标计算。绩效回款对应回款指标。年度指标逐月累计，0 表示不考核。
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
          <div v-if="cityHighlights" class="city-highlights" aria-label="部门经营亮点">
            <div class="highlight-item">
              <span class="highlight-label">领跑部门</span>
              <strong>{{ cityHighlights.leader.name }}</strong>
              <span class="highlight-val blue">{{ moneyYuan(cityHighlights.leader.amount) }} 元</span>
            </div>
            <div v-if="cityHighlights.fastest" class="highlight-item">
              <span class="highlight-label">增长最快</span>
              <strong>{{ cityHighlights.fastest.name }}</strong>
              <span class="highlight-val positive">+{{ moneyYuan(cityHighlights.fastest.delta) }} 元</span>
            </div>
            <div v-if="cityHighlights.bestCompletion" class="highlight-item">
              <span class="highlight-label">绩效达成领先</span>
              <strong>{{ cityHighlights.bestCompletion.name }}</strong>
              <span class="highlight-val cyan">{{ percentage(cityHighlights.bestCompletion.completion) }}</span>
            </div>
            <div class="highlight-item">
              <span class="highlight-label">活跃部门</span>
              <strong>{{ cityHighlights.activeCount }} / {{ cityCount }}</strong>
              <span class="highlight-val">本期有成交</span>
            </div>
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
                  <th class="performance-value">绩效回款<small>（元）</small></th>
                  <th>本期{{ cityReceipt ? '到账' : '交易额' }}<small>（元）</small></th>
                  <th v-if="!cityReceipt">本期回款额<small>（元）</small></th>
                  <th v-if="!cityReceipt">本期回款率</th>
                  <th>{{ annual ? '上年同期' : '上月同期' }}<small>（元）</small></th>
                  <th>增减额<small>（元）</small></th>
                  <th>回款指标<small>（元）</small></th>
                  <th>绩效达成率</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(city, index) in visibleDepartments"
                  :key="city.code"
                  :class="{ 'is-top-row': index < 3 }"
                >
                  <td>
                    <span
                      :class="['rank', ['gold', 'silver', 'bronze'][index]]"
                      :aria-label="`第${index + 1}名`"
                    >
                      {{ index + 1 }}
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
                  <td class="performance-value">{{ moneyYuan(city.performance) }}</td>
                  <td :class="['amount-cell', { cyan: cityReceipt }]">{{ moneyYuan(city.amount) }}</td>
                  <td v-if="!cityReceipt" class="cohort-amount">{{ moneyYuan(city.paid) }}</td>
                  <td v-if="!cityReceipt">
                    <span :class="['rate-badge', collectionRateClass(rate(city.paid, city.amount))]">
                      {{ percentage(rate(city.paid, city.amount)) }}
                    </span>
                  </td>
                  <td>{{ moneyYuan(city.previous) }}</td>
                  <td
                    :class="{
                      positive:
                        city.previous != null && city.amount != null && city.amount > city.previous,
                      negative:
                        city.previous != null && city.amount != null && city.amount < city.previous,
                    }"
                  >
                    {{
                      city.previous == null || city.amount == null
                        ? '—'
                        : `${city.amount - city.previous > 0 ? '+' : ''}${moneyYuan(city.amount - city.previous)}`
                    }}
                  </td>
                  <td>{{ city.target === 0 ? '不考核' : moneyYuan(city.target) }}</td>
                  <td>
                    <div class="city-completion">
                      <b>{{ percentage(rate(city.performance, city.target)) }}</b>
                      <div
                        class="completion-track"
                        role="progressbar"
                        :aria-label="`${city.name}绩效达成率`"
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
                            background: completionGradient(rate(city.performance, city.target), 'light').css,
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
          <div class="section-title">
            <h2>客户分析</h2>
            <span v-if="repeatRate != null" class="section-badge is-cyan">
              复购率 {{ percentage(repeatRate) }}
            </span>
          </div>
          <div class="customer-metrics">
            <div>
              <strong>{{ count(customers) }}</strong
              ><span>成交客户（家）</span>
            </div>
            <div>
              <strong class="cyan">{{ count(repeat) }}</strong
              ><span>复购客户（家）</span>
            </div>
            <div>
              <strong class="blue">{{ percentage(repeatRate) }}</strong
              ><span>复购率</span>
            </div>
            <div>
              <strong>{{ count(newCustomers) }}</strong
              ><span>新增合作客户（家）</span>
            </div>
          </div>
          <div v-if="customerComposition" class="customer-mix">
            <div class="mix-head">
              <span>成交客户结构</span>
              <span>复购 {{ customerComposition.repeatPct }}% · 新客 {{ customerComposition.newPct }}%</span>
            </div>
            <div class="mix-bar" aria-hidden="true">
              <i class="mix-repeat" :style="{ width: `${customerComposition.repeatPct}%` }" />
              <i class="mix-new" :style="{ width: `${customerComposition.newPct}%` }" />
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
                <th>订货行金额（元）</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(product, idx) in products" :key="product.dimensionCode">
                <td>
                  <div class="product-row-cell">
                    <span :class="['product-rank', { 'is-top': idx < 3 }]">{{ idx + 1 }}</span>
                    <div class="product-row-main">
                      <span class="product-name">{{ product.dimensionName }}</span>
                      <div class="product-bar-track" aria-hidden="true">
                        <i :style="{ width: `${productBarWidth(product.salesAmount)}%` }" />
                      </div>
                    </div>
                  </div>
                </td>
                <td>{{ moneyYuan(product.salesAmount) }}</td>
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
              <EchartsChart :option="collectionDonut(snapshot.current, 'light')" :height="210" />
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
                    color: completionGradient(rate(metric('paid_amount'), metric('sales_amount')), 'light')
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
    </div>
    <el-dialog
      v-model="showDefinitions"
      :title="cityContext ? '部门经营统计口径' : '经营总览统计口径'"
      width="min(680px, 92vw)"
      append-to-body
      ><div class="overview-definitions">
        <p>
          本期回款指所选期间订单的累计回款，包含后续月份收到的款；回款和到账均包含待财务确认及已确认金额；本期回款率
          = 本期回款 ÷
          本期交易额。绩效回款按订单结清时的回款日期计入，多人回款按各自贡献分摊。绩效达成率 = 绩效回款 ÷ 回款指标。交易额按有效订单日期统计折后订单金额；本期到账按实际到账日期统计，包含任意历史月份订单在所选期间到账的金额。
        </p>
        <p>
          选月份时按日展示，与上月相同日期对比。选年份时按月展示，与上年相同月份对比。全部时间按年汇总。完整月份的合计按各自整月统计，趋势仅对比双方都有的日期。
        </p>
        <p>
          新增合作客户在期间内首次有效下单；复购客户在本月下单且月初前已有有效订单。年度复购为各月符合复购条件的客户全年去重。
        </p>
        <p>
          部门名单来自部门管理中销售部下的启用部门，包含零成交部门。交易额及本期到账均沿用订单历史部门；已冻结订单优先使用冻结部门，冻结部门缺失时使用冻结地区，未冻结订单按原始订单地区映射部门。人员调动不改变历史部门。无法确定部门的记录单独列示，不计入部门榜，但保留在全国总额中。目标按授权部门汇总，年度累计12个月；历史年度使用当前开通部门名单。
        </p>
        <p v-if="cityContext">
          销售交易额及本期回款按订单销售汇总；本期到账优先按回款经办人，缺失时按客户当前归属业务员汇总，均限定所选部门。个人回款指标取自人事设置。年度指标累计全年 12 个月，缺少月份时显示“—”。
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
import { businessDate, businessDateTime, businessMonthRange } from '@/utils/business-date'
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
  dashboardIndicators,
  collectionDonut,
  completionGradient,
  overviewLine,
} from '../overview-model'
import EchartsChart from './EchartsChart.vue'
import BiReceiptDetails from './BiReceiptDetails.vue'
import { biErrorMessage } from '../bi-error'

const departmentScope = useDashboardFilters()
const receiptDetail = ref<'receipts' | 'unpaid' | null>(null)

const props = defineProps<{
  snapshot: MeetingSnapshot | null
  year: number | null
  selectedMonth: number | null
  scopeLabel: string
  loading: boolean
  error: string
  initialPage?: number
  cityContext?: { code: string; name: string; options: { code: string; name: string }[] }
}>()
const emit = defineEmits<{
  period: [year: number | null, month: number | null]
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
const allTime = computed(() => props.year == null)
const annual = computed(() => props.year != null && props.selectedMonth == null)
const periodTreeValue = computed(() => {
  if (props.year == null) return 'ALL'
  if (props.selectedMonth == null) return String(props.year)
  return `${props.year}-${String(props.selectedMonth).padStart(2, '0')}`
})
const defaultExpandedPeriodKeys = computed(() => [String(props.year ?? thisYear)])
const periodTreeOptions = computed(() => {
  const yearNodes = Array.from({ length: Math.max(1, thisYear - 2019) }, (_, i) => {
    const y = thisYear - i
    const maxM = y === thisYear ? thisMonth : 12
    const children = Array.from({ length: maxM }, (_, idx) => {
      const m = maxM - idx
      return {
        value: `${y}-${String(m).padStart(2, '0')}`,
        label: `${y}年${m}月`,
      }
    })
    return {
      value: String(y),
      label: `${y}年`,
      children,
    }
  })
  return [{ value: 'ALL', label: '全部时间' }, ...yearNodes]
})
function selectPeriodTree(value: string | undefined | null) {
  if (!value || value === 'ALL') {
    emit('period', null, null)
    return
  }
  const parts = String(value).split('-')
  const selectedYear = Number(parts[0])
  if (!Number.isFinite(selectedYear)) {
    emit('period', null, null)
    return
  }
  const selectedMonth = parts.length > 1 ? Number(parts[1]) : null
  emit('period', selectedYear, selectedMonth && Number.isFinite(selectedMonth) ? selectedMonth : null)
}
const receiptMode = ref(false),
  cityReceipt = ref(false),
  departmentsExpanded = ref(false),
  categoryMode = ref(false),
  showDefinitions = ref(false),
  activeSection = ref(0)
const sections = computed(() => [
  { id: 'overview-summary', label: '概览' },
  { id: 'overview-trend', label: '趋势与指标' },
  { id: 'overview-cities', label: props.cityContext ? '销售业绩' : '部门对比' },
  { id: 'overview-customers', label: '客户与商品' },
  { id: 'overview-receipts', label: '回款分析' },
])
const metric = (code: string) => meetingMetric(props.snapshot?.current, code)
const comparisonLabel = computed(() => (annual.value ? '较上年同期' : '较上月同期'))
const cutoff = computed(() => (props.snapshot ? businessDate(props.snapshot.current.to) : '—'))
const periodLabel = computed(() =>
  allTime.value
    ? '全部历史数据'
    : props.snapshot
      ? `${businessDate(props.snapshot.current.from)} — ${cutoff.value}`
      : `${props.year}年${props.selectedMonth ? `${props.selectedMonth}月` : '全年'}`,
)
const previousLabel = computed(() =>
  !allTime.value && props.snapshot?.previousQuery?.from && props.snapshot?.previousQuery?.to
    ? `${businessDate(props.snapshot.previousQuery.from)} — ${businessDate(props.snapshot.previousQuery.to)}`
    : '',
)
const trendNote = computed(() => {
  if (!props.snapshot || allTime.value) return ''
  const previous = props.snapshot.previous
  const priorCutoff = previous ? businessDate(previous.to) : ''
  const end = annual.value ? `${props.year}-12-31` : businessMonthRange(cutoff.value.slice(0, 7))[1]
  if (cutoff.value < end) {
    return `本期截至 ${cutoff.value}` + (priorCutoff ? `，同期截至 ${priorCutoff}` : '')
  }
  if (annual.value || !priorCutoff || priorCutoff.slice(8) === cutoff.value.slice(8)) return ''
  const days = Math.min(Number(cutoff.value.slice(8)), Number(priorCutoff.slice(8)))
  return `两个月的合计均按整月统计，图中仅对比 1–${days} 日的同期数据。`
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
const kpiDeltaClass = (current: number | null | undefined, previous: number | null | undefined) => {
  if (current == null || previous == null || previous === 0) return 'is-flat'
  if (current > previous) return 'is-up'
  if (current < previous) return 'is-down'
  return 'is-flat'
}
const collectionRateClass = (val: number | null | undefined) => {
  if (val == null) return 'is-muted'
  if (val >= 80) return 'is-high'
  if (val >= 50) return 'is-mid'
  return 'is-low'
}
const salesGoalRate = computed(() =>
  goals.value && goals.value.sales > 0 ? rate(metric('sales_amount'), goals.value.sales) : null,
)
const settledGoalRate = computed(() =>
  goals.value && goals.value.receipt > 0 ? rate(settledPerformance.value, goals.value.receipt) : null,
)
const trendCompareSummary = computed(() => {
  const code = receiptMode.value ? 'receipt_amount' : 'sales_amount'
  const current = metric(code)
  const previous = meetingMetric(props.snapshot?.previous, code)
  if (previous == null) return null
  return {
    previous,
    deltaClass: kpiDeltaClass(current, previous),
    deltaText: changeLabel(current, previous),
  }
})
const customerComposition = computed(() => {
  const total = customers.value
  if (!total || total <= 0) return null
  const rep = Math.max(0, repeat.value ?? 0)
  const neu = Math.max(0, newCustomers.value ?? 0)
  const repeatPct = Math.min(100, Math.round((rep / total) * 100))
  const newPct = Math.min(100 - repeatPct, Math.round((neu / total) * 100))
  return { repeatPct, newPct }
})
const maxProductSales = computed(() =>
  Math.max(...products.value.map((p) => Number(p.salesAmount) || 0), 0),
)
const productBarWidth = (amount: number | null | undefined) => {
  if (!maxProductSales.value || !amount || amount <= 0) return 0
  return Math.max(6, Math.round((amount / maxProductSales.value) * 100))
}
const cityHighlights = computed(() => {
  if (!cityRows.value.length) return null
  const withAmount = cityRows.value.filter((c) => c.amount != null && c.amount > 0)
  if (!withAmount.length) return null
  const leader = withAmount[0]!
  let fastest: { name: string; delta: number } | null = null
  let bestCompletion: { name: string; completion: number } | null = null
  for (const c of cityRows.value) {
    if (c.amount != null && c.previous != null) {
      const delta = c.amount - c.previous
      if (delta > 0 && (!fastest || delta > fastest.delta)) fastest = { name: c.name, delta }
    }
    const comp = rate(c.performance, c.target)
    if (comp != null && (!bestCompletion || comp > bestCompletion.completion)) {
      bestCompletion = { name: c.name, completion: comp }
    }
  }
  return { leader, fastest, bestCompletion, activeCount: withAmount.length }
})
const kpis = computed(() =>
  [
    { code: 'sales_amount', label: '本期交易额' },
    { code: 'receipt_amount', label: '本期到账' },
    { code: 'settledPerformance', label: '绩效回款' },
    { code: 'cooperated_customer_count', label: '成交客户' },
    { code: 'order_count', label: '订单数' },
  ].map((row) => ({
    ...row,
    value: row.code === 'settledPerformance' ? settledPerformance.value : metric(row.code),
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
const goalCards = computed(() => {
  const actuals = {
    sales: metric('sales_amount'),
    receipt: settledPerformance.value,
    yangzhangguiSales: departmentActual('YANGZHANGGUI_SALES_AMOUNT'),
    orderedStore: customers.value,
  }
  return dashboardIndicators.map((indicator) => ({
    ...indicator,
    actual: actuals[indicator.key],
    target: goals.value?.[indicator.key] ?? null,
  }))
})
const chart = computed(() =>
  overviewLine(
    props.snapshot?.current || null,
    props.snapshot?.previous || null,
    allTime.value ? 'year' : annual.value ? 'month' : 'day',
    receiptMode.value,
    !!props.cityContext,
    'light',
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
    .map((city) => `${city.name} ${moneyYuan(city.amount)} 元`)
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
