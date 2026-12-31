<template>
  <div class="order-register-page supply-page supply-page--business-main">
    <el-alert v-if="optionError" type="warning" :closable="false" show-icon>
      {{ optionError }} <el-button link @click="loadOptions">重新加载筛选条件</el-button>
    </el-alert>
    <OrderRegisterFilterCard
      class="order-register-filter--compact"
      :loading="loading"
      @search="search"
      @reset="resetFilters"
    >
      <template #primary>
        <div class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="filters.orderDateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="下单开始日期"
            end-placeholder="下单结束日期"
            aria-label="下单时间"
          />
        </div>
        <div class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="pageFilters.paymentTimeRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="收款开始日期"
            end-placeholder="收款结束日期"
            aria-label="收款日期"
          />
        </div>
        <div class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="pageFilters.settledRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="结清开始日期"
            end-placeholder="结清结束日期"
            aria-label="结清日期"
          />
        </div>
        <div class="list-filter-field">
          <el-select v-model="pageFilters.settlementMethodCode" aria-label="结清方式" clearable placeholder="结清方式">
            <el-option v-for="item in settlementOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </div>
        <div class="list-filter-field">
          <el-input
            v-model="filters.orderNo"
            aria-label="订单号"
            clearable
            placeholder="订单号"
            @keyup.enter="search"
          />
        </div>
        <div class="list-filter-field">
          <el-input
            v-model="pageFilters.dhbOrderNo"
            aria-label="订货宝单号"
            clearable
            placeholder="订货宝单号"
            @keyup.enter="search"
          />
        </div>
        <div class="list-filter-field">
          <LocatedRecordFilter v-if="linkedStoreFilter" label="门店"
            :record-id="linkedStoreFilter" :name="linkedStoreName" clear-text="清除" @clear="clearStoreFilter" />
          <el-input
            v-else
            v-model="filters.customerName"
            aria-label="客户名称"
            clearable
            placeholder="门店名称、编号或原客户名"
            @keyup.enter="search"
          />
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-tree-select
            v-model="filters.regionCode"
            v-clear-filter-on-empty-input="() => (filters.regionCode = '')"
            :data="areaTree"
            :props="areaTreeProps"
            node-key="code"
            check-strictly
            :render-after-expand="false"
            :default-expanded-keys="areaTree.map((row) => row.code)"
            aria-label="客户归属地区"
            clearable
            filterable
            placeholder="客户归属地区"
            popper-class="order-register-tree-popper"
          />
        </div>
        <div class="list-filter-field list-filter-field--person">
          <RegisterEmployeeSelect
            v-model="filters.ownerEmployeeCode"
            label="业务员"
            title="按下单业务员筛选，个人到账请选右侧回款人"
            :options="employeeOptions"
            :search="searchEmployees"
            :loading="employeeLoading"
          />
        </div>
        <div class="list-filter-field list-filter-field--person">
          <RegisterEmployeeSelect
            v-model="pageFilters.paymentOwnerEmployeeCode"
            label="回款人"
            title="按每笔回款的业绩归属人筛选"
            :options="collectorOptions"
            :search="searchCollectors"
            :loading="employeeLoading"
          />
        </div>
        <div class="list-filter-group">
          <div class="list-filter-field list-filter-field--select">
            <el-tree-select
              v-model="filters.departmentId"
              v-clear-filter-on-empty-input="() => (filters.departmentId = null)"
              :data="departmentOptionsTree"
              :props="departmentTreeProps"
              node-key="id"
              check-strictly
              :render-after-expand="false"
              :default-expanded-keys="departmentOptionsTree.map((row) => row.id)"
              aria-label="部门"
              clearable
              filterable
              placeholder="选择部门"
              popper-class="order-register-tree-popper"
            />
          </div>
          <el-checkbox v-model="filters.includeSubDepartments">含子部门</el-checkbox>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.discountStatus"
            aria-label="优惠情况"
            clearable
            placeholder="优惠情况"
          >
            <el-option label="全部" value="" />
            <el-option label="有优惠" value="true" />
            <el-option label="无优惠" value="false" />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.orderStatusCode"
            aria-label="订单状态"
            clearable
            placeholder="订单状态"
          >
            <el-option
              v-for="item in orderStatusOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.paymentStatusCode"
            aria-label="收款状态"
            clearable
            placeholder="收款状态"
          >
            <el-option
              v-for="item in paymentStatusOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.dhbLinked"
            aria-label="订货宝关联单"
            clearable
            placeholder="订货宝关联单"
          >
            <el-option label="已关联" value="true" />
            <el-option label="未关联" value="false" />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.invoiceStatusCode"
            aria-label="发票状态"
            clearable
            placeholder="发票状态"
          >
            <el-option
              v-for="item in invoiceStatusOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--person">
          <el-select
            v-model="filters.createdBy"
            v-clear-filter-on-empty-input="() => (filters.createdBy = '')"
            aria-label="创建人"
            clearable
            filterable
            placeholder="创建人"
          >
            <el-option v-for="name in creatorOptions" :key="name" :label="name" :value="name" />
          </el-select>
        </div>
      </template>
    </OrderRegisterFilterCard>

    <el-alert
      v-if="totals.missingLineOrderCount"
      :closable="false"
      type="warning"
      :title="`当前筛选有 ${totals.missingLineOrderCount} 笔订单缺少明细，订货金额、优惠额及优惠率暂无法完整计算。`"
    />
    <OrderStatisticsPanel
      title="订单统计"
      :columns="8"
      :brief="`订单金额 ${moneyText(totals.payableAmount)}`"
    >
      <div v-if="totals.periodReceiptAmount != null" class="receipt-summary" aria-label="期间到账统计">
        <span>本期到账 <strong>{{ moneyText(totals.periodReceiptAmount) }}</strong></span>
        <span>已确认 {{ moneyText(totals.periodConfirmedAmount) }}</span>
        <span>待确认 {{ moneyText(totals.periodPendingAmount) }}</span>
        <small>按实际到账日统计。核对个人到账请选“回款人”，清空“业务员”和下单日期。</small>
      </div>
      <div class="order-summary order-summary--orders" aria-label="金额统计">
        <div class="order-summary__metric order-summary__metric--payable">
          <span class="order-summary__label">订单金额</span>
          <strong class="order-summary__value">{{ moneyText(totals.payableAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--paid">
          <el-tooltip
            content="所选整单的全部有效回款，含其他月份、其他回款人的金额。"
            placement="top"
          >
            <span class="order-summary__label">订单累计已收</span>
          </el-tooltip>
          <strong class="order-summary__value">{{ moneyText(totals.paidAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--paid">
          <el-tooltip
            content="订单累计已收 ÷ 订单金额。收款日期和回款人必须匹配同一笔回款，订单金额为零时不计算。"
            placement="top"
          >
            <span class="order-summary__label">回款率</span>
          </el-tooltip>
          <strong class="order-summary__value">{{
            repaymentRateText(totals.paidAmount, totals.payableAmount)
          }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--unpaid">
          <span class="order-summary__label">待收金额</span>
          <strong class="order-summary__value">{{ moneyText(totals.unpaidAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--count">
          <el-tooltip
            content="当前筛选全部下单客户，按客户ID去重；未关联客户不计入。"
            placement="top"
          >
            <span class="order-summary__label">客户数</span>
          </el-tooltip>
          <strong class="order-summary__value">{{ totals.customerCount ?? '-' }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--ordered">
          <el-tooltip content="当前筛选全部订单的有效明细：单价×数量合计。" placement="top">
            <span class="order-summary__label">订货金额</span>
          </el-tooltip>
          <strong class="order-summary__value">{{ moneyText(totals.originalAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--discount">
          <span class="order-summary__label">优惠额</span>
          <strong class="order-summary__value">{{ moneyText(totals.discountAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--discount">
          <el-tooltip
            content="（订货金额合计－订单金额合计）÷订货金额合计；不平均各订单优惠率。订货金额为零时不计算。"
            placement="top"
          >
            <span class="order-summary__label">优惠率</span>
          </el-tooltip>
          <strong class="order-summary__value">{{ discountRateText(totals.discountRate) }}</strong>
        </div>
      </div>
    </OrderStatisticsPanel>

    <el-card class="list-card" shadow="never">
      <div class="table-viewport">
        <el-table
          class="business-table supply-scroll-table order-register-table"
          height="100%"
          v-loading="loading"
          :data="pageData.items"
          :row-class-name="rowClassName"
          row-key="id"
          :default-sort="{ prop: 'orderDate', order: 'descending' }"
          @sort-change="changeSort"
        >
          <template #empty>
            <div v-if="loadFailed" class="order-load-failed">
              <span>订单列表加载失败，当前没有可展示的数据。</span>
              <el-button link type="primary" @click="loadOrders">重新加载</el-button>
            </div>
            <span v-else>暂无数据</span>
          </template>
          <el-table-column
            type="index"
            label="序号"
            width="70"
            fixed="left"
            :index="tableRowIndex"
          />
          <el-table-column label="订单号" width="170" fixed="left" sortable="custom" prop="orderNo">
            <template #default="{ row }">
              <el-link type="primary" underline="never" @click.stop="openDetail(row)">
                <span class="order-no-cell">{{ row.orderNo || '-' }}</span>
              </el-link>
            </template>
          </el-table-column>
          <el-table-column
            prop="customerName"
            label="客户名称"
            width="190"
            fixed="left"
            show-overflow-tooltip
          >
            <template #default="{ row }"
              ><OrderStoreName :store="pageData.stores?.[String(row.id)]" :original="row.customerName" /></template
            >
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('ownerEmployee')"
            label="业务员"
            width="120"
          >
            <template #default="{ row }"
              ><strong class="order-party-name">{{
                employeeLabel(row.ownerEmployeeCode, row.ownerEmployeeName)
              }}</strong></template
            >
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('paymentOwner')"
            label="回款人"
            width="140"
          >
            <template #default="{ row }">
              <PaymentContributions :names="row.paymentOwnerNames" :entries="row.paymentContributions" />
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('payableAmount')"
            label="订单金额"
            width="120"
            align="right"
            prop="payableAmount"
            sortable="custom"
          >
            <template #header>
              <el-tooltip content="折扣、优惠后真实下单的实际应收金额。" placement="top">
                <span class="column-header-hint">订单金额</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">
              <span class="amount amount--strong">{{ moneyText(row.payableAmount) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('paidAmount')"
            label="订单累计已收"
            width="120"
            align="right"
            prop="paidAmount"
          >
            <template #default="{ row }">
              <span class="amount amount--paid">{{ moneyText(row.paidAmount) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('unpaidAmount')"
            label="待收金额"
            width="120"
            align="right"
            prop="unpaidAmount"
          >
            <template #default="{ row }">
              <span
                class="amount"
                :class="Number(row.unpaidAmount) > 0 ? 'amount--due' : 'amount--muted'"
              >
                {{ moneyText(row.unpaidAmount) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('paymentStatus')"
            label="收款状态"
            width="110"
          >
            <template #default="{ row }">
              <el-tag
                class="order-status-tag"
                :type="orderPaymentStatusTag(row.paymentStatusCode)"
                effect="light"
              >
                {{ orderPaymentStatusLabel(row.paymentStatusCode) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('paymentTime')"
            label="收款日期"
            width="170"
            sortable="custom"
            prop="paymentTime"
          >
            <template #header>
              <el-tooltip content="筛选收款日期或回款人时显示符合条件的最近一次到账日期。查结清订单请按结清日期筛选。"
                ><span class="column-header-hint">收款日期</span></el-tooltip
              >
            </template>
            <template #default="{ row }">
              <el-link
                v-if="row.paymentTime && canViewOrders"
                class="payment-time-link"
                type="primary"
                underline="hover"
                title="查看此订单的回款记录"
                @click.stop="openPayments(row)"
                >{{ displayDateTime(row.paymentTime) }}</el-link
              >
              <span v-else-if="row.paymentTime">{{ displayDateTime(row.paymentTime) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="orderColumns.isVisible('settledAt')" label="结清时间" width="176">
            <template #header>
              <el-tooltip content="按财务已确认的回款和生效的应收调减确定。整单共用一个结清时间，未结清显示横线。">
                <span>结清时间</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">{{ row.settlement ? displayDateTime(row.settlement.settledAt) : '—' }}</template>
          </el-table-column>
          <el-table-column v-if="orderColumns.isVisible('settlementMethod')" label="结清方式" width="116" show-overflow-tooltip>
            <template #default="{ row }">
              <span :title="settlementMethodHint(row.settlement)">{{ settlementMethodLabel(row.settlement) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="orderColumns.isVisible('performanceMonth')" label="业绩所属月份" width="126">
            <template #default="{ row }">{{ row.settlement?.performanceMonth || '—' }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('orderDate')"
            label="下单时间"
            width="170"
            sortable="custom"
            prop="orderDate"
          >
            <template #default="{ row }">{{ displayDateTime(row.orderDate) }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('departmentName')"
            label="部门"
            width="140"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{
              departmentLabel(row.departmentId, row.departmentName)
            }}</template>
          </el-table-column>
          <el-table-column v-if="orderColumns.isVisible('regionName')" label="归属地区" width="140">
            <template #default="{ row }">{{ areaLabel(row.regionCode, row.regionName) }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('originalAmount')"
            label="订货金额"
            width="120"
            align="right"
            prop="originalAmount"
          >
            <template #header>
              <el-tooltip
                content="所有有效订单明细的单价×数量合计；缺少明细时不以订单头金额代替。"
                placement="top"
              >
                <span class="column-header-hint">订货金额</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">
              <span class="amount amount--muted">{{ moneyText(row.originalAmount) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('discountAmount')"
            label="优惠额"
            width="120"
            align="right"
            prop="discountAmount"
            sortable="custom"
          >
            <template #default="{ row }">{{ moneyText(row.discountAmount) }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('discountRate')"
            label="优惠率"
            width="100"
            align="right"
            prop="discountRate"
            sortable="custom"
          >
            <template #default="{ row }">{{ discountRateText(row.discountRate) }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('orderStatus')"
            label="订单状态"
            width="110"
          >
            <template #default="{ row }">
              <el-tooltip
                :disabled="!orderStatusHint(row as OrderRegisterOrderItem)"
                :content="orderStatusHint(row as OrderRegisterOrderItem)"
                placement="top"
              >
                <el-tag
                  class="order-status-tag"
                  :type="orderStatusTag(row.orderStatusCode)"
                  effect="light"
                >
                  {{ orderStatusLabel(row.orderStatusCode) }}
                </el-tag>
              </el-tooltip>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('invoiceStatus')"
            label="发票状态"
            width="110"
          >
            <template #default="{ row }">
              <el-tag
                class="order-status-tag"
                :type="orderInvoiceStatusTag(row.invoiceStatusCode)"
                effect="light"
              >
                {{ orderInvoiceStatusText(row as OrderRegisterOrderItem) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('checkedAmount')"
            label="已确认金额"
            width="120"
            align="right"
            prop="checkedAmount"
          >
            <template #default="{ row }">
              <span class="amount amount--muted">{{ moneyText(row.checkedAmount) }}</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('shipmentTime')"
            label="发货时间"
            width="170"
          >
            <template #default="{ row }">{{ displayDateTime(row.shipmentTime) }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('dhbOrderNo')"
            label="订货宝订单号"
            width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.dhbOrderNo || '-' }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('sourceOrderNo')"
            label="来源单号"
            width="150"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.sourceOrderNo || '-' }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('createdBy')"
            label="创建人"
            width="110"
            show-overflow-tooltip
          >
            <template #header>
              <el-tooltip content="来源系统真实创建人；无来源时为本系统记录人。" placement="top">
                <span class="column-header-hint">创建人</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">{{ row.createdBy || '-' }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('createdTime')"
            label="创建时间"
            width="170"
            sortable="custom"
            prop="createdTime"
          >
            <template #default="{ row }">{{ displayDateTime(row.createdTime) }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('updatedBy')"
            label="修改人"
            width="110"
            show-overflow-tooltip
          >
            <template #header>
              <el-tooltip content="来源系统真实修改人；无来源时为本系统记录人。" placement="top">
                <span class="column-header-hint">修改人</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">{{ row.updatedBy || '-' }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('updatedTime')"
            label="修改时间"
            width="170"
          >
            <template #default="{ row }">{{ displayDateTime(row.updatedTime) }}</template>
          </el-table-column>
          <el-table-column v-if="orderColumns.isVisible('syncRemark')" label="同步备注" width="170">
            <template #default="{ row }"><OrderSyncRemark :review="row.syncReview" /></template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('syncedBy')"
            label="同步人"
            width="110"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.syncedBy || '-' }}</template>
          </el-table-column>
          <el-table-column
            v-if="orderColumns.isVisible('syncedAt')"
            label="同步时间"
            width="170"
            sortable="custom"
            prop="syncedAt"
          >
            <template #default="{ row }">{{ displayDateTime(row.syncedAt) }}</template>
          </el-table-column>
          <el-table-column v-if="can('order:logistics-cost:read')" label="物流关联" width="130"
            ><template #default="{ row }"
              ><el-button
                link
                type="primary"
                @click="openDetail(row as OrderRegisterOrderItem, 'logistics')"
                >{{
                  logisticsCounts === null
                    ? '-'
                    : logisticsCounts[row.orderNo]
                      ? `已关联${logisticsCounts[row.orderNo]}笔`
                      : '未关联'
                }}</el-button
              ></template
            ></el-table-column
          >
          <el-table-column label="操作" width="225" fixed="right" class-name="order-actions-cell">
            <template #default="{ row }">
              <el-button
                v-if="
                  can('order:logistics-cost:write') &&
                  !['DRAFT', 'CANCELLED'].includes(row.orderStatusCode)
                "
                link
                type="primary"
                size="small"
                @click="openSalesLogistics(row as OrderRegisterOrderItem)"
                >选择物流</el-button
              >
              <el-button
                v-if="canViewOrders"
                class="order-action order-action--detail"
                link
                type="primary"
                size="small"
                @click="openLines(row)"
              >
                明细
              </el-button>
              <el-button
                v-if="canInvoiceOrders && isInvoiceNotApplied(row as OrderRegisterOrderItem)"
                class="order-action order-action--invoice-apply"
                link
                type="primary"
                title="申请发票"
                size="small"
                @click="openInvoiceApply(row as OrderRegisterOrderItem)"
              >
                发票
              </el-button>
              <el-button
                v-else-if="canInvoiceOrders"
                class="order-action order-action--invoice-view"
                link
                type="primary"
                title="查看发票"
                size="small"
                @click="openInvoice(row as OrderRegisterOrderItem)"
              >
                发票
              </el-button>
              <el-button
                v-if="canDeleteOrder(row as OrderRegisterOrderItem)"
                class="order-action order-action--delete"
                link
                type="danger"
                size="small"
                @click="deleteDraftOrder(row as OrderRegisterOrderItem)"
              >
                <SupplyActionLabel code="order:delete" fallback="删除" />
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <ListTableFooter>
        <template #actions>
          <el-button v-if="can('order:export', 'order:read')" plain :loading="exporting" @click="exportCsv"><SupplyActionLabel code="order:export" fallback="导出" /></el-button>
          <el-button v-if="can('order:monthly-performance:export', 'order:read')" plain @click="monthlyExportVisible = true"><SupplyActionLabel code="order:monthly-performance:export" fallback="月业绩导出" /></el-button>
          <TableColumnSettings
            size="default"
            plain
            :columns="orderColumns.columns"
            :visibility="orderColumns.visibility"
            @change="orderColumns.setVisible"
            @reset="orderColumns.reset"
          />
          <OrderPackageSyncButton plain @completed="loadOrders" />
        </template>
        <CompactPagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :total="pageData.total"
          :page-sizes="[20, 50, 100, 200]"
          @size-change="onPageSizeChange"
          @current-change="loadOrders"
        />
      </ListTableFooter>
    </el-card>

    <el-dialog v-model="monthlyExportVisible" title="月业绩导出" width="580px">
      <p>导出城市、销售两张汇总表，包含所选月份的交易额、回款额和未回款额。</p>
      <el-date-picker
        v-model="monthlyRange"
        type="monthrange"
        value-format="YYYY-MM"
        start-placeholder="开始月份"
        end-placeholder="结束月份"
        range-separator="至"
        aria-label="业绩月份"
        :disabled-date="(date: Date) => date.getTime() > Date.now()"
        style="width: 100%"
      />
      <p class="monthly-export-note">
        交易额按下单月份、回款额按实际回款月份，未回款额为月末累计欠款（当前月截至导出时）。导出全部可见订单，不受列表筛选和分页影响。
      </p>
      <template #footer>
        <el-button @click="monthlyExportVisible = false">取消</el-button>
        <el-button v-if="can('order:monthly-performance:export', 'order:read')" type="primary" :loading="monthlyExporting" @click="exportMonthlyPerformance"
          >导出 Excel</el-button
        >
      </template>
    </el-dialog>
    <SalesLogisticsChooser
      v-if="salesLogisticsOrderId && salesLogisticsOpen"
      v-model="salesLogisticsOpen"
      :order-id="salesLogisticsOrderId"
      @saved="refreshLogisticsCounts"
      @view="viewSalesTransport"
    />
    <TransportRecordEditor
      v-if="salesTransportOpen"
      v-model="salesTransportOpen"
      :detail="salesTransport"
      readonly
    />
    <OrderRegisterDetailDrawer
      :model-value="detailVisible"
      @update:model-value="setDetailVisible"
      :order-id="detailOrderId"
      :store-id="linkedStoreFilter"
      :initial-tab="detailTab"
      @logistics-changed="refreshLogisticsCounts"
      @attribution-changed="loadOrders"
    />

    <OrderInvoiceApplyDialog
      v-model="invoiceApplyVisible"
      :order-no="invoiceApplyOrderNo"
      @applied="loadOrders"
    />
  </div>
</template>

<script setup lang="ts">
import OrderSyncRemark from './components/OrderSyncRemark.vue'
import LocatedRecordFilter from '@/components/supply/LocatedRecordFilter.vue'
import { useListLocation, validRecordId } from '@/composables/useListLocation'
import SupplyActionLabel from '@/components/supply/SupplyActionLabel.vue'
import {
  loadOrderDictionaries,
  orderLifecycleOptions,
  paymentDictionaryOptions,
} from '@/utils/order-register-status'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { businessMonth, businessMonthRange } from '@/utils/business-date'
import { useRoute, useRouter } from 'vue-router'
import { toast, feedbackDialog } from '@/utils/feedback'
import OrderPackageSyncButton from '@/components/supply/OrderPackageSyncButton.vue'
import RegisterEmployeeSelect from './components/RegisterEmployeeSelect.vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import SalesLogisticsChooser from './components/SalesLogisticsChooser.vue'
import TransportRecordEditor from '../cost/TransportRecordEditor.vue'
import { getTransport, type TransportDetail } from '@/api/core/transport-records'
import { getSalesLogisticsCounts } from '@/api/core/sales-logistics'
import OrderRegisterDetailDrawer from './components/OrderRegisterDetailDrawer.vue'
import OrderInvoiceApplyDialog from './components/OrderInvoiceApplyDialog.vue'
import TableColumnSettings from '@/components/supply/TableColumnSettings.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import OrderStatisticsPanel from '@/components/supply/OrderStatisticsPanel.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import PaymentContributions from './components/PaymentContributions.vue'
import { displayDateTime } from '@/utils/business-date'
import {
  settlementMethodHint,
  settlementMethodLabel,
  settlementMethodOptions,
  moneyText,
  repaymentRateText,
  orderPaymentStatusLabel,
  orderPaymentStatusTag,
  orderStatusLabel,
  orderStatusTag,
} from '@/utils/order-register-status'
import { orderInvoiceStatusLabel, orderInvoiceStatusTag } from '@/utils/order-invoice-status'
import { dateRangeParams, empty, orderRegisterDateParams } from '@/utils/order-register-query'
import { submitExport } from '@/utils/export-center'
import { downloadBlob } from '@/utils/file-download'
import {
  exportOrderRegisterCsv,
  getMonthlyPerformance,
  getOrderRegisterOrders,
  type OrderRegisterOrderItem,
  type OrderRegisterOrderPage,
} from '@/api/core/order-register'
import { deleteSalesOrder } from '@/api/core/order-sales'
import OrderStoreName from './components/OrderStoreName.vue'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
import { vClearFilterOnEmptyInput } from '@/utils/filter-select-clear'
import { useOrderRegisterCommonFilters } from '@/composables/useOrderRegisterQuery'
import { usePaymentFilterOptions } from '@/composables/usePaymentFilterOptions'
import { useColumnSettings } from '@/composables/useColumnSettings'

const router = useRouter()
const route = useRoute()
const { can } = useSupplyPermissions()
const canViewOrders = computed(() => can('order:register-orders:read'))
const canInvoiceOrders = computed(() => can('order:invoice:write'))

const orderColumns = useColumnSettings('order-list', [
  { key: 'customerName', label: '客户名称', locked: true },
  { key: 'ownerEmployee', label: '业务员' },
  { key: 'paymentOwner', label: '回款人' },
  { key: 'payableAmount', label: '订单金额' },
  { key: 'paidAmount', label: '订单累计已收' },
  { key: 'unpaidAmount', label: '待收金额' },
  { key: 'paymentStatus', label: '收款状态' },
  { key: 'paymentTime', label: '收款日期' },
  { key: 'settledAt', label: '结清时间' },
  { key: 'settlementMethod', label: '结清方式' },
  { key: 'performanceMonth', label: '业绩所属月份' },
  { key: 'orderDate', label: '下单时间' },
  { key: 'departmentName', label: '部门' },
  { key: 'regionName', label: '归属地区' },
  { key: 'originalAmount', label: '订货金额' },
  { key: 'discountAmount', label: '优惠额' },
  { key: 'discountRate', label: '优惠率' },
  { key: 'orderStatus', label: '订单状态' },
  { key: 'invoiceStatus', label: '发票状态' },
  { key: 'checkedAmount', label: '已确认金额' },
  { key: 'shipmentTime', label: '发货时间' },
  { key: 'dhbOrderNo', label: '订货宝订单号' },
  { key: 'sourceOrderNo', label: '来源单号' },
  { key: 'createdBy', label: '创建人', defaultVisible: false },
  { key: 'createdTime', label: '创建时间', defaultVisible: false },
  { key: 'updatedBy', label: '修改人', defaultVisible: false },
  { key: 'updatedTime', label: '修改时间', defaultVisible: false },
  { key: 'syncRemark', label: '同步备注', defaultVisible: true },
  { key: 'syncedBy', label: '同步人', defaultVisible: false },
  { key: 'syncedAt', label: '同步时间', defaultVisible: false },
])
const {
  areaTree,
  departmentOptionsTree,
  employeeOptions, collectorOptions, searchCollectors,
  employeeLoading, optionError,
  creatorOptions,
  areaTreeProps,
  departmentTreeProps,
  loadOptions,
  searchEmployees,
  areaLabel,
  departmentLabel,
  employeeLabel,
} = usePaymentFilterOptions('orders')
const { filters, resetCommonFilters } = useOrderRegisterCommonFilters()
const pageFilters = reactive({
  paymentOwnerEmployeeCode: '',
  settlementMethodCode: '',
  settledRange: null as [string, string] | null,
  paymentTimeRange: null as [string, string] | null,
  discountStatus: '' as string | undefined,
  dhbOrderNo: '',
  orderStatusCode: '',
  paymentStatusCode: '',
  invoiceStatusCode: '',
  /** '' 不过滤；'true' 已关联订货宝订单号；'false' 未关联。 */
  dhbLinked: '',
})

const orderStatusOptions = computed(orderLifecycleOptions)
const settlementOptions = computed(settlementMethodOptions)
const paymentStatusOptions = computed(() => paymentDictionaryOptions('ORDER_COLLECTION_STATUS'))
/** 与列表展示口径一致：已撤回和没有发票行都按“未申请”处理。 */
const invoiceStatusOptions = [
  { value: 'NOT_APPLIED', label: '未申请' },
  { value: 'PENDING', label: '待开票' },
  { value: 'INVOICED', label: '已开票' },
]

const loading = ref(false)
const loadFailed = ref(false)
const exporting = ref(false)
const currentPage = ref(1)
const pageSize = ref(20)
const sortBy = ref<
  | 'createdTime'
  | 'orderDate'
  | 'syncedAt'
  | 'orderNo'
  | 'payableAmount'
  | 'discountAmount'
  | 'discountRate'
  | 'paymentTime'
>('orderDate')
const sortDirection = ref<'asc' | 'desc'>('desc')
const emptyPage = (): OrderRegisterOrderPage => ({
  total: 0,
  begin: 0,
  step: 20,
  items: [],
  totals: {
    originalAmount: 0,
    payableAmount: 0,
    paidAmount: 0,
    unpaidAmount: 0,
    checkedAmount: 0,
  },
  coverage: null,
})
const pageData = ref(emptyPage())
const { currentId, rowClassName } = useListLocation<OrderRegisterOrderItem>(row => row.id)
const linkedStoreFilter = computed(() => {
  const id = route.query.storeId
  return route.path === '/supply-chain/order/sales-orders' && validRecordId(id) ? id : undefined
})
const linkedStoreName = ref('')
const totals = computed(() => pageData.value.totals)

function discountRateText(value: number | null | undefined): string {
  return value == null ? '-' : `${(value * 100).toFixed(2)}%`
}

const monthlyExportVisible = ref(false)
const monthlyExporting = ref(false)
const reportNow = businessMonth(new Date())
const reportYear = Number(reportNow.slice(0, 4))
const reportMonth = Number(reportNow.slice(5))
const monthlyRange = ref<[string, string] | null>([
  `${reportMonth < 4 ? reportYear - 1 : reportYear}-04`,
  `${reportYear}-${String(reportMonth).padStart(2, '0')}`,
])
async function exportMonthlyPerformance() {
  if (!can('order:monthly-performance:export', 'order:read')) return
  if (!monthlyRange.value?.[0] || !monthlyRange.value?.[1]) {
    toast.warning('请选择业绩月份')
    return
  }
  monthlyExporting.value = true
  try {
    const { performanceMonths, monthlyPerformanceBlob } =
      await import('@/utils/monthly-performance-export')
    const [monthFrom, monthTo] = monthlyRange.value
    performanceMonths(monthFrom, monthTo)
    const report = await getMonthlyPerformance({ monthFrom, monthTo })
    const blob = await monthlyPerformanceBlob(report)
    downloadBlob(blob, `月业绩汇总_${monthFrom}_${monthTo}.xlsx`)
    monthlyExportVisible.value = false
  } catch (reason) {
    toast.error(reason, '月业绩导出失败，请重试')
  } finally {
    monthlyExporting.value = false
  }
}

const logisticsCounts = ref<Record<string, number> | null>(null)
const salesLogisticsOpen = ref(false),
  salesLogisticsOrderId = ref<string | number | null>(null)
const salesTransportOpen = ref(false)
const salesTransport = ref<TransportDetail | null>(null)
async function viewSalesTransport(id: string) {
  try {
    salesTransport.value = await getTransport(id)
    salesTransportOpen.value = true
  } catch (error) {
    toast.error(error, '运输详情加载失败')
  }
}
let logisticsCountSerial = 0
function openSalesLogistics(row: OrderRegisterOrderItem) {
  salesLogisticsOrderId.value = row.id
  salesLogisticsOpen.value = true
}
async function refreshLogisticsCounts() {
  const current = ++logisticsCountSerial
  logisticsCounts.value = null
  if (!can('order:logistics-cost:read')) return
  try {
    const values = await getSalesLogisticsCounts(pageData.value.items.map((r) => r.orderNo))
    if (current === logisticsCountSerial) logisticsCounts.value = values
  } catch {
    /* 摘要加载失败保留-，不把未知误报为未关联。 */
  }
}
const detailVisible = ref(false)
const detailOrderId = ref<string | number | null>(null)
const detailTab = ref('overview')

// 页签保存完整地址。仅在用户关闭直达订单时记住收起，新点订单链接仍按原地址展开。
function setDetailVisible(visible: boolean) {
  detailVisible.value = visible
  if (visible || !linkedStoreFilter.value || !route.query.orderNo || route.query.detail === 'closed') return
  void router.replace({ path: route.path, query: { ...route.query, detail: 'closed' } })
}

const invoiceApplyVisible = ref(false)
const invoiceApplyOrderNo = ref('')

/** 列表入口只在未申请（含已撤回）时出现；已申请的发票在发票管理页处理。 */
function isInvoiceNotApplied(row: { invoiceStatusCode?: string | null }) {
  const status = row.invoiceStatusCode
  return !status || status === 'NOT_APPLIED' || status === 'REVOKED'
}

function openInvoice(row: { orderNo?: string; invoiceStatusCode?: string | null }) {
  if (isInvoiceNotApplied(row)) {
    openInvoiceApply(row)
    return
  }
  // 已申请（待开票/已开票）：跳到发票管理页并按订单号过滤，集中处理
  void router.push({
    path: '/supply-chain/order/invoices',
    query: { orderNo: row.orderNo },
  })
}

function openInvoiceApply(row: { orderNo?: string }) {
  if (!row.orderNo) return
  invoiceApplyOrderNo.value = row.orderNo
  invoiceApplyVisible.value = true
}

function buildQuery() {
  const dateParams = orderRegisterDateParams(filters.orderDateRange)
  const storeId = linkedStoreFilter.value
  return {
    begin: (currentPage.value - 1) * pageSize.value,
    step: pageSize.value,
    orderNo: empty(filters.orderNo),
    dhbOrderNo: empty(pageFilters.dhbOrderNo),
    storeId,
    customerName: storeId ? undefined : empty(filters.customerName),
    regionCode: empty(filters.regionCode),
    ownerEmployeeCode: empty(filters.ownerEmployeeCode),
    paymentOwnerEmployeeCode: empty(pageFilters.paymentOwnerEmployeeCode),
    departmentId: filters.departmentId ?? undefined,
    includeSubDepartments: filters.includeSubDepartments,
    createdBy: empty(filters.createdBy),
    orderStatusCode: empty(pageFilters.orderStatusCode),
    paymentStatusCode: empty(pageFilters.paymentStatusCode),
    invoiceStatusCode: empty(pageFilters.invoiceStatusCode),
    dhbLinked: empty(pageFilters.dhbLinked) == null ? undefined : pageFilters.dhbLinked === 'true',
    hasDiscount:
      empty(pageFilters.discountStatus) == null ? undefined : pageFilters.discountStatus === 'true',
    sortBy: sortBy.value,
    sortDirection: sortDirection.value,
    ...dateParams,
    settlementMethodCode: empty(pageFilters.settlementMethodCode),
    ...dateRangeParams(pageFilters.settledRange, 'settledFrom', 'settledTo'),
    ...dateRangeParams(pageFilters.paymentTimeRange, 'paymentTimeFrom', 'paymentTimeTo'),
  }
}

let orderRequest = 0
async function loadOrders() {
  await fetchOrders()
}
async function fetchOrders(requestedOrderNo?: string, expand = true) {
  const request = ++orderRequest
  const query = buildQuery()
  loading.value = true
  loadFailed.value = false
  try {
    if (route.query.storeId !== undefined && !query.storeId) throw new Error('门店编号无效，请重置查询')
    const page = await getOrderRegisterOrders(query)
    if (request !== orderRequest) return
    if (query.storeId) {
      const stores = page.items.map(row => page.stores?.[String(row.id)])
      if (stores.some(store => store?.storeId !== query.storeId)) throw new Error('订单关联的门店已变化，请重新查询')
      const name = stores.find(store => store?.storeName)?.storeName
      if (name) linkedStoreName.value = name
    }
    pageData.value = page
    if (requestedOrderNo) {
      const exact = page.items.filter(row => row.orderNo === requestedOrderNo)
      if (exact.length === 1) {
        currentId.value = String(exact[0].id)
        if (expand && query.storeId && page.total === 1) openDetail(exact[0])
      }
    }
    void refreshLogisticsCounts()
  } catch (reason) {
    if (request !== orderRequest) return
    pageData.value = emptyPage()
    linkedStoreName.value = ''
    loadFailed.value = true
    toast.error(reason, '订单列表加载失败，请稍后重试')
  } finally {
    if (request === orderRequest) loading.value = false
  }
}

function search() {
  currentPage.value = 1
  void loadOrders()
}

function clearFilters() {
  pageFilters.paymentOwnerEmployeeCode = ''
  pageFilters.paymentTimeRange = null
  pageFilters.settlementMethodCode = ''
  pageFilters.settledRange = null
  pageFilters.discountStatus = ''
  resetCommonFilters()
  pageFilters.orderStatusCode = ''
  pageFilters.paymentStatusCode = ''
  pageFilters.invoiceStatusCode = ''
  pageFilters.dhbLinked = ''
  pageFilters.dhbOrderNo = ''
  sortBy.value = 'orderDate'
  sortDirection.value = 'desc'
}

function resetFilters() {
  if (route.query.storeId !== undefined) return clearStoreFilter(true)
  currentId.value = ''
  clearFilters()
  search()
}
function clearStoreFilter(reset = false) {
  const query = { ...route.query }
  delete query.storeId
  delete query.detail
  if (reset) delete query.orderNo
  void router.replace({ path: route.path, query })
}

function onPageSizeChange() {
  currentPage.value = 1
  void loadOrders()
}

function tableRowIndex(index: number): number {
  return (currentPage.value - 1) * pageSize.value + index + 1
}

function changeSort({ prop, order }: { prop: string | null; order: string | null }) {
  const allowed = new Set([
    'createdTime',
    'orderDate',
    'syncedAt',
    'orderNo',
    'payableAmount',
    'discountAmount',
    'discountRate',
    'paymentTime',
  ])
  if (prop && order && allowed.has(prop)) {
    sortBy.value = prop as typeof sortBy.value
    sortDirection.value = order === 'ascending' ? 'asc' : 'desc'
  } else {
    sortBy.value = 'orderDate'
    sortDirection.value = 'desc'
  }
  search()
}

function openDetail(row: { id?: string | number }, tab = 'overview') {
  currentId.value = String(row.id ?? '')
  detailTab.value = tab
  detailOrderId.value = row.id ?? null
  detailVisible.value = true
}

/** 资料待完善仅提示，不替代订单主状态。 */
function needsCompletion(row: OrderRegisterOrderItem) {
  return row.orderStatusCode === 'DRAFT' && row.dataQualityStatusCode === 'NEEDS_REVIEW'
}

function orderStatusHint(row: OrderRegisterOrderItem) {
  if (needsCompletion(row)) return '资料待完善，补齐客户与商品后可提交'
  return ''
}

function orderInvoiceStatusText(row: OrderRegisterOrderItem) {
  if (row.invoiceStatusCode === 'REVOKED') return '未申请'
  return row.invoiceStatusName || orderInvoiceStatusLabel(row.invoiceStatusCode)
}

function openLines(row: { orderNo?: string }) {
  if (row.orderNo) {
    void router.push({ path: '/supply-chain/order/lines', query: { orderNo: row.orderNo } })
  }
}

function openPayments(row: { orderNo?: string }) {
  if (row.orderNo) {
    void router.push({
      path: '/supply-chain/order/sales-payments',
      query: { orderNo: row.orderNo },
    })
  }
}

/** 与订单编辑一致：只有草稿可删，订货宝来源不允许在这里删除。 */
function canDeleteOrder(row: OrderRegisterOrderItem) {
  return (
    can('order:delete') &&
    row.orderStatusCode === 'DRAFT' &&
    (!row.sourceSystemCode || row.sourceSystemCode === 'FEISHU')
  )
}

async function deleteDraftOrder(row: OrderRegisterOrderItem) {
  try {
    await feedbackDialog.confirm(`确认删除草稿订单 ${row.orderNo}？`, '删除草稿订单', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
    await deleteSalesOrder(row.id, row.revision)
    if (String(detailOrderId.value) === String(row.id)) {
      detailVisible.value = false
    }
    toast.success('草稿订单已删除')
    await loadOrders()
  } catch (reason) {
    toast.error(reason, '草稿订单删除失败')
  }
}

async function exportCsv() {
  if (!can('order:export', 'order:read')) return
  exporting.value = true
  try {
    const query = buildQuery()
    const params: Record<string, unknown> = { ...query }
    delete params.begin
    delete params.step
    await submitExport(() => exportOrderRegisterCsv('orders', params))
  } catch (reason) {
    toast.error(reason, '导出失败，请稍后重试')
  } finally {
    exporting.value = false
  }
}

watch(
  [
    () => route.query.homeTask,
    () => route.query.orderNo,
    () => route.query.ownerStaffCode,
    () => route.query.month,
    () => route.query.storeId,
    () => route.query.detail,
  ],
  ([task,orderNo,owner,month,storeId,detail], previous) => {
    // 同一条记录只变更展开状态时不重置筛选、不清空当前行。
    if (detail === 'closed' && storeId && orderNo && previous?.[4] === storeId && previous[1] === orderNo &&
        previous[0] === task && previous[2] === owner && previous[3] === month) {
      detailVisible.value = false
      return
    }
    if (storeId !== undefined || orderNo !== undefined || previous?.[4] !== undefined || previous?.[1] !== undefined) {
      detailVisible.value = false
      detailOrderId.value = null
      currentId.value = ''
      pageData.value = emptyPage()
      linkedStoreName.value = ''
      currentPage.value = 1
    }
    if (storeId !== undefined) {
      clearFilters()
      if (typeof orderNo === 'string') filters.orderNo = orderNo.trim()
      void fetchOrders(filters.orderNo, detail !== 'closed')
      return
    }
    if (!task && !owner && !month && typeof orderNo !== 'string' &&
        (previous?.[4] !== undefined || previous?.[1] !== undefined)) {
      clearFilters()
      search()
      return
    }
    if (typeof owner==='string' && owner && typeof month==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      clearFilters()
      filters.ownerEmployeeCode=owner
      filters.orderDateRange=businessMonthRange(month)
      search()
      return
    }
    if (typeof month==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && !task && typeof orderNo !== 'string') {
      clearFilters()
      filters.orderDateRange=businessMonthRange(month)
      search()
      return
    }
    if (task !== 'shipment' && task !== 'unpaid' && typeof orderNo !== 'string') return
    clearFilters()
    pageFilters.orderStatusCode = task === 'shipment' ? 'SUBMITTED' : ''
    pageFilters.paymentStatusCode = task === 'unpaid' ? 'UNPAID' : ''
    filters.orderNo = typeof orderNo === 'string' ? orderNo.trim() : ''
    currentPage.value = 1
    void fetchOrders(filters.orderNo)
  },
  { immediate: true },
)
onMounted(() => {
  void loadOrderDictionaries()
  void loadOptions()
  if (
    route.query.storeId === undefined && typeof route.query.orderNo !== 'string' &&
    !route.query.ownerStaffCode &&
    !(typeof route.query.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(route.query.month)) &&
    !['shipment', 'unpaid'].includes(String(route.query.homeTask))
  )
    void loadOrders()
})

</script>

<style scoped>
.receipt-summary {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 6px 22px;
  padding: 10px 14px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  border-inline: 1px solid var(--supply-border);
  background: var(--supply-surface);
}
.receipt-summary strong {
  color: #047857;
  font-size: 19px;
}
.receipt-summary small {
  color: var(--supply-text-muted);
  font-size: 12px;
}

.monthly-export-note {
  color: #64748b;
  font-size: var(--app-font-size-base);
  line-height: 1.7;
}
.order-register-page {
  display: flex;
  min-height: 0;
  flex-direction: column;
}

/* 查询区不加卡片外框：条件与操作按钮直接落在页面背景上，留白更宽敞。 */
.supply-page.order-register-page > .filter-card {
  margin-bottom: 10px;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.supply-page.order-register-page > .filter-card :deep(.el-card__body) {
  padding: 0;
}

.supply-page.order-register-page > .list-card {
  border-radius: 0 0 var(--supply-radius) var(--supply-radius);
}

/* 表头加粗放大，长列表滚动时更容易定位列。 */
.order-register-table :deep(.el-table__header-wrapper tr th.el-table__cell) {
  color: var(--supply-text);
  font-size: var(--app-table-header-size);
  font-weight: 700;
}

.order-load-failed {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  color: var(--el-color-danger);
}

/* 金额列：来源金额弱化、有效金额加重、回款与待收用语义色，数字等宽便于纵向比较。 */
.amount {
  font-variant-numeric: tabular-nums;
}

.amount--muted {
  color: var(--supply-text-muted);
}

.amount--strong {
  color: var(--supply-text);
  font-weight: 600;
}

.amount--paid {
  color: #047857;
  font-weight: 600;
}

.amount--due {
  color: #b45309;
  font-weight: 600;
}

/* 常用操作保持单行，用轻量文字按钮减少固定列占用。 */
.order-register-table :deep(.order-actions-cell) {
  white-space: nowrap;
}

.order-register-table :deep(.el-table__row .order-action) {
  height: 24px;
  min-height: 24px;
  padding: 0;
  font-size: var(--app-font-size-base);
}

.order-register-table :deep(.el-table__row .order-action + .order-action) {
  margin-left: 12px;
}

.payment-time-link {
  font-size: inherit;
  font-weight: inherit;
  white-space: nowrap;
}

.order-no-cell {
  font-weight: 600;
}

.column-header-hint {
  border-bottom: 1px dashed var(--el-border-color);
  cursor: help;
}
</style>

<style scoped src="./order-summary.css"></style>

<style scoped src="./order-status.css"></style>
