<template>
  <div class="order-register-page supply-page supply-page--business-main">
    <el-alert v-if="optionError" type="warning" :closable="false" show-icon>
      {{ optionError }} <el-button link @click="loadOptions">重新加载筛选条件</el-button>
    </el-alert>
    <OrderRegisterFilterCard class="order-register-filter--compact" :loading="loading" @search="search" @reset="resetFilters">
      <template #primary>
        <div class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="pageFilters.paymentTimeRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="付款开始日期"
            end-placeholder="付款截止日期"
            aria-label="付款时间"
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
            v-model="filters.customerName"
            aria-label="客户名称"
            clearable
            placeholder="门店名称、编号或原客户名"
            @keyup.enter="search"
          />
        </div>
        <div class="list-filter-field list-filter-field--person">
          <RegisterEmployeeSelect
            v-model="filters.ownerEmployeeCode"
            label="回款人"
            :options="employeeOptions"
            :search="searchEmployees"
            :loading="employeeLoading"
          />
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
        <div class="list-filter-field list-filter-field--select">
          <el-select v-model="pageFilters.paymentStatusCode" aria-label="收款状态" clearable placeholder="收款状态">
            <el-option
              v-for="item in paymentStatusOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--date-range">
          <el-date-picker
            v-model="filters.orderDateRange"
            type="daterange"
            value-format="YYYY-MM-DD"
            range-separator="至"
            start-placeholder="下单开始日期"
            end-placeholder="下单截止日期"
            aria-label="下单时间"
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
              aria-label="回款归属部门"
              clearable
              filterable
              placeholder="回款归属部门"
              popper-class="order-register-tree-popper"
            />
          </div>
          <el-checkbox v-model="filters.includeSubDepartments">含子部门</el-checkbox>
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
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.confirmationStatusCode"
            aria-label="财务确认"
            clearable
            placeholder="财务确认"
          >
            <el-option
              v-for="item in confirmationOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-tree-select
            v-model="pageFilters.categoryIds"
            :data="categoryTree"
            :props="categoryTreeProps"
            node-key="id"
            check-strictly
            :render-after-expand="false"
            :loading="categoryLoading"
            :no-data-text="categoryLoadFailed ? '分类加载失败，请重新展开重试' : '暂无商品分类'"
            @visible-change="onCategoryVisibleChange"
            multiple
            show-checkbox
            collapse-tags
            collapse-tags-tooltip
            aria-label="商品分类"
            clearable
            filterable
            placeholder="商品分类"
            popper-class="order-register-tree-popper"
            @change="onCategoryChange"
          />
        </div>
        <div class="list-filter-field list-filter-field--product">
          <el-select
            v-model="pageFilters.productIds"
            multiple
            collapse-tags
            collapse-tags-tooltip
            aria-label="商品"
            clearable
            filterable
            remote
            reserve-keyword
            :remote-method="searchProductOptions"
            :loading="productSearching"
            :no-data-text="productLoadFailed ? '商品加载失败，请重新展开重试' : '暂无商品'"
            @visible-change="(visible) => visible && searchProductOptions('')"
            placeholder="商品名称"
          >
            <el-option
              v-for="item in productOptions"
              :key="item.id"
              :label="item.productName"
              :value="String(item.id)"
            />
          </el-select>
        </div>
        <div class="list-filter-field list-filter-field--select">
          <el-select
            v-model="pageFilters.productVariantIds"
            aria-label="商品规格"
            multiple
            collapse-tags
            collapse-tags-tooltip
            clearable
            filterable
            :disabled="!pageFilters.productIds.length"
            :loading="variantLoading"
            :placeholder="pageFilters.productIds.length ? '商品规格' : '请先选择商品'"
            :no-data-text="variantLoadFailed ? '规格加载失败，请重新展开重试' : '暂无商品规格'"
            @visible-change="(visible) => visible && variantLoadFailed && loadVariants()"
          >
            <el-option-group v-for="group in variantGroups" :key="group.productId" :label="group.productName">
              <el-option
                v-for="variant in group.variants"
                :key="variant.id"
                :value="String(variant.id)"
                :label="variant.specificationSnapshot || '默认规格'"
              />
            </el-option-group>
          </el-select>
        </div>
        <div class="list-filter-field">
          <el-input
            v-model="pageFilters.transactionNo"
            aria-label="交易单号"
            clearable
            placeholder="交易单号"
            @keyup.enter="search"
          />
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
        <div class="list-filter-field">
          <el-input
            v-model="pageFilters.paymentNo"
            aria-label="收款编码"
            clearable
            placeholder="收款编码"
            @keyup.enter="search"
          />
        </div>
      </template>
    </OrderRegisterFilterCard>

    <p v-if="allocationActive" class="allocation-note">
      当前金额按筛选商品占整单订货金额的比例分摊；每笔回款仍只展示一行。展开可查看商品分摊明细。
    </p>
    <el-alert v-if="pageData.totals.unallocatedCount" type="warning" :closable="false"
      :title="`${pageData.totals.unallocatedCount} 笔回款无法分摊，未计入金额统计，请检查订单明细和订货金额。`" />
    <el-alert v-if="loadFailed" title="回款加载失败，请重新查询" type="error" :closable="false" />
    <OrderStatisticsPanel title="回款统计" :columns="Number(pageData.totals.ownerPendingAmount) > 0 ? 7 : 6" :brief="`本期到账 ${moneyText(pageData.totals.receivedAmount)}`">
      <div class="order-summary order-summary--payments" aria-label="回款统计">
        <div class="order-summary__metric order-summary__metric--payable" title="筛选命中的订单去重后合计订单金额。">
          <span class="order-summary__label">{{ allocationActive ? '订单金额（分摊）' : '订单金额' }}</span>
          <strong class="order-summary__value">{{ moneyText(pageData.totals.relatedOrderAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--paid" title="按筛选的到账日期汇总回款，包含订货宝待财务确认及已确认金额，排除待收款和已取消记录。">
          <span class="order-summary__label">{{ allocationActive ? '本期到账（分摊）' : '本期到账' }}</span>
          <strong class="order-summary__value">{{ moneyText(pageData.totals.receivedAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--unpaid" title="命中订单的全部有效收款及历史期初扣除后的待收余额，不受回款日期截断。">
          <span class="order-summary__label">{{ allocationActive ? '待收金额（分摊）' : '待收金额' }}</span>
          <strong class="order-summary__value">{{ moneyText(pageData.totals.unpaidAmount) }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--count" title="筛选命中的订单客户去重数量。">
          <span class="order-summary__label">客户数</span>
          <strong class="order-summary__value">{{ pageData.totals.customerCount?.toLocaleString() ?? '-' }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--count" title="当前筛选命中的订单去重后，合计符合商品分类、商品及规格条件的明细数量；同一订单多笔回款不重复计算，不按回款比例分摊数量。">
          <span class="order-summary__label">商品数</span>
          <strong class="order-summary__value">{{ pageData.totals.quantitySum?.toLocaleString('zh-CN', { maximumFractionDigits: 6 }) ?? '-' }}</strong>
        </div>
        <div class="order-summary__metric order-summary__metric--checked" title="当前筛选范围内已确认收款合计。">
          <span class="order-summary__label">{{ allocationActive ? '已确认金额（分摊）' : '已确认金额' }}</span>
          <strong class="order-summary__value">{{ moneyText(pageData.totals.checkedAmount) }}</strong>
        </div>
        <div v-if="Number(pageData.totals.ownerPendingAmount) > 0" class="order-summary__metric order-summary__metric--unpaid" title="已计入本期到账总额，缺少可用业务员数据的回款。">
          <span class="order-summary__label">回款人待补齐</span>
          <strong class="order-summary__value">{{ moneyText(pageData.totals.ownerPendingAmount) }}</strong>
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
          :row-key="paymentRowKey"
          :default-sort="{ prop: 'paymentTime', order: 'descending' }"
          @sort-change="changeSort"
        >
          <el-table-column type="expand" width="36" fixed="left">
            <template #default="{ row }">
              <div class="allocation-detail">
                <p v-if="!row.id">已作废来源单，未入账，不计入统计。</p>
                <p v-else>商品分摊明细 · 按整单订货金额比例计算，分币尾差已计入。</p>
                <el-table v-if="row.productAllocations?.length" :data="row.productAllocations" size="small">
                  <el-table-column prop="productCode" label="商品编码" width="170" />
                  <el-table-column prop="productName" label="商品" min-width="220" />
                  <el-table-column prop="specification" label="规格" min-width="140" />
                  <el-table-column prop="skuCode" label="SKU编码" min-width="160" />
                  <el-table-column label="订货金额" width="150" align="right">
                    <template #default="{ row: line }">{{ moneyText(line.originalAmount) }}</template>
                  </el-table-column>
                  <el-table-column label="本笔回款分摊" width="160" align="right">
                    <template #default="{ row: line }">{{ allocationMoney(line.allocatedAmount) }}</template>
                  </el-table-column>
                  <el-table-column v-if="allocationActive" label="筛选命中" width="100">
                    <template #default="{ row: line }"><el-tag v-if="line.matched" type="success" size="small">已命中</el-tag><span v-else>—</span></template>
                  </el-table-column>
                </el-table>
                <el-empty v-else description="缺少订单明细，无法分摊" :image-size="48" />
              </div>
            </template>
          </el-table-column>
          <!-- @vue-generic {OrderRegisterPaymentItem} -->
          <el-table-column type="index" label="序号" width="52" fixed="left" :index="tableRowIndex" />
          <el-table-column label="订单号" width="160" fixed="left">
            <template #default="{ row }">
              <el-link type="primary" underline="never" :disabled="!canReadOrders || !row.orderId" @click.stop="openDetail(row as OrderRegisterPaymentItem)">
                <span class="order-no-cell">{{ row.orderNo || '-' }}</span>
              </el-link>
            </template>
          </el-table-column>
          <el-table-column
            v-if="paymentColumns.isVisible('customerName')"
            prop="customerName"
            label="客户名称"
            fixed="left"
            width="220"
            show-overflow-tooltip
          >
            <template #default="{ row }"><OrderStoreName :store="pageData.stores?.[String(row.orderId)]" :original="row.customerName" /></template>
          </el-table-column>
          <el-table-column label="回款人" width="100">
            <template #default="{ row }"><el-tooltip v-if="row.paymentOwner?.status === 'CONFIRMED'" :content="row.paymentOwner.evidence"><strong>{{ row.paymentOwner.employeeName || row.paymentOwner.employeeCode }}</strong></el-tooltip><el-tag v-else type="warning" size="small" effect="plain">待补齐</el-tag></template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('ownerEmployee')" label="业务员" width="110">
            <template #default="{ row }"><strong class="order-party-name">{{ employeeLabel(row.ownerEmployeeCode, row.ownerEmployeeName) }}</strong></template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('paidAmount')" label="收款金额" width="120" align="right" prop="paidAmount">
            <template #default="{ row }">
              <el-tooltip v-if="row.reversedAmount" :content="reversalText(row.paidAmount, row.reversedAmount)">
                <span class="net-receipt" tabindex="0">{{ moneyText(row.paidAmount) }}<small>已退 {{ moneyText(row.reversedAmount) }}</small></span>
              </el-tooltip>
              <template v-else>{{ moneyText(row.paidAmount) }}</template>
            </template>
          </el-table-column>
          <el-table-column v-if="allocationActive" label="筛选商品分摊金额" width="170" align="right">
            <template #default="{ row }"><strong class="allocation-value">{{ allocationMoney(row.allocatedPaymentAmount) }}</strong></template>
          </el-table-column>

          <el-table-column v-if="paymentColumns.isVisible('paymentStatus')" label="收款状态" width="100">
            <template #default="{ row }">
              <el-tag class="order-status-tag" :type="paymentRecordStatusTag(row.paymentStatusCode)" effect="light">
                {{ paymentRecordStatusLabel(row.paymentStatusCode) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('orderAmount')" label="订单金额" width="120" align="right" prop="orderAmount">
            <template #default="{ row }">{{ moneyText(row.orderAmount) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('departmentName')" label="回款归属部门" width="130" show-overflow-tooltip>
            <template #default="{ row }">{{ row.paymentOwner?.departmentName || '—' }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('regionName')" label="归属地区" width="140">
            <template #default="{ row }">{{ areaLabel(row.regionCode, row.regionName) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('checkedStatus')" label="财务确认" width="100">
            <template #default="{ row }">
              <el-tag class="order-status-tag" :type="row.paymentStatusCode === 'CHECKED' ? 'success' : row.paymentStatusCode === 'CANCELLED' ? 'info' : 'warning'" effect="light">
                {{ paymentConfirmationLabel(row.paymentStatusCode) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('paymentTime')" label="收款时间" width="170" sortable="custom" prop="paymentTime">
            <template #default="{ row }">{{ displayDateTime(row.paymentTime) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('settledAt')" label="结清时间" width="176">
            <template #header>
              <el-tooltip content="按财务已确认的回款和生效的应收调减确定。整单共用一个结清时间，未结清显示横线。">
                <span>结清时间</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">{{ row.settlement ? displayDateTime(row.settlement.settledAt) : '—' }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('settlementMethod')" label="结清方式" width="116" show-overflow-tooltip>
            <template #default="{ row }">
              <span :title="settlementMethodHint(row.settlement)">{{ settlementMethodLabel(row.settlement) }}</span>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('performanceMonth')" label="业绩所属月份" width="126">
            <template #default="{ row }">{{ row.settlement?.performanceMonth || '—' }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('voucherPaidTime')" label="凭证付款时间" width="180">
            <template #default="{ row }">
              <div v-for="(item, index) in voucherRows(row as OrderRegisterPaymentItem)" :key="index" class="voucher-fact">
                {{ item.paidTime ? voucherTimeText(item.paidTime, item.precision) : '未识别' }}
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('voucherAmount')" label="凭证金额" width="128" align="right">
            <template #default="{ row }">
              <div v-for="(item, index) in voucherRows(row as OrderRegisterPaymentItem)" :key="index" class="voucher-fact">
                {{ item.amount == null ? '—' : moneyText(item.amount) }}
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('transactionNo')" prop="transactionNo" label="交易单号" width="280">
            <template #default="{ row }">
              <div v-for="(item, index) in voucherRows(row as OrderRegisterPaymentItem)" :key="index" class="voucher-fact">
                <el-button v-if="item.transactionNo" link type="primary" :title="item.transactionNo"
                  @click="voucherTarget = row as OrderRegisterPaymentItem; voucherVisible = true">{{ item.transactionNo }}</el-button>
                <span v-else>—</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('attachments')" label="付款凭证" width="130">
            <template #default="{ row }">
              <FundAttachmentThumbnails
                :attachments="row.attachmentViews?.length ? row.attachmentViews : row.attachments"
              />
            </template>
          </el-table-column>
          <el-table-column label="凭证核查状态" width="125">
            <template #default="{ row }">
              <el-tooltip v-if="auditStates[row.id || '']" :content="auditStates[row.id || ''].reasonCodes.map(auditReasonLabel).join('；')" :disabled="!auditStates[row.id || ''].reasonCodes.length">
                <el-tag :type="auditStates[row.id || ''].statusCode === 'NORMAL' ? 'success' : auditStates[row.id || ''].statusCode === 'ABNORMAL' ? 'danger' : 'warning'">{{ auditStatusLabel(auditStates[row.id || ''].statusCode) }}</el-tag>
              </el-tooltip>
              <span v-else>{{ auditLoadFailed ? '加载失败' : '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="paymentNo" label="收款编码" width="160" show-overflow-tooltip>
            <template #default="{ row }">
              <el-link type="primary" underline="never" @click.stop="openPaymentDetail(row as OrderRegisterPaymentItem)">
                <span class="order-no-cell">{{ row.paymentNo || '-' }}</span>
              </el-link>
            </template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('checkedBy')" label="确认人" width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ row.paymentStatusCode === 'CHECKED' ? auditActorLabel(row.checkedBy) : '-' }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('checkedAt')" label="确认时间" width="170">
            <template #default="{ row }">{{ displayDateTime(row.checkedAt) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('createdBy')" label="创建人" width="110" show-overflow-tooltip>
            <template #header>
              <el-tooltip content="来源系统真实创建人；无来源时为本系统记录人。" placement="top">
                <span class="column-header-hint">创建人</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">{{ auditActorLabel(row.createdBy) }}</template>
          </el-table-column>
          <el-table-column
            v-if="paymentColumns.isVisible('createdTime')"
            label="创建时间"
            width="170"
            sortable="custom"
            prop="createdTime"
          >
            <template #default="{ row }">{{ displayDateTime(row.createdTime) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('updatedBy')" label="修改人" width="110" show-overflow-tooltip>
            <template #header>
              <el-tooltip content="来源系统真实修改人；无来源时为本系统记录人。" placement="top">
                <span class="column-header-hint">修改人</span>
              </el-tooltip>
            </template>
            <template #default="{ row }">{{ auditActorLabel(row.updatedBy) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('updatedTime')" label="修改时间" width="170">
            <template #default="{ row }">{{ displayDateTime(row.updatedTime) }}</template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('syncRemark')" label="同步备注" width="170">
            <template #default="{ row }"><OrderSyncRemark :review="row.syncReview" /></template>
          </el-table-column>
          <el-table-column v-if="paymentColumns.isVisible('syncedBy')" label="同步人" width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ auditActorLabel(row.syncedBy) }}</template>
          </el-table-column>
          <el-table-column
            v-if="paymentColumns.isVisible('syncedAt')"
            label="同步时间"
            width="170"
            sortable="custom"
            prop="syncedAt"
          >
            <template #default="{ row }">{{ displayDateTime(row.syncedAt) }}</template>
          </el-table-column>


          <el-table-column
            v-if="paymentColumns.isVisible('sourcePaymentCode')"
            prop="sourceRecordId"
            label="来源付款编码"
            width="170"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.sourceRecordId || '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="120" align="center" fixed="right" class-name="order-actions-cell">
            <template #default="{ row }">
              <el-button
                v-if="
                  canCheckPayments &&
                  row.paymentStatusCode === 'RECEIVED'
                "
                class="order-action order-action--check"
                size="small"
                type="primary"
                plain
                @click="openCheck(row as OrderRegisterPaymentItem)"
              >
                <el-icon><CircleCheck /></el-icon><SupplyActionLabel code="order:payment:check" fallback="确认" />
              </el-button>
              <span v-else-if="row.paymentStatusCode === 'CHECKED'" class="payment-check-state payment-check-state--done">
                <el-icon><CircleCheck /></el-icon>已确认
              </span>
              <span v-else class="payment-check-state">—</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
      <ListTableFooter>
        <template #actions>
          <OrderPackageSyncButton plain vouchers-only @completed="search" />
          <el-button plain @click="auditVisible = true">回款凭证核查</el-button>
          <el-button plain @click="transactionCheckVisible = true">交易单号查重</el-button>
          <el-button v-if="can('order:payment:export', 'order:read')" plain :loading="exporting" @click="exportCsv"><SupplyActionLabel code="order:payment:export" fallback="导出" /></el-button>
          <TableColumnSettings
            size="default"
            plain
            :columns="paymentColumns.columns"
            :visibility="paymentColumns.visibility"
            @change="paymentColumns.setVisible"
            @reset="paymentColumns.reset"
          />
        </template>
        <CompactPagination
          v-model:current-page="currentPage"
          v-model:page-size="pageSize"
          :total="pageData.total"
          :page-sizes="[20, 50, 100, 200]"
          @size-change="onPageSizeChange"
          @current-change="loadPayments"
        />
      </ListTableFooter>
    </el-card>

    <PaymentVoucherAuditDialog v-model="auditVisible" :area-label="areaLabel" @reviewed="loadPayments" />
    <PaymentTransactionCheckDialog v-model="transactionCheckVisible" />
    <PaymentVoucherTransactionsDialog v-model="voucherVisible" :payment="voucherTarget" />
    <PaymentCheckDialog v-model="checkVisible" :payment="checkTarget" @checked="onChecked" />
    <PaymentDetailDrawer v-model="paymentDetailVisible" :payment="selectedPayment" />
    <OrderRegisterDetailDrawer v-if="canReadOrders" v-model="detailVisible" :order-id="detailOrderId" @attribution-changed="loadPayments" />
  </div>
</template>

<script setup lang="ts">
import OrderSyncRemark from './components/OrderSyncRemark.vue'
import SupplyActionLabel from '@/components/supply/SupplyActionLabel.vue'
import OrderPackageSyncButton from '@/components/supply/OrderPackageSyncButton.vue'
import RegisterEmployeeSelect from './components/RegisterEmployeeSelect.vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import { getPaymentAuditStates, type PaymentAuditState } from '@/api/core/payment-voucher-audit'
import { auditStatusLabel, auditReasonLabel, voucherTimeText, paymentVoucherRows } from '@/utils/payment-voucher-audit'
import { loadPaymentDictionaries, paymentDictionaryOptions, paymentConfirmationLabel } from '@/utils/order-register-status'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { toast } from '@/utils/feedback'
import OrderRegisterDetailDrawer from './components/OrderRegisterDetailDrawer.vue'
import PaymentDetailDrawer from './components/PaymentDetailDrawer.vue'
import PaymentCheckDialog from './components/PaymentCheckDialog.vue'
import PaymentTransactionCheckDialog from './components/PaymentTransactionCheckDialog.vue'
import PaymentVoucherAuditDialog from './components/PaymentVoucherAuditDialog.vue'
import PaymentVoucherTransactionsDialog from './components/PaymentVoucherTransactionsDialog.vue'
import TableColumnSettings from '@/components/supply/TableColumnSettings.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import ListTableFooter from '@/components/supply/ListTableFooter.vue'
import OrderStatisticsPanel from '@/components/supply/OrderStatisticsPanel.vue'
import FundAttachmentThumbnails from '@/components/supply/FundAttachmentThumbnails.vue'
import { displayDateTime } from '@/utils/business-date'
import { CircleCheck } from '@element-plus/icons-vue'
import OrderStoreName from './components/OrderStoreName.vue'
import { useListLocation } from '@/composables/useListLocation'
import { useSupplyPermissions } from '@/composables/useSupplyPermissions'
import {
  settlementMethodHint,
  settlementMethodLabel,
  settlementMethodOptions,
  moneyText,
  reversalText,
  paymentRecordStatusLabel,
  paymentRecordStatusTag,
} from '@/utils/order-register-status'
import { dateRangeParams, empty, orderRegisterDateParams } from '@/utils/order-register-query'
import { submitExport } from '@/utils/export-center'
import { vClearFilterOnEmptyInput } from '@/utils/filter-select-clear'
import { auditActorLabel } from '@/utils/audit-actor'
import {
  exportOrderRegisterCsv,
  getOrderRegisterPayments,
  type OrderRegisterPaymentItem,
  type OrderRegisterPaymentPage,
} from '@/api/core/order-register'
import { useOrderRegisterCommonFilters } from '@/composables/useOrderRegisterQuery'
import { usePaymentFilterOptions } from '@/composables/usePaymentFilterOptions'
import { useOrderProductFilters } from '@/composables/useOrderProductFilters'
import { useColumnSettings } from '@/composables/useColumnSettings'

const auditVisible = ref(false)
const transactionCheckVisible = ref(false)
const voucherVisible = ref(false)
const voucherTarget = ref<OrderRegisterPaymentItem | null>(null)
const route = useRoute()
const paymentColumns = useColumnSettings('order-payments', [
  { key: 'customerName', label: '客户名称', locked: true },
  { key: 'regionName', label: '归属地区' },
  { key: 'ownerEmployee', label: '业务员' },
  { key: 'departmentName', label: '回款归属部门' },
  { key: 'orderAmount', label: '订单金额' },
  { key: 'paidAmount', label: '收款金额' },
  { key: 'paymentTime', label: '收款时间' },
  { key: 'settledAt', label: '结清时间' },
  { key: 'settlementMethod', label: '结清方式' },
  { key: 'performanceMonth', label: '业绩所属月份' },
  { key: 'voucherPaidTime', label: '凭证付款时间' },
  { key: 'voucherAmount', label: '凭证金额' },
  { key: 'transactionNo', label: '交易单号' },
  { key: 'paymentStatus', label: '收款状态' },
  { key: 'checkedStatus', label: '财务确认' },
  { key: 'checkedBy', label: '确认人' },
  { key: 'attachments', label: '付款凭证' },
  { key: 'createdBy', label: '创建人', defaultVisible: false },
  { key: 'createdTime', label: '创建时间', defaultVisible: false },
  { key: 'updatedBy', label: '修改人', defaultVisible: false },
  { key: 'updatedTime', label: '修改时间', defaultVisible: false },
  { key: 'syncRemark', label: '同步备注', defaultVisible: true },
  { key: 'syncedBy', label: '同步人', defaultVisible: false },
  { key: 'syncedAt', label: '同步时间', defaultVisible: false },
  { key: 'sourcePaymentCode', label: '来源付款编码' },
  { key: 'checkedAt', label: '确认时间', defaultVisible: false },
])
const {
  areaTree,
  departmentOptionsTree,
  employeeOptions,
  employeeLoading, optionError,
  creatorOptions,
  areaTreeProps,
  departmentTreeProps,
  loadOptions,
  productSources,
  searchEmployees,
  areaLabel,
  employeeLabel,
} = usePaymentFilterOptions()
const { filters, resetCommonFilters } = useOrderRegisterCommonFilters()
const pageFilters = reactive({
  categoryIds: [] as string[],
  productIds: [] as string[],
  productVariantIds: [] as string[],
  paymentNo: '',
  transactionNo: '',
  paymentStatusCode: '',
  confirmationStatusCode: '',
  settlementMethodCode: '',
  settledRange: null as [string, string] | null,
  paymentTimeRange: null as [string, string] | null,
})

const {
  categoryTree, categoryTreeProps, categoryLoading, categoryLoadFailed,
  productOptions, productSearching, productLoadFailed, variantGroups, variantLoading, variantLoadFailed,
  loadCategoryOptions, resolveProductIds, searchProductOptions, loadVariants,
  onCategoryChange, onCategoryVisibleChange,
} = useOrderProductFilters(pageFilters, productSources)
const allocationActive = ref(false)
const loadFailed = ref(false)
let paymentRequest = 0

function allocationMoney(amount: number | null | undefined) {
  return amount == null ? '无法分摊' : moneyText(amount)
}

const settlementOptions = computed(settlementMethodOptions)
const paymentStatusOptions = computed(() => paymentDictionaryOptions('PAYMENT_RECEIPT_STATUS'))
const confirmationOptions = computed(() => paymentDictionaryOptions('PAYMENT_CONFIRMATION_STATUS'))

const auditStates = ref<Record<string, PaymentAuditState>>({})
function voucherRows(row: OrderRegisterPaymentItem) {
  return paymentVoucherRows(row, auditStates.value[row.id || ''])
}
const auditLoadFailed = ref(false)
const loading = ref(false)
const exporting = ref(false)
const currentPage = ref(1)
const pageSize = ref(20)
const sortBy = ref<'paymentTime' | 'createdTime' | 'syncedAt'>('paymentTime')
const sortDirection = ref<'asc' | 'desc'>('desc')
const pageData = ref<OrderRegisterPaymentPage>({
  total: 0,
  begin: 0,
  step: 20,
  items: [],
  totals: {
    receivedAmount: 0,
    checkedAmount: 0,
    pendingDocumentAmount: 0,
    cancelledDocumentAmount: 0,
    relatedOrderAmount: 0,
    unpaidAmount: 0,
    customerCount: 0,
    quantitySum: 0,
  },
  coverage: null,
})

const detailVisible = ref(false)
const { currentId, rowClassName } = useListLocation(paymentRowKey)
const detailOrderId = ref<string | number | null>(null)

const paymentDetailVisible = ref(false)
const selectedPayment = ref<OrderRegisterPaymentItem | null>(null)

const { can } = useSupplyPermissions()
const canReadOrders = computed(() => can('order:register-orders:read'))
const canCheckPayments = computed(() => can('order:payment:check'))
const checkVisible = ref(false)
const checkTarget = ref<OrderRegisterPaymentItem | null>(null)


function openCheck(row: OrderRegisterPaymentItem) {
  checkTarget.value = row
  checkVisible.value = true
}

function onChecked() {
  void loadPayments()
}



async function buildQuery() {
  const productIds = await resolveProductIds()
  const orderDate = orderRegisterDateParams(filters.orderDateRange)
  const paymentDate = dateRangeParams(
    pageFilters.paymentTimeRange,
    'paymentTimeFrom',
    'paymentTimeTo',
  )
  return {
    productIds: productIds?.length === 0 ? [0] : productIds,
    productVariantIds: pageFilters.productIds.length && pageFilters.productVariantIds.length ? pageFilters.productVariantIds : undefined,
    begin: (currentPage.value - 1) * pageSize.value,
    step: pageSize.value,
    orderNo: empty(filters.orderNo),
    customerName: empty(filters.customerName),
    customerCode: empty(filters.customerCode),
    regionCode: empty(filters.regionCode),
    ownerEmployeeCode: empty(filters.ownerEmployeeCode),
    departmentId: filters.departmentId ?? undefined,
    includeSubDepartments: filters.includeSubDepartments,
    createdBy: empty(filters.createdBy),
    paymentNo: empty(pageFilters.paymentNo),
    transactionNo: empty(pageFilters.transactionNo),
    receiptStatusCode: empty(pageFilters.paymentStatusCode),
    confirmationStatusCode: empty(pageFilters.confirmationStatusCode),
    sortBy: sortBy.value,
    sortDirection: sortDirection.value,
    ...orderDate,
    settlementMethodCode: empty(pageFilters.settlementMethodCode),
    ...dateRangeParams(pageFilters.settledRange, 'settledFrom', 'settledTo'),
    ...paymentDate,
  }
}

async function loadPayments() {
  const request = ++paymentRequest
  loading.value = true
  loadFailed.value = false
  try {
    const query = await buildQuery()
    const data = await getOrderRegisterPayments(query)
    if (request !== paymentRequest) return
    if (query.productIds && data.items.some(row => row.allocatedPaymentAmount === undefined)) {
      throw new Error('订单服务尚未加载商品分摊功能，请重启订单服务后重试')
    }
    pageData.value = data
    allocationActive.value = query.productIds != null
    auditStates.value = {}
    auditLoadFailed.value = false
    void getPaymentAuditStates(data.items.flatMap(row => row.id ? [row.id] : [])).then(states => {
      if (request === paymentRequest) auditStates.value = states
    }).catch(() => { if (request === paymentRequest) auditLoadFailed.value = true })
  } catch (reason) {
    if (request !== paymentRequest) return
    loadFailed.value = true
    pageData.value = { ...pageData.value, total: 0, items: [], totals: {} as OrderRegisterPaymentPage['totals'] }
    toast.error(reason, '订单回款加载失败，请稍后重试')
  } finally {
    if (request === paymentRequest) loading.value = false
  }
}

function search() {
  currentId.value = ''
  currentPage.value = 1
  void loadPayments()
}

function clearFilters() {
  resetCommonFilters()
  pageFilters.categoryIds = []
  pageFilters.productIds = []
  pageFilters.productVariantIds = []
  pageFilters.paymentNo = ''
  pageFilters.transactionNo = ''
  pageFilters.paymentStatusCode = ''
  pageFilters.confirmationStatusCode = ''
  pageFilters.paymentTimeRange = null
  pageFilters.settlementMethodCode = ''
  pageFilters.settledRange = null
  sortBy.value = 'paymentTime'
  sortDirection.value = 'desc'
}

function resetFilters() { clearFilters(); search() }

function onPageSizeChange() {
  currentPage.value = 1
  void loadPayments()
}

function tableRowIndex(index: number): number {
  return (currentPage.value - 1) * pageSize.value + index + 1
}

function changeSort({ prop, order }: { prop: string | null; order: string | null }) {
  const allowed = new Set(['paymentTime', 'createdTime', 'syncedAt'])
  if (prop && allowed.has(prop)) {
    sortBy.value = prop as typeof sortBy.value
    sortDirection.value = order === 'ascending' ? 'asc' : 'desc'
  } else {
    sortBy.value = 'paymentTime'
    sortDirection.value = 'desc'
  }
  search()
}

function paymentRowKey(row: OrderRegisterPaymentItem) {
  return row.id || `source:${row.sourceRecordId}`
}

function openDetail(row: OrderRegisterPaymentItem) {
  if (!canReadOrders.value || !row.orderId) return
  currentId.value = paymentRowKey(row)
  detailOrderId.value = row.orderId ?? null
  detailVisible.value = true
}

function openPaymentDetail(row: OrderRegisterPaymentItem) {
  currentId.value = paymentRowKey(row)
  selectedPayment.value = row
  paymentDetailVisible.value = true
}

async function exportCsv() {
  if (!can('order:payment:export', 'order:read')) return
  exporting.value = true
  try {
    const query = await buildQuery()
    const params: Record<string, unknown> = { ...query }
    delete params.begin
    delete params.step
    await submitExport(() => exportOrderRegisterCsv('payments', params))
  } catch (reason) {
    toast.error(reason, '导出失败，请稍后重试')
  } finally {
    exporting.value = false
  }
}

watch(
  () => [route.query.homeTask, route.query.orderNo],
  ([task, value], previous) => {
    if (task !== 'payment' && typeof value !== 'string' && !previous?.[1] && previous?.[0] !== 'payment') return
    detailVisible.value = paymentDetailVisible.value = voucherVisible.value = false
    clearFilters()
    if (task === 'payment') {
      pageFilters.paymentStatusCode = 'RECEIVED'
      pageFilters.confirmationStatusCode = 'UNCONFIRMED'
    }
    filters.orderNo = typeof value === 'string' ? value.trim() : ''
    search()
  },
  { immediate: true },
)


onMounted(() => {
  void loadPaymentDictionaries()
  void loadOptions()
  void loadCategoryOptions()
  if (typeof route.query.orderNo !== 'string' && route.query.homeTask !== 'payment') void loadPayments()
})
</script>

<style scoped>
.net-receipt { cursor: help; font-variant-numeric: tabular-nums; }
.net-receipt small { display: block; color: var(--el-text-color-secondary); font-size: 12px; line-height: 18px; }


.allocation-note { margin: 0 0 10px; color: #64748b; font-size: var(--app-font-size-base); }
.allocation-detail { padding: 16px 28px; background: #f8fafc; }
.allocation-detail > p { color: #64748b; margin: 0 0 12px; font-size: var(--app-font-size-base); }
.allocation-value { color: #047857; }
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
.order-no-cell {
  font-weight: 600;
}

/* 操作按钮与完成态保持一致的尺寸，区分可操作与已完成。 */
.order-action {
  height: 28px;
  min-width: 76px;
  padding: 0 12px;
  border-radius: 6px;
  font-size: var(--app-font-size-base);
  font-weight: 500;
  transition: background-color 0.15s, border-color 0.15s;
}

.order-action .el-icon {
  margin-right: 5px;
  font-size: var(--app-font-size-base);
}

.order-action--check {
  --el-button-text-color: #2563eb;
  --el-button-bg-color: #eff6ff;
  --el-button-border-color: #bfdbfe;
  --el-button-hover-text-color: #1d4ed8;
  --el-button-hover-bg-color: #dbeafe;
  --el-button-hover-border-color: #93c5fd;
  --el-button-active-text-color: #1e40af;
  --el-button-active-bg-color: #bfdbfe;
  --el-button-active-border-color: #60a5fa;
}

.order-action:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 2px;
}

.payment-check-state {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 76px;
  height: 28px;
  color: var(--el-text-color-secondary);
  font-size: var(--app-font-size-base);
}

.payment-check-state--done {
  color: #047857;
}

.column-header-hint {
  border-bottom: 1px dashed var(--el-border-color);
  cursor: help;
}

.voucher-fact { height: 26px; line-height: 26px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.voucher-fact :deep(.el-button) { max-width: 100%; }
.voucher-fact :deep(.el-button > span) { display: block; overflow: hidden; text-overflow: ellipsis; }
</style>

<style scoped src="./order-status.css"></style>

<style scoped src="./order-summary.css"></style>
