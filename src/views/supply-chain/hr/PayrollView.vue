<template>
  <div class="supply-page payroll-page payroll-v03-page">
    <div class="page-heading">
      <div class="list-heading-title">
        <SupplyPageTitle>月度薪酬</SupplyPageTitle>
        <SupplyPageHelp>{{ payrollSettlementRule }}未结清订单暂不计入，已确认、已发放工资保留原快照。</SupplyPageHelp>
      </div>
    </div>
    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" />
    <el-alert v-if="summaryError" :title="summaryError" type="error" :closable="false" />
    <el-alert v-if="reviewError" :title="reviewError" type="error" :closable="false" />
    <PayrollRuleReviewPanel
      :reviews="ruleReviews"
      subject="PAYROLL"
      compact
      :can-process="can('hr:payroll:confirm')"
      @locate="locateRuleReview"
      @resolved="load"
    />
    <el-card class="filter-card" shadow="never"
      ><el-form label-position="top" :disabled="batchBusy" @submit.prevent="search"
        ><el-form-item label="薪酬月份"
          ><el-date-picker
            v-model="month"
            type="month"
            value-format="YYYY-MM"
            placeholder="薪酬月份"
            aria-label="薪酬月份"
            :clearable="false" /></el-form-item
        ><el-form-item label="员工姓名"
          ><el-input
            v-model="employeeNameFilter"
            clearable
            placeholder="请输入员工姓名"
            aria-label="员工姓名" /></el-form-item
        ><el-form-item label="员工编号"
          ><el-input
            v-model="employeeCodeFilter"
            clearable
            placeholder="请输入员工编号"
            aria-label="员工编号" /></el-form-item
        ><el-form-item label="部门"
          ><el-tree-select
            v-model="departmentId"
            :data="departmentOptionsTree"
            node-key="id"
            :props="departmentTreeProps"
            check-strictly
            clearable
            filterable
            default-expand-all
            :render-after-expand="false"
            placeholder="全部部门"
            aria-label="部门筛选" /></el-form-item
        ><el-form-item label="薪酬身份"
          ><el-select
            v-model="payrollCategory"
            clearable
            placeholder="全部薪酬身份"
            aria-label="薪酬身份"
          >
            <el-option
              v-for="role in payrollRoles"
              :key="role.value"
              v-bind="role"
            /> </el-select></el-form-item
        ><el-form-item class="filter-actions"
          ><el-button type="primary" native-type="submit" :loading="loading">查询</el-button
          ><el-button @click="reset">重置</el-button></el-form-item
        ></el-form
      ></el-card
    >
    <el-alert
      v-if="month >= thisMonth()"
      title="当前或未来月份仅供预核算，月份结束后才能确认发放。"
      type="info"
      :closable="false"
    />
    <PayrollPreparationPanel
      ref="preparationPanel"
      v-model="calculateVisible"
      v-model:month="month"
      :department-id="departmentId"
      :departments="departments"
      @changed="load"
    />
    <PayrollSettlementDialog ref="settlementDialog" @changed="workflowChanged" />
    <PayrollBatchDialog ref="batchDialog" @changed="workflowChanged" @busy="batchBusy = $event" />
    <el-card class="list-card" shadow="never">
      <h3 class="payroll-table-title">员工月度工资表</h3>
      <div class="payroll-list-header" :class="{ 'is-exporting': reportProgress }">
        <div class="workflow-filter">
          <div class="payroll-stage-tabs" role="tablist" aria-label="月度薪酬处理阶段">
            <button
              v-for="(stage, index) in workflowStages"
              :key="stage.code"
              type="button"
              role="tab"
              :id="`payroll-stage-${stage.code || 'ALL'}`"
              aria-controls="payroll-results-table"
              class="payroll-stage-tab"
              :class="{ 'is-active': statusCode === stage.code }"
              :aria-label="`${stage.label}（${stageCount(stage.code)}）`"
              :aria-selected="statusCode === stage.code"
              :tabindex="statusCode === stage.code ? 0 : -1"
              :disabled="batchBusy"
              @click="selectStage(stage.code)"
              @keydown="stageKeydown($event, index)"
            >
              <span>{{ stage.label }}</span
              ><span class="payroll-stage-count">{{ stageCount(stage.code) }}</span>
            </button>
          </div>
          <el-tooltip :content="workflowHint" placement="top" :trigger="['hover', 'focus']">
            <button type="button" class="summary-help workflow-help" aria-label="查看薪酬状态说明">
              <el-icon><InfoFilled /></el-icon>
              <span>状态说明</span>
            </button>
          </el-tooltip>
        </div>
        <div class="list-tools">
          <el-button
            v-if="can('hr:payroll:calculate')"
            type="primary"
            :disabled="batchBusy"
            @click="calculateVisible = true"
            >生成月度薪酬</el-button
          >
          <el-button
            v-if="can('hr:payroll:calculate')"
            :loading="reviewExporting"
            :disabled="loading || saving || batchBusy || exporting || reviewExporting"
            title="按业绩所属月份试算销售提成。缺少历史政策的订单按现行结清日规则核对，仅导出差异，不保存工资。"
            @click="exportReport('commission')"
            >提成试算差异</el-button
          >
          <el-button
            :loading="exporting"
            :disabled="loading || saving || batchBusy || exporting || reviewExporting"
            :aria-label="selection.length ? `导出已选${selection.length}人` : '导出筛选结果'"
            :title="selection.length ? '仅导出已勾选的工资单' : '导出当前筛选条件下全部工资单'"
            @click="exportReport('performance')"
            >{{ selection.length ? `导出已选（${selection.length}）` : '导出' }}</el-button
          >
          <el-button :loading="loading" :disabled="batchBusy" @click="workflowChanged"
            >刷新</el-button
          >
        </div>
        <p v-if="reportProgress" class="payroll-export-progress" role="status">
          {{ reportProgress }}
        </p>
      </div>
      <div
        class="payroll-summary"
        aria-label="薪酬核算总计"
        aria-live="polite"
        :aria-busy="loading"
      >
        <div class="summary-card summary-people">
          <div class="summary-label">核算人数</div>
          <div class="summary-value">
            <strong>{{ summary?.total ?? '-' }}</strong
            ><span>人</span>
          </div>
        </div>
        <div class="summary-card summary-complete">
          <div class="summary-label">完整核算人数</div>
          <div class="summary-value">
            <strong>{{ summary?.completeCount ?? '-' }}</strong
            ><span>人</span>
          </div>
        </div>
        <div class="summary-card summary-pending-card" title="待核定工资不计入金额合计。">
          <div class="summary-label">待核定人数</div>
          <div class="summary-value">
            <strong>{{ summary?.pendingCount ?? '-' }}</strong
            ><span>人</span>
          </div>
        </div>
        <div class="summary-card summary-gross">
          <div class="summary-card-heading">
            <span class="summary-label">应发合计（元）</span
            ><el-tooltip
              :content="`当前筛选全部完整核算结果的应发合计，计入 ${summary?.completeCount ?? '-'} 人，不受列表分页影响。待核定工资不计入。`"
              placement="top"
              :trigger="['hover', 'focus']"
              ><button
                type="button"
                class="summary-help"
                aria-label="查看汇总口径：合计仅含当前筛选下的完整结果"
              >
                <el-icon><InfoFilled /></el-icon></button
            ></el-tooltip>
          </div>
          <div class="summary-value">
            <strong>{{ summary?.completeCount ? payrollMoney(summary.grossPay) : '-' }}</strong>
          </div>
        </div>
        <div
          class="summary-card summary-payable"
          title="应付合计为应发合计减其他扣款；实际发放见工资明细。"
        >
          <div class="summary-label">应付合计（元）</div>
          <div class="summary-value">
            <strong>{{ summary?.completeCount ? payrollMoney(summary.netPay) : '-' }}</strong>
          </div>
        </div>
      </div>
      <div v-if="selection.length" class="payroll-selection-bar">
        <span>已选本页 {{ selection.length }} 人</span>
        <span class="field-hint">导出仅包含已选人员</span>
        <el-button
          v-if="can('hr:payroll:confirm')"
          :disabled="!selection.length || loading || saving || batchBusy"
          @click="batchDialog?.open(selection, 'confirm')"
          >批量确认</el-button
        >
        <el-button
          v-if="can('hr:payroll:calculate')"
          :disabled="!selection.length || loading || saving || batchBusy"
          @click="batchDialog?.open(selection, 'recalculate')"
          >批量重算</el-button
        >
      </div>
      <div
        class="table-viewport"
        id="payroll-results-table"
        role="tabpanel"
        :aria-labelledby="`payroll-stage-${statusCode || 'ALL'}`"
      >
        <el-table
          ref="payrollTable"
          v-loading="loading"
          :data="page.items"
          row-key="id"
          :empty-text="loadError ? '薪酬列表暂不可用，请重试' : '当前筛选下暂无薪酬记录'"
          height="100%"
          scrollbar-always-on
          class="business-table supply-scroll-table"
          @selection-change="selection = $event"
        >
          <el-table-column
            type="selection"
            width="44"
            fixed="left"
            :selectable="() => !batchBusy && !saving"
          />
          <el-table-column label="员工姓名" width="100" fixed="left">
            <template #default="{ row }">
              <el-button
                link
                type="primary"
                :title="row.employeeCode"
                @click="showDetail(row as PayrollListRecord)"
                >{{ row.employeeName }}</el-button
              >
            </template>
          </el-table-column>
          <el-table-column
            prop="employeeCode"
            label="员工编号"
            min-width="150"
            show-overflow-tooltip
          />
          <el-table-column
            prop="departmentName"
            label="部门"
            min-width="105"
            show-overflow-tooltip
            :formatter="displayCell"
          />
          <el-table-column label="薪酬身份" min-width="105"
            ><template #default="{ row }">{{
              payrollRole(row as PayrollListRecord)
            }}</template></el-table-column
          >
          <el-table-column
            v-for="field in moneyFields"
            :key="field.key"
            :label="field.label"
            :min-width="field.minWidth"
            align="right"
          >
            <template #default="{ row }"
              ><span :class="{ 'payroll-total': field.key === 'netPay' }">{{
                payrollMoney(row.calculation[field.key])
              }}</span></template
            >
          </el-table-column>
          <el-table-column label="实际发放" min-width="110" align="right"
            ><template #default="{ row }">{{
              payrollMoney(payrollPaid(row as PayrollListRecord))
            }}</template></el-table-column
          >
          <el-table-column label="状态" min-width="180">
            <template #default="{ row }">
              <el-button
                v-if="row.statusCode === 'REVIEW'"
                link
                type="warning"
                @click="showDetail(row as PayrollListRecord, 'review')"
              >
                待处理<span v-if="row.calculation.issues?.length">
                  · {{ payrollReviewGroups(row.calculation.issues).length }}类</span
                >
              </el-button>
              <el-tag v-else :type="row.statusCode === 'PAID' ? 'success' : 'primary'">{{
                payrollStatusLabel(
                  row as PayrollListRecord,
                  costLabel('PAYROLL_STATUS', row.statusCode),
                )
              }}</el-tag>
              <p v-if="row.paymentBlockReason" class="field-hint">{{ row.paymentBlockReason }}</p>
              <el-tag v-if="needsRuleReview(row.id)" type="warning">规则变更待复核</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="创建人" min-width="125" show-overflow-tooltip
            ><template #default="{ row }">{{
              row.createdByName || auditActorLabel(row.createdBy)
            }}</template></el-table-column
          >
          <el-table-column label="创建时间" min-width="175"
            ><template #default="{ row }">{{
              displayRecordDateTime(row.createdTime)
            }}</template></el-table-column
          >
          <el-table-column label="操作" width="260" fixed="right">
            <template #default="{ row }">
              <div class="row-actions">
                <el-button link type="primary" @click="showDetail(row as PayrollListRecord)"
                  >明细</el-button
                >
                <el-button
                  v-if="row.statusCode === 'REVIEW' && !can('hr:payroll:calculate')"
                  link
                  type="primary"
                  @click="showDetail(row as PayrollListRecord, 'review')"
                  >处理</el-button
                >
                <el-button
                  v-if="row.statusCode === 'READY' && can('hr:payroll:confirm')"
                  link
                  type="primary"
                  :disabled="saving || batchBusy"
                  @click="openSettlement(row as PayrollListRecord, 'confirm')"
                  >确认工资</el-button
                >
                <el-button
                  v-if="unlocked(row as PayrollListRecord) && can('hr:payroll:calculate')"
                  link
                  type="primary"
                  :disabled="saving || batchBusy"
                  @click="editInput(row as PayrollListRecord)"
                  >核定薪酬</el-button
                >
                <el-button
                  v-if="row.statusCode === 'CONFIRMED' && can('hr:payroll:paid')"
                  link
                  type="primary"
                  :disabled="saving || batchBusy"
                  @click="openSettlement(row as PayrollListRecord, 'paid')"
                  ><SupplyActionLabel code="hr:payroll:paid" fallback="登记发放" /></el-button
                >
                <el-dropdown
                  v-if="can('hr:payroll:calculate') || can('hr:payroll:confirm')"
                  trigger="click"
                  :disabled="saving || batchBusy"
                >
                  <el-button link :disabled="saving || batchBusy" aria-label="更多工资操作"
                    >更多</el-button
                  >
                  <template #dropdown
                    ><el-dropdown-menu>
                      <el-dropdown-item
                        v-if="unlocked(row as PayrollListRecord) && can('hr:payroll:calculate')"
                        @click="recalculate(row as PayrollListRecord)"
                        >重新核算</el-dropdown-item
                      >
                      <el-dropdown-item
                        v-if="
                          row.statusCode === 'CONFIRMED' &&
                          !(row.hasPayments ?? !!row.payments?.length) &&
                          can('hr:payroll:confirm')
                        "
                        @click="settlementDialog?.open(row as PayrollListRecord, 'reopen')"
                        >撤回确认</el-dropdown-item
                      >
                      <el-dropdown-item
                        v-if="
                          (row.statusCode === 'PAID' || (row.hasPayments ?? !!row.payments?.length)) &&
                          can('hr:payroll:confirm')
                        "
                        @click="settlementDialog?.open(row as PayrollListRecord, 'correct')"
                        >补差 / 冲回</el-dropdown-item
                      >
                    </el-dropdown-menu></template
                  >
                </el-dropdown>
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="payroll-table-footer">
        <span class="payroll-unit">金额单位：元</span>
        <el-pagination
          :current-page="currentPage"
          :page-size="pageSize"
          :disabled="batchBusy"
          :total="page.total"
          :page-sizes="[20, 50, 100]"
          layout="total, sizes, prev, pager, next"
          @update:current-page="changePage"
          @update:page-size="changePageSize"
        />
      </div>
    </el-card>
    <el-dialog
      v-model="inputVisible"
      :title="'薪酬核定 · ' + (inputRow?.employeeName || '') + ' · ' + (inputRow?.month || '')"
      width="min(960px, 96vw)"
      top="3vh"
      :close-on-click-modal="false"
      :close-on-press-escape="!saving"
      :show-close="!saving"
      :before-close="closeInput"
      class="payroll-determination"
    >
      <el-alert v-if="inputError" :title="inputError" type="error" :closable="false" />
      <p class="determination-context">
        仅核定 {{ inputRow?.employeeName }} 在
        {{ inputRow?.month }} 的工资。同部门其他员工不受影响。
      </p>
      <el-skeleton v-if="inputLoading" :rows="8" animated />
      <el-form v-else :disabled="saving" label-position="top">
        <template v-if="monthlyFacts">
          <el-divider content-position="left">个人绩效与提成</el-divider>
          <div class="determination-grid">
            <el-form-item v-if="determiningHeadquarters" label="本月绩效完成率（%）" required>
              <el-input-number
                v-model="monthlyFacts.performanceCompletionPercent"
                :min="0"
                :precision="4"
                aria-label="本月绩效完成率"
              />
              <p class="field-hint">
                HR按本人的当月表现填写；100表示100%，系统按个人绩效基数及折算规则计算。
              </p>
            </el-form-item>
            <el-form-item label="提成调整金额（元）">
              <el-input-number
                v-model="monthlyFacts.commissionAdjustment"
                :precision="2"
                aria-label="提成调整金额"
              />
              <p class="field-hint">
                当前核算：{{ payrollMoney(inputRow?.calculation.commission) }}
                元。正数补发、负数扣回，原始订单提成明细保留。
              </p>
            </el-form-item>
            <el-form-item
              v-for="metric in monthlyFacts.metrics"
              :key="metric.code"
              :label="metricName(metric.code)"
              required
            >
              <el-input-number v-model="metric.value" :min="0" :precision="4" />
              <el-input
                v-model="metric.evidence"
                placeholder="核定依据（留空采用下方统一说明）"
                maxlength="500"
              />
            </el-form-item>
          </div>
        </template>
        <el-divider content-position="left">当月金额调整</el-divider>
        <p class="field-hint">
          留空沿用档案和规则计算，填0表示该项不发放。保存后由系统重算，并在工资明细核对最终金额后确认。
        </p>
        <div class="determination-grid">
          <el-form-item label="当月底薪（元）">
            <el-input-number
              v-model="input.baseOverride"
              :min="0"
              :precision="2"
              aria-label="核定底薪"
            />
            <p class="field-hint">
              当前核算：{{ payrollMoney(inputRow?.calculation.baseSalary) }} 元
            </p>
          </el-form-item>
          <el-form-item label="核定绩效（元）">
            <el-input-number
              v-model="input.performanceOverride"
              :min="0"
              :precision="2"
              placeholder="留空按规则计算"
              aria-label="核定绩效"
            />
            <p class="field-hint">
              当前核算：{{ payrollMoney(inputRow?.calculation.performance) }}
              元；填写后作为最终绩效金额。
            </p>
          </el-form-item>
          <el-form-item label="当月补贴（元）">
            <el-input-number
              v-model="input.allowanceOverride"
              :min="0"
              :precision="2"
              aria-label="核定补贴"
            />
            <p class="field-hint">
              当前核算：{{ payrollMoney(inputRow?.calculation.allowance) }} 元
            </p>
          </el-form-item>
          <el-form-item label="扣款（元）" required>
            <el-input-number
              v-model="input.deduction"
              :min="0"
              :precision="2"
              aria-label="核定扣款"
            />
          </el-form-item>
        </div>
        <el-button
          link
          type="primary"
          :disabled="inputLoading || saving"
          @click="restoreRuleCalculation"
          >清除核定覆盖，恢复规则计算</el-button
        >
        <el-collapse v-model="determinationExtra">
          <el-collapse-item title="任职部门调整（按需填写）" name="department">
            <el-form-item label="核定部门">
              <el-tree-select
                v-model="input.departmentOverrideId"
                :data="departmentOptionsTree"
                node-key="id"
                :props="departmentTreeProps"
                check-strictly
                clearable
                filterable
                default-expand-all
                :render-after-expand="false"
                placeholder="留空沿用任职记录"
                aria-label="核定部门"
              />
              <p class="field-hint">
                档案部门：{{
                  inputRow?.departmentName || '-'
                }}。仅调整本人的本月核算归属，不修改同部门其他人的完成率。
              </p>
            </el-form-item>
          </el-collapse-item>
        </el-collapse>
        <el-form-item label="核定说明" required>
          <el-input
            v-model="input.reason"
            aria-label="核定说明"
            type="textarea"
            maxlength="500"
            show-word-limit
            placeholder="填写本次个人完成率、指标或金额调整的依据"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="closeInput()">取消</el-button>
        <el-button type="primary" :disabled="inputLoading" :loading="saving" @click="saveInput"
          >保存并重新核算</el-button
        >
      </template>
    </el-dialog>
    <el-drawer
      v-model="detailVisible"
      title="员工月度薪酬明细"
      size="min(1440px, 96vw)"
      class="payroll-payslip business-detail-panel"
      destroy-on-close
      >
      <el-alert v-if="detailError" :title="detailError" type="error" :closable="false" />
      <p v-else-if="detailLoading" role="status">正在读取工资明细</p>
      <template v-if="detail"
        ><div class="payslip-heading">
          <header class="business-detail-hero">
            <div>
              <span class="business-detail-kicker">员工月度薪酬明细</span>
              <h2>{{ detail.employeeName }}</h2>
            </div>
            <el-tag>{{
              payrollStatusLabel(detail, costLabel('PAYROLL_STATUS', detail.statusCode))
            }}</el-tag>
          </header>
          <el-alert
            v-if="previousCommission(detail)"
            :title="previousCommissionWarning"
            type="warning"
            :closable="false"
          />
          <dl class="business-detail-summary payslip-facts">
            <div>
              <dt>员工编号</dt>
              <dd>{{ detail.employeeCode }}</dd>
            </div>
            <div>
              <dt>部门</dt>
              <dd>{{ detail.departmentName || '-' }}</dd>
            </div>
            <div>
              <dt>薪酬身份</dt>
              <dd>{{ payrollRole(detail) }}</dd>
            </div>
            <div>
              <dt>薪酬月份</dt>
              <dd>{{ detail.month }}</dd>
            </div>
            <div>
              <dt>应付工资（元）</dt>
              <dd class="business-detail-amount">{{ payrollMoney(detail.calculation.netPay) }}</dd>
            </div>
          </dl>
          <el-tag
            v-if="
              detail.calculation.input.baseOverride != null ||
              detail.calculation.input.performanceOverride != null ||
              detail.calculation.input.allowanceOverride != null ||
              detail.calculation.input.departmentOverrideId != null
            "
            type="info"
            >本月已采用人工核定</el-tag
          >
          <el-button :loading="exporting" @click="exportDetail">导出明细 Excel</el-button>
        </div>
        <el-tabs v-model="detailTab">
          <el-tab-pane label="工资组成" name="overview"
            ><PayrollSalaryOverview :row="detail"
          /></el-tab-pane>
          <el-tab-pane label="核对信息" name="checks">
            <dl class="business-detail-fields">
              <div>
                <dt>创建人</dt>
                <dd>{{ detail.createdByName || auditActorLabel(detail.createdBy) }}</dd>
              </div>
              <div>
                <dt>创建时间</dt>
                <dd>{{ displayRecordDateTime(detail.createdTime) }}</dd>
              </div>

              <div>
                <dt>待处理类别数</dt>
                <dd>{{ payrollReviewGroups(detail.calculation.issues).length }}</dd>
              </div>
              <div>
                <dt>规则复核</dt>
                <dd>
                  {{ reviewError ? '暂不可用' : needsRuleReview(detail.id) ? '待复核' : '-' }}
                </dd>
              </div>
              <div class="business-detail-field-wide">
                <dt>确认发放限制</dt>
                <dd>{{ detail.paymentBlockReason || '-' }}</dd>
              </div>
              <div>
                <dt>实际发放（元）</dt>
                <dd>{{ payrollMoney(payrollPaid(detail)) }}</dd>
              </div>
            </dl>
          </el-tab-pane>
          <el-tab-pane
            v-if="detail.statusCode === 'REVIEW' || detail.calculation.issues.length"
            label="待处理事项"
            name="review"
          >
            <p class="field-hint">
              先在员工档案、规则设置或来源系统处理缺项，再重新计算。确需人工调整时，填写调整金额及原因。
            </p>
            <div v-if="detail.calculation.issues.length" class="review-groups">
              <section
                v-for="group in payrollReviewGroups(detail.calculation.issues)"
                :key="group.key"
                class="review-task"
              >
                <div class="review-task-heading">
                  <strong>{{ group.label }}</strong>
                  <el-button
                    v-if="group.determination && can('hr:payroll:calculate') && unlocked(detail)"
                    type="primary"
                    link
                    :disabled="saving"
                    @click="editInput(detail, group.determination)"
                    >核定薪酬</el-button
                  >
                </div>
                <p>{{ group.hint }}</p>
                <el-collapse
                  ><el-collapse-item
                    :title="`查看原始明细（${group.items.length} 条）`"
                    :name="group.key"
                  >
                    <ul>
                      <li v-for="issue in group.items" :key="issue">{{ issue }}</li>
                    </ul>
                  </el-collapse-item></el-collapse
                >
              </section>
            </div>
            <el-empty v-else description="当前快照没有具体原因，请重新核算获取最新结果" />
          </el-tab-pane>
          <el-tab-pane
            v-if="detail.calculation.performanceDetail || detail.calculation.scheme || collectionEvidence.length"
            label="绩效明细"
            name="performance"
          >
            <PayrollSchemeResult
              v-if="detail.calculation.scheme"
              :row="detail"
              @determine="editInput(detail)"
            />
            <template v-if="detail.calculation.performanceDetail">
              <h3>每日打卡与有效拜访明细</h3>
              <el-table :data="detail.calculation.performanceDetail.days" border max-height="420"
                ><el-table-column
                  prop="date"
                  label="日期"
                  width="115"
                  :formatter="displayCell"
                /><el-table-column
                  prop="checkins"
                  label="有效打卡数"
                  :formatter="displayCell"
                /><el-table-column
                  prop="effectiveVisits"
                  label="有效拜访客户数"
                  :formatter="displayCell"
                /><el-table-column
                  prop="missingCheckins"
                  label="缺少打卡"
                  :formatter="displayCell"
                /><el-table-column
                  prop="missingVisits"
                  label="缺少拜访"
                  :formatter="displayCell"
                /><el-table-column label="原始扣减（元）"
                  ><template #default="{ row }">{{
                    costMoney(row.deduction)
                  }}</template></el-table-column
                ><el-table-column label="核算状态"
                  ><template #default="{ row }">{{
                    row.evidenceComplete ? '已按规则计算' : '来源未关联'
                  }}</template></el-table-column
                ></el-table
              >
            </template>
            <template v-if="detail.calculation.performanceDetail || collectionEvidence.length">
              <h3>当月个人回款依据</h3>
              <p class="field-hint">
                {{ ['CONFIRMED', 'PAID'].includes(detail.statusCode)
                  ? '以下回款人和金额取自已确认的工资快照。'
                  : '整单回款归首次整单结清时的最后一位有效回款人。所列回款单到账日仅用于核对凭据。' }}
              </p>
              <el-table :data="collectionEvidence" border max-height="360"
                ><el-table-column
                  prop="orderNo"
                  label="订单号"
                  min-width="180"
                  :formatter="displayCell"
                />
                <el-table-column label="业绩所属月份" min-width="124">
                  <template #default="{ row }">{{ row.kind === 'FULLY_PAID' ? payrollPerformanceMonth(row.date) : '—' }}</template>
                </el-table-column>
                <el-table-column
                  prop="date"
                  :label="collectionEvidence.every((row) => row.kind === 'FULLY_PAID') ? '结清日期' : '依据日期'"
                  min-width="116"
                  :formatter="displayCell"
                />
                <el-table-column
                  v-if="collectionEvidence.some((row) => row.actualCashDate)"
                  prop="actualCashDate"
                  label="所列回款单到账日"
                  min-width="168"
                  :formatter="displayCell"
                />
                <template v-if="collectionEvidence.some(hasSettlementEvidence)">
                  <el-table-column label="结清方式" min-width="162">
                    <template #default="{ row }">{{ row.settlementMethod || '历史未记录' }}</template>
                  </el-table-column>
                  <el-table-column label="关联退货单" min-width="168">
                    <template #default="{ row }">{{ row.returnNos || '—' }}</template>
                  </el-table-column>
                  <el-table-column label="关联退款单" min-width="168">
                    <template #default="{ row }">{{ row.refundNos || '—' }}</template>
                  </el-table-column>
                  <el-table-column label="已核销红冲单" min-width="170">
                    <template #default="{ row }">{{ row.reversalNos || '—' }}</template>
                  </el-table-column>
                  <el-table-column label="结清回款单号" min-width="145">
                    <template #default="{ row }">{{ row.settlementPaymentNo || '—' }}</template>
                  </el-table-column>
                  <el-table-column label="回款人" min-width="112">
                    <template #default="{ row }">{{ row.paymentOwnerName || row.paymentOwnerCode || '—' }}</template>
                  </el-table-column>
                </template>
                <el-table-column label="金额（元）" align="right"
                  ><template #default="{ row }">{{
                    costMoney(row.amount)
                  }}</template></el-table-column
                ></el-table
              >
            </template>
          </el-tab-pane>
          <el-tab-pane label="提成明细" name="commission">
            <PayrollCommissionDetail
              :lines="detail.calculation.details"
              :total="detail.calculation.commission"
            />
          </el-tab-pane>
          <el-tab-pane label="规则依据" name="rules">
            <PayrollRuleEvidenceTable :row="detail" />
            <el-table v-if="detail.calculation.rules.length" :data="detail.calculation.rules" border
              ><el-table-column
                prop="data.name"
                label="规则"
                min-width="180"
                :formatter="displayCell"
              /><el-table-column label="类别" width="130"
                ><template #default="{ row }">{{
                  costLabel('PAYROLL_RULE_KIND', row.data.kindCode)
                }}</template></el-table-column
              ><el-table-column
                prop="data.effectiveFrom"
                label="生效日期"
                width="115"
                :formatter="displayCell"
              /><el-table-column
                prop="data.effectiveTo"
                label="截止日期"
                width="115"
                :formatter="displayCell"
              /><el-table-column label="金额（元）" min-width="130" align="right"
                ><template #default="{ row }">{{
                  costMoney(row.data.amount)
                }}</template></el-table-column
              >
              <el-table-column label="提成比例（%）" min-width="140" align="right"
                ><template #default="{ row }">{{
                  row.data.methodCode === 'PERCENT' ? (row.data.rate ?? '-') : '-'
                }}</template></el-table-column
              >
              <el-table-column label="每单位提成（元）" min-width="150" align="right"
                ><template #default="{ row }">{{
                  row.data.methodCode === 'QUANTITY' ? costMoney(row.data.rate) : '-'
                }}</template></el-table-column
              >
              <el-table-column label="计提单位" min-width="110"
                ><template #default="{ row }">{{
                  row.data.methodCode === 'QUANTITY' ? payrollUnitName(row.data.unitCode) : '-'
                }}</template></el-table-column
              >
              <el-table-column
                prop="data.cityName"
                label="适用城市"
                min-width="130"
                :formatter="displayCell"
              />
            </el-table>
          </el-tab-pane>
          <el-tab-pane label="调整与历史" name="payments">
            <h3>人工调整</h3>
            <el-descriptions border :column="2"
              ><el-descriptions-item label="核定部门">{{
                detail.calculation.input.departmentOverrideId == null
                  ? '沿用任职记录'
                  : departmentName(detail.calculation.input.departmentOverrideId)
              }}</el-descriptions-item
              ><el-descriptions-item label="底薪调整">{{
                detail.calculation.input.baseOverride == null
                  ? '员工档案'
                  : costMoney(detail.calculation.input.baseOverride)
              }}</el-descriptions-item
              ><el-descriptions-item label="绩效调整">{{
                detail.calculation.input.performanceOverride == null
                  ? '使用规则'
                  : costMoney(detail.calculation.input.performanceOverride)
              }}</el-descriptions-item
              ><el-descriptions-item label="补贴核定">{{
                detail.calculation.input.allowanceOverride == null
                  ? '使用规则'
                  : costMoney(detail.calculation.input.allowanceOverride)
              }}</el-descriptions-item
              ><el-descriptions-item label="核定说明">{{
                detail.calculation.input.reason || '无调整'
              }}</el-descriptions-item></el-descriptions
            >
            <p v-if="detail.statusCode === 'PAID' && !detail.payments?.length" class="field-hint">
              历史已发放单尚无结构化凭证，原说明见操作记录。
            </p>
            <h3>发放登记</h3>
            <el-table :data="detail.payments ?? []" border
              ><el-table-column
                prop="paidDate"
                label="实际日期"
                width="120"
                :formatter="displayCell"
              /><el-table-column label="金额（元）" width="120"
                ><template #default="{ row }">{{
                  costMoney(row.amount)
                }}</template></el-table-column
              ><el-table-column
                prop="referenceNo"
                label="发放凭证编号"
                min-width="160"
                :formatter="displayCell"
              /><el-table-column
                prop="reason"
                label="说明"
                min-width="180"
                :formatter="displayCell"
              />
              <el-table-column label="发放凭证" min-width="200">
                <template #default="{ row }">
                  <PayrollPaymentAttachments
                    :payroll="detail"
                    :payment="row as PayrollPayment"
                    :can-upload="can('hr:payroll:paid')"
                    @updated="detail = $event"
                  />
                </template>
              </el-table-column>
            </el-table>
            <h3>本月计入的补差</h3>
            <el-table :data="detail.calculation.corrections ?? []" border
              ><el-table-column
                prop="sourceMonth"
                label="原工资月份"
                :formatter="displayCell" /><el-table-column label="差额（元）"
                ><template #default="{ row }">{{
                  costMoney(row.amount)
                }}</template></el-table-column
              ><el-table-column prop="reason" label="原因" min-width="220" :formatter="displayCell"
            /></el-table>
            <h3>从本单发起的补差</h3>
            <el-table :data="detail.correctionsIssued ?? []" border
              ><el-table-column
                prop="targetMonth"
                label="计入月份"
                :formatter="displayCell"
              /><el-table-column label="差额（元）"
                ><template #default="{ row }">{{
                  costMoney(row.amount)
                }}</template></el-table-column
              ><el-table-column
                prop="reason"
                label="原因"
                min-width="160"
                :formatter="displayCell"
              /><el-table-column label="状态"
                ><template #default="{ row }">{{
                  row.statusCode === 'VOID' ? '已作废' : '有效'
                }}</template></el-table-column
              ><el-table-column label="操作"
                ><template #default="{ row }"
                  ><el-button
                    v-if="row.statusCode === 'ACTIVE' && can('hr:payroll:confirm')"
                    link
                    type="danger"
                    @click="voidCorrection(row as PayrollCorrection)"
                    >作废</el-button
                  ></template
                ></el-table-column
              ></el-table
            >
            <h3>操作记录</h3>
            <el-alert
              v-if="historyError"
              :title="historyError"
              type="error"
              :closable="false"
            /><el-timeline v-loading="historyLoading"
              ><el-timeline-item
                v-for="(entry, index) in history"
                :key="index"
                :timestamp="displayDateTime(entry.occurredTime)"
                ><strong>{{ auditLabel(entry.action) }}</strong>
                <p>{{ entry.reason || '-' }}</p>
                <p class="field-hint">
                  操作人：{{ auditActorLabel(entry.actorId) }}
                </p></el-timeline-item
              ></el-timeline
            ></el-tab-pane
          ></el-tabs
        >
      </template>
      <template #footer>
        <PayrollWorkflowActions
          v-if="detail"
          :row="detail"
          :current-month="thisMonth()"
          :can-calculate="can('hr:payroll:calculate')"
          :can-confirm="can('hr:payroll:confirm')"
          :can-pay="can('hr:payroll:paid')"
          :busy="saving || historyLoading || batchBusy"
          @close="detailVisible = false"
          @adjust="editInput(detail)"
          @recalculate="recalculate(detail)"
          @confirm="openSettlement(detail, 'confirm')"
          @paid="openSettlement(detail, 'paid')"
          @payments="detailTab = 'payments'"
        /> </template
    ></el-drawer>
  </div>
</template>
<script setup lang="ts">
import SupplyActionLabel from '@/components/supply/SupplyActionLabel.vue'
import SupplyPageHelp from '@/components/supply/SupplyPageHelp.vue'
import { displayBusinessLabel as costLabel } from '@/utils/business-display'
import {
  displayCell,
  displayAmount as payrollMoney,
  displayAmount as costMoney,
} from '@/utils/business-display'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { InfoFilled } from '@element-plus/icons-vue'
import { type TableInstance } from 'element-plus'
import { toast, feedbackDialog } from '@/utils/feedback'
import PayrollBatchDialog from './components/PayrollBatchDialog.vue'
import type { PayrollSummary } from '@/api/core/payroll/models/PayrollSummary'
import PayrollSchemeResult from './components/PayrollSchemeResult.vue'
import PayrollPreparationPanel from './components/PayrollPreparationPanel.vue'
import PayrollSettlementDialog from './components/PayrollSettlementDialog.vue'
import PayrollWorkflowActions from './components/PayrollWorkflowActions.vue'
import PayrollPaymentAttachments from './components/PayrollPaymentAttachments.vue'
import PayrollCommissionDetail from './components/PayrollCommissionDetail.vue'
import PayrollSalaryOverview from './components/PayrollSalaryOverview.vue'
import PayrollRuleEvidenceTable from './components/PayrollRuleEvidenceTable.vue'
import PayrollRuleReviewPanel from './components/PayrollRuleReviewPanel.vue'
import { getPayrollRuleReviews, type PayrollRuleReview } from '@/api/core/payroll-scheme/components'
import {
  previousPayrollMonth,
  payrollPaid,
  payrollReviewGroups,
  payrollStatusLabel,
  payrollRole,
} from '@/utils/payroll-workflow'
import SupplyPageTitle from '@/components/supply/SupplyPageTitle.vue'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
import { ApiError, errorMessage } from '@/api/core/error'
import { departmentTree } from '@/utils/hr-department-tree'
import type { CostAudit } from '@/api/core/cost'
import {
  calculatePayroll,
  exportPayrollReport,
  exportPayrollCommissionReport,
  getPayrollDetail,
  cancelPayrollCorrection,
  type PayrollCorrection,
  getPayroll,
  getPayrollWorkspace,
  getPayrollSummary,
  getPayrollDepartments,
  getPayrollHistory,
  getPayrollInput,
  savePayrollDetermination,
  type PayrollCalculation,
  type PayrollInput,
  type PayrollDepartment,
  type PayrollListRecord,
  type PayrollPage,
  type PayrollRecord,
  type PayrollPayment,
} from '@/api/core/payroll'

import { payrollUnitName } from '@/utils/payroll-dictionaries'
import {
  previousCommission,
  previousCommissionWarning,
  hasSettlementEvidence,
  payrollCollectionEvidence,
  payrollPerformanceMonth,
  payrollSettlementRule,
} from '@/utils/payroll-settlement'
import { exportPayrollRecords, exportPayrollDetails } from '@/utils/payroll-detail-export'
import { exportCommissionReviewWorkbook } from '@/utils/payroll-commission-review-export'
import { matchPayrollReport, retryPayrollReportRead } from '@/utils/payroll-report-batch'
import { loadBusinessDictionaries } from '@/utils/business-dictionary'
import { auditLabel } from '../cost/cost-audit'
import { displayRecordDateTime } from '@/utils/business-display'
import { businessMonth } from '@/utils/business-date'
import { displayRecordActor as auditActorLabel } from '@/utils/business-display'
import { displayRecordDateTime as displayDateTime } from '@/utils/business-display'
import { payrollRoles } from '@/utils/payroll-scheme'
import { getPayrollSchemeFacts } from '@/api/core/payroll-scheme'
import type { PayrollSchemeFactsView } from '@/api/core/payroll-scheme/models/PayrollSchemeFactsView'
const { can } = useSupplyPermissions()
const ruleReviews = ref<PayrollRuleReview[]>([]),
  reviewError = ref('')
const needsRuleReview = (id: string) => ruleReviews.value.some((review) => review.subjectId === id)
async function locateRuleReview(review: PayrollRuleReview) {
  month.value = review.month
  employeeNameFilter.value = ''
  employeeCodeFilter.value = review.employeeCode
  statusCode.value = ''
  departmentId.value = undefined
  payrollCategory.value = ''
  currentPage.value = 1
  await load()
  const row = page.value.items.find((item) => item.id === review.subjectId)
  if (row) await showDetail(row, 'review')
}
function thisMonth() {
  return businessMonth(new Date())
}
const month = ref(previousPayrollMonth()),
  employeeNameFilter = ref(''),
  employeeCodeFilter = ref(''),
  statusCode = ref(''),
  payrollCategory = ref(''),
  departmentId = ref<number | undefined>(),
  currentPage = ref(1),
  pageSize = ref(20)
const workflowStages = [
  { code: '', label: '全部', hint: '先进行月度核算，再按处理阶段查看本月薪酬。' },
  {
    code: 'REVIEW',
    label: '待处理',
    hint: '存在档案、规则或来源缺项，点击待处理数量查看原因；补齐后重算。',
  },
  {
    code: 'READY',
    label: '待确认',
    hint: '核对底薪、绩效、提成和补贴后确认，确认后锁定本月核算快照。',
  },
  { code: 'CONFIRMED', label: '待发放', hint: '已确认薪酬；实际发放完成后登记发放记录。' },
  { code: 'PAID', label: '已发放', hint: '查看已登记发放的薪酬明细和操作记录。' },
]
const workflowHint = computed(
  () => workflowStages.find((stage) => stage.code === statusCode.value)?.hint,
)
const loading = ref(false),
  loadError = ref(''),
  summaryError = ref(''),
  saving = ref(false)
const preparationPanel = ref<InstanceType<typeof PayrollPreparationPanel>>(),
  settlementDialog = ref<InstanceType<typeof PayrollSettlementDialog>>()
const summary = ref<PayrollSummary | null>(null)
const payrollTable = ref<TableInstance>()
const selection = ref<PayrollListRecord[]>([])
const batchDialog = ref<InstanceType<typeof PayrollBatchDialog>>()
const batchBusy = ref(false)
function stageCount(code: string) {
  if (!summary.value) return '-'
  return code
    ? summary.value.statusCounts[code] || 0
    : Object.values(summary.value.statusCounts).reduce((sum, n) => sum + n, 0)
}
async function exportDetail() {
  if (!detail.value || exporting.value || reviewExporting.value) return
  exporting.value = true
  try {
    await exportPayrollDetails(detail.value)
  } catch (e) {
    toast.error(e, '导出明细失败')
  } finally {
    exporting.value = false
  }
}
async function workflowChanged() {
  await Promise.all([load(), preparationPanel.value?.refresh()])
  if (detailVisible.value && detail.value) detail.value = await getPayrollDetail(detail.value.id)
}
const page = ref<PayrollPage<PayrollListRecord>>({ total: 0, begin: 0, step: 20, items: [] })
const departments = ref<PayrollDepartment[]>([])
const departmentTreeProps = { label: 'name', children: 'children' }
const departmentOptionsTree = computed(() => departmentTree(departments.value))
function departmentName(id: number) {
  return departments.value.find((d) => d.id === id)?.name || `部门 ${id}`
}
const moneyFields: {
  key: keyof Pick<
    PayrollCalculation,
    | 'baseSalary'
    | 'performance'
    | 'commission'
    | 'heldCommission'
    | 'allowance'
    | 'deduction'
    | 'grossPay'
    | 'netPay'
    | 'correctionAmount'
  >
  label: string
  minWidth: number
}[] = [
  { key: 'baseSalary', label: '底薪', minWidth: 100 },
  { key: 'performance', label: '绩效', minWidth: 100 },
  { key: 'allowance', label: '补贴', minWidth: 85 },
  { key: 'commission', label: '提成', minWidth: 85 },
  { key: 'correctionAmount', label: '补发补扣', minWidth: 90 },
  { key: 'deduction', label: '其他扣款', minWidth: 90 },
  { key: 'grossPay', label: '应发工资', minWidth: 105 },
  { key: 'netPay', label: '应付工资', minWidth: 105 },
]
const calculateVisible = ref(false)
const determinationExtra = ref<string[]>([])
const inputVisible = ref(false),
  inputLoading = ref(false),
  inputError = ref(''),
  inputRow = ref<PayrollListRecord | null>(null),
  input = ref<PayrollInput>({
    revision: 0,
    baseOverride: null,
    performanceOverride: null,
    deduction: 0,
    reason: '',
  })
const monthlyFacts = ref<PayrollSchemeFactsView | null>(null)
type DeterminationTarget = Pick<PayrollRecord, 'id' | 'month' | 'employeeCode'>
const inputTarget = ref<DeterminationTarget | null>(null)
const initialInputState = ref('')
let inputGeneration = 0
const inputState = () => JSON.stringify({ input: input.value, facts: monthlyFacts.value })
const inputDirty = computed(
  () =>
    inputVisible.value &&
    !inputLoading.value &&
    !!initialInputState.value &&
    inputState() !== initialInputState.value,
)
function currentInput(serial: number, target: DeterminationTarget) {
  return (
    serial === inputGeneration &&
    inputVisible.value &&
    inputTarget.value?.id === target.id &&
    inputTarget.value.month === target.month &&
    inputTarget.value.employeeCode === target.employeeCode
  )
}
function finishInput() {
  inputGeneration++
  inputVisible.value = false
  inputLoading.value = false
  inputTarget.value = null
  initialInputState.value = ''
}
async function leaveInput(): Promise<boolean> {
  if (saving.value || batchBusy.value) {
    toast.info('正在处理薪酬，请稍候')
    return false
  }
  if (inputDirty.value) {
    try {
      await feedbackDialog.confirm('本次薪酬核定尚未保存，确定放弃修改？', '离开薪酬核定', {
        confirmButtonText: '放弃修改',
        cancelButtonText: '继续核定',
        type: 'warning',
      })
    } catch {
      return false
    }
  }
  finishInput()
  return true
}
async function closeInput(done?: () => void) {
  if (await leaveInput()) done?.()
}
onBeforeRouteLeave(leaveInput)
onBeforeRouteUpdate(leaveInput)
function beforeUnload(event: BeforeUnloadEvent) {
  if (inputDirty.value || saving.value || batchBusy.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
window.addEventListener('beforeunload', beforeUnload)
onBeforeUnmount(() => {
  inputGeneration++
  loadVersion++
  detailLoadVersion++
  loadController?.abort()
  reportController?.abort()
  window.removeEventListener('beforeunload', beforeUnload)
})
const determiningHeadquarters = computed(
  () =>
    inputRow.value?.calculation.scheme?.scheme.definition.role === 'HEADQUARTERS' &&
    inputRow.value?.calculation.scheme?.scheme.definition.performanceMode === 'FIXED',
)
const determiningMetrics = computed(() =>
  inputRow.value?.calculation.scheme?.scheme.definition.performanceMode === 'MANAGER'
    ? inputRow.value.calculation.scheme.scheme.definition.manager.metrics
    : [],
)
const metricName = (code: string) =>
  determiningMetrics.value.find((m) => m.code === code)?.name || code
const detailVisible = ref(false),
  detailTab = ref('overview'),
  detail = ref<PayrollRecord | null>(null),
  detailLoading = ref(false),
  detailError = ref(''),
  history = ref<CostAudit[]>([]),
  historyLoading = ref(false),
  historyError = ref('')
const collectionEvidence = computed(() =>
  detail.value ? payrollCollectionEvidence(detail.value.calculation) : [],
)
let loadVersion = 0
let loadController: AbortController | undefined
let detailLoadVersion = 0
let summaryFilter = ''
let reviewsMonth = ''
let legacyWorkspace = false
function payrollFilters() {
  return {
    month: month.value,
    employeeName: employeeNameFilter.value.trim() || undefined,
    employeeCode: employeeCodeFilter.value.trim() || undefined,
    departmentId: departmentId.value || undefined,
    statusCode: statusCode.value || undefined,
    payrollCategory: payrollCategory.value || undefined,
  }
}
async function load(mode: 'refresh' | 'page' = 'refresh') {
  const version = ++loadVersion
  loadController?.abort()
  loadController = new AbortController()
  const signal = loadController.signal
  const filters = payrollFilters()
  const filterKey = JSON.stringify(filters)
  const query = { ...filters, begin: (currentPage.value - 1) * pageSize.value, step: pageSize.value }
  const includeSummary = mode === 'refresh' || summaryFilter !== filterKey
  const includeReviews = mode === 'refresh' || reviewsMonth !== filters.month
  const current = () => version === loadVersion
  loading.value = true
  loadError.value = ''
  selection.value = []
  payrollTable.value?.clearSelection()
  if (includeSummary) {
    summaryFilter = ''
    summary.value = null
    summaryError.value = ''
  }
  if (includeReviews) {
    reviewsMonth = ''
    ruleReviews.value = []
    reviewError.value = ''
  }
  const reviews = includeReviews && getPayrollRuleReviews('PAYROLL', filters.month, signal).then((items) => {
    if (current()) {
      ruleReviews.value = items
      reviewsMonth = filters.month
    }
  }, (error) => {
    if (current()) reviewError.value = errorMessage(error, '规则复核状态加载失败，请重试')
  })
  const setSummary = (totals: PayrollSummary) => {
    if (current()) {
      summary.value = totals
      summaryFilter = filterKey
    }
  }
  const fetchSummary = () => getPayrollSummary(query, signal).then(setSummary, (error) => {
    if (current()) summaryError.value = '薪酬汇总暂不可用：' + errorMessage(error, '请稍后重试')
  })
  const setPage = (result: PayrollPage<PayrollListRecord>) => {
    if (current()) page.value = result
  }
  const failPage = (error: unknown) => {
    if (current()) {
      page.value = { ...page.value, items: [], total: 0 }
      loadError.value = '薪酬列表加载失败：' + errorMessage(error, '请稍后重试')
    }
  }
  try {
    if (!legacyWorkspace) {
      try {
        const workspace = await getPayrollWorkspace({ ...query, includeSummary }, signal)
        if (!current()) return
        setPage(workspace)
        if (includeSummary) {
          if (workspace.summary) setSummary(workspace.summary)
          else await fetchSummary()
        }
        return
      } catch (error) {
        if (!current()) return
        if (!(error instanceof ApiError) || error.status !== 404) throw error
        legacyWorkspace = true
      }
    }
    await Promise.all([getPayroll(query, signal).then(setPage, failPage), includeSummary && fetchSummary()])
  } catch (error) {
    failPage(error)
  } finally {
    if (current()) loading.value = false
    await reviews
  }
}
function selectStage(code: string) {
  if (batchBusy.value || code === statusCode.value) return
  statusCode.value = code
  search()
}
function stageKeydown(event: KeyboardEvent, index: number) {
  if (batchBusy.value || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? workflowStages.length - 1
        : (index + (event.key === 'ArrowRight' ? 1 : -1) + workflowStages.length) %
          workflowStages.length
  selectStage(workflowStages[next]!.code)
  const tab = event.currentTarget as HTMLButtonElement
  tab.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
}
function search() {
  currentPage.value = 1
  void load()
}
function changePage(next: number) {
  if (next === currentPage.value) return
  currentPage.value = next
  void load('page')
}
function changePageSize(next: number) {
  if (next === pageSize.value) return
  pageSize.value = next
  currentPage.value = 1
  void load('page')
}
function reset() {
  employeeNameFilter.value = ''
  employeeCodeFilter.value = ''
  departmentId.value = undefined
  statusCode.value = ''
  payrollCategory.value = ''
  month.value = previousPayrollMonth()
  search()
}
function unlocked(row: PayrollListRecord) {
  return row.statusCode === 'REVIEW' || row.statusCode === 'READY'
}
async function recalculate(row: PayrollListRecord) {
  saving.value = true
  try {
    const results = await calculatePayroll(row.month, [row.employeeCode])
    await workflowChanged()
    await presentCalculation(results.find((r) => r.employeeCode === row.employeeCode))
  } catch (e) {
    toast.error(e, '重新核算失败')
  } finally {
    saving.value = false
  }
}
async function presentCalculation(result?: PayrollRecord, prefix = '已重新核算') {
  if (!result) {
    toast.warning(`${prefix}，请刷新检查结果`)
    return
  }
  await showDetail(result, undefined, result)
  if (result.statusCode === 'REVIEW') {
    toast.warning(
      `${prefix}，仍有 ${payrollReviewGroups(result.calculation.issues).length} 类问题待处理`,
    )
  } else if (result.statusCode === 'READY') {
    toast.success(`${prefix}，检查通过，已进入待确认`)
  }
}
async function editInput(row: PayrollListRecord, target?: 'department' | 'performance' | 'amount') {
  if (!(await leaveInput())) return
  const serial = ++inputGeneration
  const selected = { id: row.id, month: row.month, employeeCode: row.employeeCode }
  inputTarget.value = selected
  inputRow.value = { ...row }
  determinationExtra.value = target === 'department' ? ['department'] : []
  inputVisible.value = true
  inputLoading.value = true
  inputError.value = ''
  monthlyFacts.value = null
  try {
    const [amounts, { detail, facts }] = await Promise.all([
      getPayrollInput(selected.month, selected.employeeCode),
      getPayrollDetail(selected.id).then(async (detail) => ({
        detail,
        facts: detail.calculation.scheme && currentInput(serial, selected)
          ? await getPayrollSchemeFacts(selected.month, selected.employeeCode)
          : null,
      })),
    ])
    if (!currentInput(serial, selected)) return
    inputRow.value = detail
    input.value = amounts
    monthlyFacts.value = facts && {
      ...facts,
      metrics: determiningMetrics.value
        .filter((m) => m.source === 'MANUAL_CONFIRMED' && m.cityMetric !== 'RECEIPT_AMOUNT')
        .map(
          (m) =>
            facts.metrics.find((v) => v.code === m.code) || {
              code: m.code,
              value: null,
              evidence: '',
            },
        ),
    }
    initialInputState.value = inputState()
  } catch (e) {
    if (!currentInput(serial, selected)) return
    finishInput()
    toast.error(e, '月度调整读取失败')
  } finally {
    if (currentInput(serial, selected)) inputLoading.value = false
  }
}
function restoreRuleCalculation() {
  input.value.baseOverride = null
  input.value.performanceOverride = null
  input.value.allowanceOverride = null
  input.value.departmentOverrideId = null
  input.value.reason = '恢复员工薪资档案与规则计算'
}
async function saveInput() {
  if (saving.value || inputLoading.value) return
  const selected = inputTarget.value && { ...inputTarget.value }
  const serial = inputGeneration
  if (!selected || !currentInput(serial, selected) || !initialInputState.value) return
  if (!input.value.reason.trim()) {
    inputError.value = '请填写核定说明'
    return
  }
  if (determiningHeadquarters.value && monthlyFacts.value?.performanceCompletionPercent == null) {
    inputError.value = '请填写该员工本月绩效完成率'
    return
  }
  saving.value = true
  inputError.value = ''
  try {
    const saved = await savePayrollDetermination(selected.month, selected.employeeCode, {
      input: { ...input.value },
      facts: monthlyFacts.value && {
        ...monthlyFacts.value,
        reason: input.value.reason,
        metrics: monthlyFacts.value.metrics.map((m) => ({
          ...m,
          evidence: m.evidence.trim() || input.value.reason,
        })),
      },
    })
    if (!currentInput(serial, selected)) return
    input.value = saved.input
    monthlyFacts.value = saved.facts
    finishInput()
    try {
      const results = await calculatePayroll(selected.month, [selected.employeeCode])
      await presentCalculation(
        results.find((r) => r.employeeCode === selected.employeeCode && r.month === selected.month),
        '核定已保存并重新核算',
      )
    } catch (e) {
      toast.warning('核定已保存，但重新核算失败：' + errorMessage(e, '请稍后在列表重新核算'))
    }
    await workflowChanged()
  } catch (e) {
    inputError.value = errorMessage(e, '保存调整失败')
  } finally {
    saving.value = false
  }
}
async function voidCorrection(correction: PayrollCorrection) {
  if (!detail.value) return
  try {
    const { value } = await feedbackDialog.prompt(
      '目标月份确认后不能作废；请填写作废原因。',
      '作废补差',
      {
        inputValidator: (v) => !!v?.trim() || '请填写原因',
        confirmButtonText: '作废',
        cancelButtonText: '取消',
      },
    )
    await cancelPayrollCorrection(detail.value.id, correction, value.trim())
    await showDetail(detail.value)
    await workflowChanged()
  } catch (e) {
    toast.error(e, '作废失败')
  }
}
async function openSettlement(row: PayrollListRecord, action: 'confirm' | 'paid') {
  const reason =
    action === 'paid'
      ? reviewError.value ||
        (reviewsMonth !== row.month ? '正在读取规则复核状态，请稍候再登记发放。' : '') ||
        (needsRuleReview(row.id) ? '规则变更尚未复核，请先完成规则复核后再登记发放。' : '')
      : ''
  if (reason) {
    await feedbackDialog.alert(reason, '暂不能登记发放', {
      confirmButtonText: '知道了',
      type: 'warning',
    }).catch(() => undefined)
    return
  }
  await settlementDialog.value?.open(row, action)
}
async function showDetail(row: Pick<PayrollRecord, 'id'>, tab?: string, loaded?: PayrollRecord) {
  const version = ++detailLoadVersion
  const current = () => version === detailLoadVersion
  detail.value = loaded ?? null
  detailTab.value = tab || 'overview'
  detailVisible.value = true
  detailLoading.value = !loaded
  detailError.value = ''
  history.value = []
  historyError.value = ''
  historyLoading.value = true
  const detailRequest = !loaded && getPayrollDetail(row.id).then((fresh) => {
    if (current()) detail.value = fresh
  }, (error) => {
    if (current()) detailError.value = errorMessage(error, '工资明细加载失败')
  }).finally(() => {
    if (current()) detailLoading.value = false
  })
  const historyRequest = getPayrollHistory(row.id).then((logs) => {
    if (current()) history.value = logs
  }, (error) => {
    if (current()) historyError.value = errorMessage(error, '操作记录加载失败')
  }).finally(() => {
    if (current()) historyLoading.value = false
  })
  await Promise.all([detailRequest, historyRequest])
}
const exporting = ref(false)
const reviewExporting = ref(false)
const reportProgress = ref('')
let reportController: AbortController | undefined
async function exportReport(kind: 'performance' | 'commission') {
  if (exporting.value || reviewExporting.value) return
  const busy = kind === 'commission' ? reviewExporting : exporting
  const filters = payrollFilters()
  const selectedRows = [...selection.value]
  const payrollIds = selectedRows.map((row) => row.id)
  reportController = new AbortController()
  const signal = reportController.signal
  busy.value = true
  reportProgress.value = '正在读取工资单'
  try {
    const query = { ...filters, begin: 0, step: 20, ...(payrollIds.length ? { payrollIds } : {}) }
    if (kind === 'performance') {
      reportProgress.value = '正在读取工资和业绩数据'
      const response = await exportPayrollReport(query, signal)
      signal.throwIfAborted()
      const { records, facts } = matchPayrollReport(response, filters.month, selectedRows)
      if (records.length === 0) {
        toast.info('当前筛选下暂无工资数据')
        return
      }
      reportProgress.value = '正在生成 Excel'
      await exportPayrollRecords(records, `项目业绩汇总_${filters.month}${payrollIds.length ? `_已选${payrollIds.length}人` : ''}`, facts)
      return
    }
    reportProgress.value = '正在核对工资和提成数据'
    const response = await retryPayrollReportRead(
      () => exportPayrollCommissionReport(query, signal),
      () => { reportProgress.value = '正在重试提成试算' },
      signal,
    )
    signal.throwIfAborted()
    const { records, facts } = matchPayrollReport(response, filters.month, selectedRows)
    if (records.length === 0) {
      toast.info('当前筛选下暂无工资数据')
      return
    }
    reportProgress.value = '正在生成 Excel'
    await exportCommissionReviewWorkbook(records, facts)
    toast.success('提成试算差异已导出，正式工资未修改')
  } catch (error) {
    if (!signal.aborted) toast.error(error, kind === 'commission' ? '提成试算失败' : '整月导出失败')
  } finally {
    busy.value = false
    reportProgress.value = ''
    reportController = undefined
  }
}
// BI 原单追溯复用正式详情接口，仍由 HR 校验工资单权限与当前版本。
const payrollRoute = useRoute()
async function openLinkedPayroll(value: unknown) {
  if (typeof value !== 'string' || !value) return
  try {
    const row = await getPayrollDetail(value)
    month.value = row.month
    await showDetail(row, undefined, row)
    await load()
  } catch (e) {
    toast.error(e, '工资单不存在或当前无访问权限')
    await load()
  }
}
watch(
  () => payrollRoute?.query.sourceId,
  (value) => void openLinkedPayroll(value),
)
onMounted(async () => {
  const sourceId = payrollRoute?.query.sourceId
  if (typeof sourceId === 'string' && sourceId) void openLinkedPayroll(sourceId)
  else void load()
  const results = await Promise.allSettled([
    loadBusinessDictionaries(
      ['PAYROLL_STATUS', 'PAYROLL_RULE_KIND', 'COMMISSION_RECIPIENT_ROLE', 'PRODUCT_UNIT'].map(
        (code) => ({ moduleCode: '', code }),
      ),
    ),
    getPayrollDepartments(false),
  ])
  const deps = results[1]
  if (deps.status === 'fulfilled') departments.value = deps.value
  results.forEach((r) => {
    if (r.status === 'rejected') toast.error(r.reason, '薪酬选项加载失败')
  })
})
</script>
<style scoped lang="scss">
.payslip-heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 24px;
  padding: 8px 0;
  flex: 0 0 auto;
  font-size: var(--app-font-size-base);
}
.payslip-heading {
  margin-bottom: 12px;
}
.payslip-heading strong {
  font-size: 18px;
}
.payslip-heading .el-button {
  margin-left: auto;
}
.payslip-heading .business-detail-hero {
  width: 100%;
  margin: 0;
}
.payslip-facts {
  width: 100%;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  margin-bottom: 0;
}
@media (max-width: 900px) {
  .payslip-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.payroll-summary strong,
.payroll-total {
  font-variant-numeric: tabular-nums;
}
.workflow-filter {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 12px;
}
.payroll-summary {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  font-size: var(--app-font-size-base);
}
.summary-card {
  min-width: 0;
  padding: 16px 20px;
  border: 1px solid var(--el-border-color-light);
  border-radius: var(--el-border-radius-base);
  background: var(--el-bg-color);
}
.summary-card-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.summary-label {
  color: var(--el-text-color-regular);
  line-height: 24px;
}
.summary-completion {
  color: var(--el-text-color-regular);
  line-height: 20px;
}
.summary-value {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0;
  line-height: 34px;
  overflow-wrap: anywhere;
}
.summary-value strong {
  font-size: 26px;
  font-weight: 600;
}
.summary-payable .summary-value strong {
  color: var(--el-color-primary);
}
@media (max-width: 900px) {
  .payroll-summary {
    grid-template-columns: 1fr;
  }
}
.summary-help {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  gap: 4px;
  padding: 4px;
  border: 0;
  border-radius: var(--el-border-radius-small);
  background: transparent;
  color: var(--el-text-color-secondary);
  font: inherit;
  font-size: var(--app-font-size-base);
  cursor: help;
}
.summary-help:hover,
.summary-help:focus-visible {
  color: var(--el-color-primary);
}
.summary-help:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.workflow-help {
  white-space: nowrap;
}
.payroll-page > .filter-card {
  flex: 0 0 auto;
}
.payroll-page > .filter-card :deep(.el-card__body) {
  overflow: visible;
  max-height: none;
}
.payroll-page > .filter-card :deep(.el-form) {
  overflow: visible;
}
.payroll-page > .result-heading {
  flex-wrap: wrap;
  flex: 0 0 auto;
}
.list-tools {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.list-tools .el-button + .el-button {
  margin-left: 0;
}
.row-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.row-actions .el-button + .el-button {
  margin-left: 0;
}
.payroll-total {
  font-variant-numeric: tabular-nums;
}
.payroll-page :deep(.el-pagination) {
  flex: 0 0 auto;
  padding: 0;
  margin: 0;
}
@media (max-width: 1100px) {
  .payroll-summary {
    gap: 8px;
  }
}

.review-groups {
  margin-bottom: 16px;
}
.review-task {
  padding: 12px 0;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
.review-task-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.review-task p {
  color: var(--el-text-color-regular);
  line-height: 1.6;
  margin: 8px 0;
}
.review-groups :deep(.el-collapse-item__title) {
  gap: 10px;
}
.review-groups li {
  overflow-wrap: anywhere;
}
.payroll-page {
  gap: 16px;
}
.page-heading,
.result-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.page-heading p,
.field-hint {
  color: var(--el-text-color-regular);
  font-size: var(--app-font-size-base);
}
.field-hint {
  flex-basis: 100%;
  margin: 6px 0 0;
}
.filter-card :deep(.el-select) {
  width: 160px;
}
.el-dialog .el-select {
  width: 100%;
}
.el-alert {
  margin-bottom: 14px;
}
.el-pagination {
  justify-content: flex-end;
  margin-top: 16px;
}
@media (max-width: 768px) {
  .page-heading,
  .result-heading {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>

<style>
.payroll-determination {
  display: flex;
  flex-direction: column;
  max-height: 92vh;
}
.payroll-determination .el-dialog__body {
  overflow: auto;
}
.payroll-determination .el-dialog__header,
.payroll-determination .el-dialog__footer {
  flex-shrink: 0;
}
</style>

<style scoped>
.payroll-v03-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  gap: 8px;
  overflow: hidden;
}
.payroll-v03-page .page-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
}
.payroll-v03-page .page-heading p {
  display: block;
  margin: 8px 0 0;
  color: var(--el-text-color-secondary);
  font-size: var(--app-font-size-base);
}
.payroll-v03-page .filter-card {
  flex-shrink: 0;
  border: 0;
  background: transparent;
  box-shadow: none;
}
.payroll-v03-page .filter-card :deep(.el-card__body) {
  padding: 4px 0 8px;
}
.payroll-v03-page .filter-card :deep(.el-form) {
  display: grid;
  grid-template-columns:
    140px minmax(140px, 180px) minmax(160px, 200px) minmax(160px, 200px)
    160px max-content;
  gap: 16px;
  align-items: end;
}
.payroll-v03-page .filter-card :deep(.el-form-item) {
  margin: 0;
  min-width: 0;
}
.payroll-v03-page .filter-actions {
  justify-self: start;
}
.payroll-v03-page .filter-actions :deep(.el-form-item__content) {
  flex-wrap: nowrap;
  gap: 8px;
}
.payroll-v03-page .filter-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.payroll-v03-page .filter-card :deep(.el-form-item__label) {
  height: 18px;
  line-height: 18px;
  margin: 0 0 4px;
  padding: 0;
  color: #64748b;
  font-size: 12px;
}
.payroll-v03-page .filter-card :deep(.el-date-editor) {
  width: 100%;
}
.payroll-v03-page .filter-card :deep(.el-select) {
  width: 100%;
}
.payroll-v03-page .list-card {
  flex: 1 1 0;
  min-height: 0;
  border-radius: 8px;
}
.payroll-v03-page .list-card :deep(.el-card__body) {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 0;
  box-sizing: border-box;
  gap: 0;
}
.payroll-v03-page .result-heading {
  padding: 0;
  margin: 0;
}
.payroll-v03-page :deep(.supply-scroll-table) {
  min-height: 0;
}
.payroll-table-title {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.payroll-list-header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
}
.payroll-list-header.is-exporting {
  flex-wrap: wrap;
}
.payroll-export-progress {
  flex: 0 0 100%;
  margin: 0;
  color: var(--el-text-color-regular);
  font-size: var(--app-font-size-base);
}
.payroll-list-header .workflow-filter {
  flex: 1;
  min-width: 0;
  padding: 0;
}
.payroll-list-header .workflow-help {
  margin-left: 0;
}
.payroll-list-header .workflow-help span {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.payroll-list-header .list-tools {
  flex: none;
  flex-wrap: nowrap;
}
.payroll-selection-bar {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding: 6px 14px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: #eff6ff;
  font-size: 12px;
}
.payroll-v03-page .result-heading {
  flex-wrap: wrap;
}
.payroll-v03-page .payroll-summary {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr 1.5fr 1.5fr;
  flex: none;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border: 0;
  border-top: 1px solid var(--el-border-color-lighter);
  border-bottom: 1px solid var(--el-border-color-lighter);
  border-radius: 0;
  background: #fff;
}
.payroll-v03-page .summary-card {
  --metric-color: #64748b;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding: 6px 12px;
  border: 1px solid color-mix(in srgb, var(--metric-color) 16%, transparent);
  border-top: 3px solid var(--metric-color);
  border-radius: 6px;
  background: color-mix(in srgb, var(--metric-color) 5%, #fff);
}
.payroll-v03-page .summary-pending-card {
  --metric-color: #b45309;
}
.payroll-v03-page .summary-gross {
  --metric-color: #2563eb;
}
.payroll-v03-page .summary-payable {
  --metric-color: #047857;
}
.payroll-v03-page .summary-card .summary-label {
  color: #64748b;
}
.payroll-v03-page .summary-value {
  color: var(--metric-color);
}
.payroll-v03-page .summary-payable .summary-value strong {
  color: var(--metric-color);
}
.payroll-v03-page .summary-card-heading {
  gap: 2px;
}
.payroll-v03-page .payroll-summary .summary-help {
  height: 20px;
  padding: 0;
}
.payroll-unit {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  white-space: nowrap;
}
.payroll-v03-page .summary-card:last-child {
  border-right-width: 1px;
}
.payroll-v03-page .summary-value {
  margin: 0;
  line-height: 24px;
  white-space: nowrap;
  flex-wrap: nowrap;
}
.payroll-v03-page .summary-value strong {
  font-size: 20px;
}
.payroll-v03-page .summary-label {
  font-size: 12px;
  line-height: 20px;
}
.payroll-v03-page .summary-completion {
  font-size: 11px;
  line-height: 18px;
}
.payroll-v03-page .summary-payable .summary-completion {
  display: block;
}
.payroll-stage-tabs {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
}
.payroll-stage-tab {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #64748b;
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.payroll-stage-tab:hover {
  background: #f1f5f9;
  color: #334155;
}
.payroll-stage-tab.is-active {
  background: #eaf2ff;
  color: #2563eb;
  font-weight: 600;
}
.payroll-stage-count {
  min-width: 20px;
  padding: 1px 6px;
  border-radius: 10px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  text-align: center;
}
.payroll-stage-tab.is-active .payroll-stage-count {
  background: #dbeafe;
  color: #2563eb;
}
.payroll-stage-tab:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: -2px;
}
.payroll-stage-tab:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.payroll-v03-page .workflow-filter {
  padding-bottom: 8px;
}
.payroll-v03-page > :deep(.el-alert) {
  margin: 0;
  padding: 6px 12px;
}
.payroll-v03-page > :deep(.review-alert--compact .el-alert__title) {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
}
.payroll-v03-page :deep(.review-alert-note) {
  font-size: 12px;
  font-weight: 400;
}
.payroll-v03-page :deep(.review-alert--compact .el-button) {
  height: auto;
  min-height: 20px;
  padding: 0;
}
.payroll-v03-page :deep(.el-table__header-wrapper .el-table__cell) {
  padding: 8px 0;
}
.payroll-v03-page :deep(.el-table__body-wrapper .el-table__cell) {
  padding: 7px 0;
}
.payroll-v03-page > :deep(.el-alert .el-alert__content) {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 8px 16px;
  align-items: center;
  flex-wrap: wrap;
  text-align: left;
}
.payroll-v03-page > :deep(.el-alert .el-alert__title) {
  justify-content: flex-start;
  width: 100%;
}
.payroll-v03-page > :deep(.el-alert .el-alert__content) {
  align-items: flex-start;
}
.payroll-v03-page :deep(.el-table__header-wrapper .cell) {
  font-size: 13px;
}
.payroll-v03-page :deep(.el-table__body-wrapper .cell) {
  font-size: 13px;
}
.payroll-v03-page .payroll-total {
  color: #1e3a5f;
  font-weight: 700;
}
.payroll-v03-page :deep(.el-table__body .el-tag) {
  border: 0;
  height: 24px;
  line-height: 24px;
}
.payroll-v03-page :deep(.el-pagination) {
  padding: 0;
  border: 0;
}
.payroll-table-footer {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 14px;
  border-top: 1px solid var(--el-border-color-lighter);
}
.payroll-v03-page > :deep(.el-alert .el-alert__description) {
  margin: 0;
}
.payroll-v03-page > :deep(.el-alert .el-alert__icon) {
  width: 20px;
  font-size: 20px;
}
.payroll-v03-page .table-viewport {
  flex: 1 1 0;
  min-height: 0;
  overflow: hidden;
}
.payroll-v03-page .payroll-list-header,
.payroll-v03-page .payroll-selection-bar {
  flex-shrink: 0;
}
.payroll-v03-page .result-heading,
.payroll-v03-page :deep(.el-pagination),
.payroll-v03-page > :deep(.el-alert) {
  flex-shrink: 0;
}
.row-actions > * {
  flex-shrink: 0;
}
.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
@media (max-width: 1000px), (max-height: 580px) {
  .payroll-v03-page {
    height: auto;
    min-height: 100%;
    overflow: visible;
  }
  .payroll-v03-page .list-card {
    flex: none;
  }
  .payroll-v03-page .table-viewport {
    flex: none;
    height: 360px;
  }
}
@media (max-width: 1000px) {
  .payroll-v03-page .payroll-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .payroll-list-header {
    flex-wrap: wrap;
  }
  .payroll-list-header .workflow-filter {
    flex-basis: 100%;
  }
  .payroll-v03-page .filter-card :deep(.el-form) {
    grid-template-columns: 1fr 1fr;
  }
}
</style>

<style scoped>
.determination-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px 24px;
}
.determination-context {
  padding: 12px 16px;
  border-radius: 8px;
  background: #f4f7fb;
  color: #52657b;
}
.determination-grid .el-input-number {
  width: 100%;
}
.determination-grid .field-hint {
  width: 100%;
  margin: 8px 0 0;
}
@media (max-width: 640px) {
  .determination-grid {
    grid-template-columns: 1fr;
  }
}
</style>
