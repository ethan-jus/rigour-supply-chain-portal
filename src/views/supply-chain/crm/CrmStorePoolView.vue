<template>
  <section class="store-workspace">
    <header class="store-heading">
      <div class="store-heading-title">
        <h1>{{ title }}</h1>
        <SupplyPageHelp v-if="isList">
          <template v-if="view === 'ALL'">
            公司门店总账包含公海、私海和停业门店。已关联的订货客户订单可在门店详情查看。
          </template>
          <template v-else-if="view === 'PUBLIC'">
            可认领与暂时受限的门店分列原因。暂时停业、已停业及归档门店不进入作业公海。
          </template>
          <template v-else-if="view === 'COOPERATED'">
            有已提交或已完成订单的门店自动列入，公海和私海都包含在内。草稿、取消和删除的订单不计入合作。
          </template>
          <template v-else-if="view === 'MINE'">
            {{
              team
                ? '查看授权团队的门店跟进与保护期限。拜访仍由当前负责人发起。'
                : '认领后 24 小时内首访，随后 7 天内跟进；本轮成交后按 60 天维护。'
            }}
          </template>
        </SupplyPageHelp>
        <span class="scope-label"
          ><el-icon><Location /></el-icon>当前范围：{{ context?.scopeLabel ?? (error ? '不可用' : '加载中') }}</span
        >
      </div>
      <div class="heading-actions">
        <el-button v-if="canReview" @click="reviewOpen = true">例外核实</el-button>
        <SourceLookup v-if="pilot?.linked || pilot?.enabled" @select="locateById" />
        <el-button v-if="canPreview" @click="previewOpen = true">门店匹配预览</el-button>
        <el-button v-if="overview" :loading="checking" @click="openWecom">{{ overview === 'directory' ? '企微客户' : '企微私域' }}</el-button>
        <el-radio-group
          v-if="view === 'MINE' && can('crm:pool:team-read')"
          v-model="team"
          aria-label="客户归属范围"
          @change="changeTeam"
          ><el-radio-button :value="false">我的</el-radio-button
          ><el-radio-button :value="true">团队</el-radio-button></el-radio-group
        >
        <el-button v-if="view === 'MINE' && can('crm:pool:claim')" @click="showOffers">待我接收</el-button>
        <el-button v-if="canHandover" :loading="handingOver" :disabled="!handoverRows.length" @click="handover">
          交接到公海（{{ handoverRows.length }}）
        </el-button>
        <el-radio-group v-if="isList" v-model="displayMode" aria-label="门店展示方式">
          <el-radio-button value="list"
            ><el-icon><List /></el-icon>列表</el-radio-button
          >
          <el-radio-button value="map" :disabled="locationRequested && !mapFocusRow"
            ><el-icon><MapLocation /></el-icon>地图</el-radio-button
          >
        </el-radio-group>
        <el-button v-if="view === 'ALL' && can('crm:store:manage')" @click="poolPolicyOpen = true"
          >客户保护规则</el-button
        >
        <el-button
          v-if="['PUBLIC', 'ALL'].includes(view) && can('crm:lead:create')"
          :icon="Plus"
          @click="openCreate"
          ><SupplyActionLabel code="crm:lead:create" fallback="新增门店" /></el-button
        >
        <el-popover
          v-if="isList && displayMode === 'list'"
          placement="bottom-end"
          trigger="click"
          :width="220"
        >
          <template #reference
            ><el-button :icon="Setting" aria-label="列设置"
              ><span class="column-settings-label">列设置</span></el-button
            ></template
          >
          <el-checkbox-group v-model="columns" class="column-options"
            ><el-checkbox
              v-for="column in optionalColumns.filter(
                (column) =>
                  (column.key !== 'claimStatus' || view === 'PUBLIC') &&
                  (view !== 'COOPERATED' || !['tags', 'activity'].includes(column.key)),
              )"
              :key="column.key"
              :value="column.key"
              >{{ column.label }}</el-checkbox
            ></el-checkbox-group
          >
          <el-button
            class="reset-columns"
            link
            type="primary"
            @click="columns = [...defaultColumns]"
            >恢复默认列</el-button
          >
        </el-popover>
      </div>
    </header>

    <el-alert
      v-if="error"
      :title="error"
      type="error"
      show-icon
      :closable="false"
      class="page-alert"
      ><el-button link @click="reload()">重新加载</el-button></el-alert
    >
    <el-alert
      v-if="context?.emptyScopeReason"
      :title="context.emptyScopeReason"
      type="warning"
      show-icon
      :closable="false"
      class="page-alert"
    />

    <OrderRegisterFilterCard
      v-if="view !== 'LEADS'"
      class="store-filters"
      :loading="loading"
      @search="search"
      @reset="resetFilters"
    >
      <template #primary>
        <LocatedRecordFilter v-if="locationRequested" class="keyword-input" label="门店"
          :name="rows[0]?.name" :record-id="locatedId" @clear="search" />
        <el-input
          v-model="filters.keyword"
          aria-label="门店名称或地址"
          :placeholder="canHandover ? '店名、地址或工号:员工编码' : '搜索门店名称或地址'"
          clearable
          :prefix-icon="Search"
          class="keyword-input"
        />
        <el-cascader
          v-model="filters.storeType"
          aria-label="门店类型"
          placeholder="全部门店类型"
          :options="typeFilterOptions"
          :props="{ emitPath: false, checkStrictly: true }"
          :show-all-levels="false"
          filterable
          clearable
        />
        <el-select
          v-if="view === 'ALL'"
          v-model="filters.pool"
          aria-label="客户池"
          placeholder="全部客户池"
          clearable
        >
          <el-option label="无负责人" value="PUBLIC" />
          <el-option label="私海 · 已归属" value="PRIVATE" />
        </el-select>
        <el-select
          v-model="filters.businessStatus"
          aria-label="经营状态筛选"
          placeholder="全部经营状态"
          clearable
        >
          <el-option
            v-for="(label, code) in businessStatusLabels"
            :key="code"
            :label="label"
            :value="code"
          />
        </el-select>
        <el-select
          v-if="view === 'ALL'"
          v-model="filters.recordStatus"
          aria-label="档案状态"
          placeholder="全部档案状态"
          clearable
        >
          <el-option
            v-for="(label, key) in recordStatusLabels"
            :key="key"
            :label="label"
            :value="key"
          />
        </el-select>
        <el-select
          v-if="view === 'MINE' || filters.pool === 'PRIVATE'"
          v-model="filters.phase"
          aria-label="跟进阶段"
          placeholder="全部跟进阶段"
          clearable
        >
          <el-option v-for="(label, key) in phaseLabels" :key="key" :label="label" :value="key" />
        </el-select>
        <el-select
          v-if="view === 'MINE' || filters.pool === 'PRIVATE'"
          v-model="filters.protection"
          aria-label="保护期限"
          placeholder="全部保护状态"
          clearable
        >
          <el-option label="24 小时内到期" value="DUE_SOON" />
          <el-option label="已到期待回收" value="OVERDUE" />
          <el-option label="暂缓回收" value="HELD" />
        </el-select>
        <el-select
          v-if="view !== 'COOPERATED'"
          v-model="filters.cooperation"
          aria-label="合作状态"
          placeholder="全部合作状态"
          clearable
          ><el-option label="未合作" value="NEVER" /><el-option label="已合作" value="COOPERATED"
        /></el-select>
        <el-select
          v-model="filters.region"
          aria-label="大区"
          placeholder="全部区域"
          clearable
          @change="changeRegion"
          ><el-option
            v-for="code in areas.regions"
            :key="code"
            :label="GEO_REGIONS[code] ?? code"
            :value="code"
        /></el-select>
        <el-select
          v-model="filters.province"
          aria-label="省"
          placeholder="全部省份"
          filterable
          clearable
          @change="changeProvince"
          ><el-option v-for="a in areas.provinces" :key="a.code" :label="a.name" :value="a.code"
        /></el-select>
        <el-select
          v-model="filters.city"
          aria-label="市"
          placeholder="全部城市"
          filterable
          clearable
          @change="filters.county = ''"
          ><el-option v-for="a in areas.cities" :key="a.code" :label="a.name" :value="a.code"
        /></el-select>
        <el-select
          v-model="filters.county"
          aria-label="区县"
          placeholder="全部区县"
          filterable
          clearable
          ><el-option v-for="a in areas.counties" :key="a.code" :label="a.name" :value="a.code"
        /></el-select>
        <el-select v-model="filters.tier" aria-label="价值等级" placeholder="全部价值等级" clearable
          ><el-option
            v-for="level in ['A', 'B', 'C', 'UNRATED']"
            :key="level"
            :label="level === 'UNRATED' ? '未评级' : `价值 ${level}`"
            :value="level"
        /></el-select>
        <el-select
          v-model="filters.activity"
          aria-label="交易活跃度"
          placeholder="全部交易活跃度"
          clearable
          ><el-option v-for="(label, key) in activityLabels" :key="key" :label="label" :value="key"
        /></el-select>
        <el-select
          v-model="filters.potential"
          aria-label="门店潜力"
          placeholder="全部潜力"
          clearable
          ><el-option
            v-for="(label, key) in potentialLabels"
            :key="key"
            :label="label"
            :value="key"
        /></el-select>
      </template>
    </OrderRegisterFilterCard>

    <div v-if="isList" class="store-table-surface" :aria-busy="loading">
      <div v-if="displayMode === 'list'" class="store-table-viewport">
        <el-table
          v-loading="loading"
          :data="rows"
          ref="storeTable"
          @scroll="rememberScroll"
          @selection-change="setHandoverRows"
          row-key="id"
          :row-class-name="storeRowClass"
          class="store-table"
          :key="view"
          :default-sort="directoryList ? directorySort : undefined"
          @sort-change="changeDirectorySort"
          scrollbar-always-on
          empty-text="当前授权范围和筛选条件下暂无门店"
          height="100%"
        >
          <el-table-column v-if="canHandover" type="selection" width="44" />
          <el-table-column label="门店名称" v-bind="directorySortColumn('name')" width="220" :fixed="compactViewport ? false : 'left'">
            <template #default="{ row }">
              <div class="store-identity">
                <StoreSourceBadge :source="row.creationSource" />
                <button class="store-name" :title="row.name" :aria-current="row.id === currentStoreId || undefined"
                  @click="openDetail(row as StoreRow)">
                  {{ row.name }}
                </button>
              </div>
              <div v-if="view === 'MINE' && shown('tags')" class="store-tags name-tags">
                <el-tag
                  size="small"
                  :type="row.cooperationStatus === 'COOPERATED' ? 'success' : 'info'"
                  >{{ row.cooperationStatus === 'COOPERATED' ? '已合作' : '未合作' }}</el-tag
                >
                <el-tag
                  size="small"
                  :type="['A', 'B'].includes(row.customerTier) ? 'primary' : 'info'"
                  >{{
                    row.customerTier === 'UNRATED' ? '未评级' : `价值 ${row.customerTier}`
                  }}</el-tag
                >
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="view === 'COOPERATED'" label="客户价值" width="100">
            <template #default="{ row }"
              ><el-tooltip :content="tierDescription(row as StoreRow)"
                ><el-tag
                  size="small"
                  :type="['A', 'B'].includes(row.customerTier) ? 'primary' : 'info'"
                  >{{
                    row.customerTier === 'UNRATED' ? '未评级' : `价值 ${row.customerTier}`
                  }}</el-tag
                ></el-tooltip
              ></template
            >
          </el-table-column>
          <el-table-column v-if="view === 'COOPERATED'" label="交易活跃度" width="112"
            ><template #default="{ row }"
              ><el-tag
                size="small"
                effect="plain"
                :type="row.activityStatus === 'ACTIVE' ? 'success' : 'info'"
                >{{ activityLabels[row.activityStatus] ?? '暂无活跃记录' }}</el-tag
              ></template
            ></el-table-column
          >
          <el-table-column v-if="view === 'COOPERATED'" label="首次合作" width="116"
            ><template #default="{ row }">{{
              date(row.firstCooperatedAt)
            }}</template></el-table-column
          >
          <el-table-column
            v-if="view === 'MINE' || view === 'COOPERATED'"
            label="所在地区"
            min-width="128"
            ><template #default="{ row }"
              ><span>{{ row.cityName || row.provinceName || '—' }}</span
              ><span class="secondary-line">{{ row.countyName || '—' }}</span></template
            ></el-table-column
          >
          <el-table-column v-if="shown('poi')" label="POI" width="150">
            <template #default="{ row }">
              <button
                v-if="row.primaryPoi"
                class="poi-code"
                :aria-label="`复制 POI ${row.primaryPoi}`"
                :title="`复制 ${row.primaryPoi}`"
                @click="copy(row.primaryPoi)"
              >
                {{ row.primaryPoi }}
              </button>
              <span v-else class="cell-missing">未关联</span>
            </template>
          </el-table-column>
          <el-table-column v-if="shown('type')" label="门店类型" width="110" show-overflow-tooltip>
            <template #default="{ row }"
              ><span :title="typePath(row.storeTypeCode)">{{
                typeName(row.storeTypeCode)
              }}</span></template
            >
          </el-table-column>
          <el-table-column v-if="shown('province')" label="省份" v-bind="directorySortColumn('province')" width="132" show-overflow-tooltip>
            <template #default="{ row }">{{ row.provinceName || '—' }}</template>
          </el-table-column>
          <el-table-column v-if="shown('city')" label="市" v-bind="directorySortColumn('city')" width="116" show-overflow-tooltip>
            <template #default="{ row }">{{ row.cityName || '—' }}</template>
          </el-table-column>
          <el-table-column v-if="shown('county')" label="区县" v-bind="directorySortColumn('county')" width="116" show-overflow-tooltip>
            <template #default="{ row }">{{ row.countyName || '—' }}</template>
          </el-table-column>
          <el-table-column
            v-if="shown('address')"
            label="地址"
            :min-width="['MINE', 'COOPERATED'].includes(view) ? 220 : 300"
          >
            <template #default="{ row }">
              <button
                v-if="hasMapCoordinates(row as StoreRow)"
                type="button"
                @click="locateStore(row as StoreRow)"
                class="store-address"
                :aria-label="`在地图查看${row.name}`"
                :title="row.address || '在地图查看位置'"
              >
                <el-icon aria-hidden="true"><LocationFilled /></el-icon
                ><span>{{ row.address || '查看位置' }}</span>
              </button>
              <span v-else class="store-address is-unlocated" :title="row.address">
                <el-icon aria-hidden="true"><Location /></el-icon
                ><span>{{ row.address || '地址待完善' }}<small>位置待完善</small></span>
              </span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="shown('tags') && view !== 'MINE' && view !== 'COOPERATED'"
            label="门店标签"
            width="174"
          >
            <template #default="{ row }">
              <div class="store-tags">
                <el-tag
                  size="small"
                  :type="row.cooperationStatus === 'COOPERATED' ? 'success' : 'info'"
                  effect="light"
                  >{{ row.cooperationStatus === 'COOPERATED' ? '已合作' : '未合作' }}</el-tag
                >
                <el-tooltip :content="tierDescription(row as StoreRow)">
                  <el-tag
                    size="small"
                    :type="['C', 'UNRATED'].includes(row.customerTier) ? 'info' : 'primary'"
                    effect="light"
                    >{{
                      row.customerTier === 'UNRATED' ? '未评级' : `价值 ${row.customerTier}`
                    }}</el-tag
                  >
                </el-tooltip>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="经营状态" width="108">
            <template #default="{ row }"
              ><el-tooltip
                :content="row.businessStatusReason || '经营情况待现场或电话核实'"
                :disabled="!row.businessStatusReason"
                ><el-tag
                  size="small"
                  :type="businessStatusType(row.businessStatus)"
                  effect="light"
                  >{{
                    businessStatusLabels[row.businessStatus] ?? row.businessStatus ?? '待核实'
                  }}</el-tag
                ></el-tooltip
              ></template
            >
          </el-table-column>
          <el-table-column v-if="view === 'ALL' || view === 'COOPERATED'" label="客户池" width="96">
            <template #default="{ row }">{{ poolLabel(row as StoreRow) }}</template>
          </el-table-column>
          <el-table-column
            v-if="view !== 'PUBLIC' && (view !== 'MINE' || team)"
            label="负责人" v-bind="directorySortColumn('ownerName')"
            min-width="130"
          >
            <template #default="{ row }">{{ ownerLabel(row as StoreRow) }}</template>
          </el-table-column>
          <el-table-column v-if="view === 'ALL'" label="档案状态" width="100">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="row.recordStatus === 'ACTIVE' ? 'success' : 'info'"
                effect="plain"
              >
                {{ recordStatusLabels[row.recordStatus] ?? row.recordStatus }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column v-if="view === 'MINE'" label="跟进阶段" width="112"
            ><template #default="{ row }">{{
              phaseLabels[row.phase] ?? '—'
            }}</template></el-table-column
          >
          <el-table-column v-if="view === 'MINE'" label="保护期限" min-width="168">
            <template #default="{ row }"
              ><strong :class="{ urgent: !row.holdReason && nearDeadline(row.deadlineAt) }">{{
                row.holdReason ? '暂缓回收 · 核验中' : remainingTime(row.deadlineAt, now)
              }}</strong
              ><span
                class="secondary-line"
                :title="row.holdReason ? holdLabels[row.holdReason] : undefined"
                >{{ dateTime(row.deadlineAt) }}</span
              ></template
            >
          </el-table-column>
          <el-table-column
            v-if="shown('lastVisit')"
            :label="view === 'MINE' ? '最近有效拜访' : '最近拜访'"
            :width="view === 'MINE' ? 154 : 132"
          >
            <template #default="{ row }"
              ><span>{{ date(view === 'MINE' ? row.lastVisitAt : row.latestVisitAt) }}</span
              ><span class="secondary-line">累计拜访 {{ row.totalVisitCount ?? 0 }} 次</span><span v-if="view === 'MINE'" class="secondary-line">{{
                row.validVisitCount == null
                  ? '有效次数待核实'
                  : `累计有效 ${row.validVisitCount} 次`
              }}</span></template
            >
          </el-table-column>
          <el-table-column v-if="shown('lastOrder')" label="最近成交" width="132"
            ><template #default="{ row }">{{ date(row.lastOrderAt) }}</template></el-table-column
          >
          <el-table-column
            v-if="shown('activity') && view !== 'COOPERATED'"
            label="交易活跃度"
            width="120"
            ><template #default="{ row }">{{
              activityLabels[row.activityStatus] ?? '暂无活跃记录'
            }}</template></el-table-column
          >
          <el-table-column v-if="shown('phone')" label="公开电话" min-width="150"
            ><template #default="{ row }">{{
              row.publicPhone || '未维护'
            }}</template></el-table-column
          >
          <el-table-column v-if="shown('createdBy')" label="创建人" min-width="130">
            <template #default="{ row }">{{ actor(row.createdBy) }}</template>
          </el-table-column>
          <el-table-column v-if="shown('createdAt')" label="创建时间" v-bind="directorySortColumn('createdAt')" width="180">
            <template #default="{ row }">{{ dateTime(row.createdAt) }}</template>
          </el-table-column>
          <el-table-column v-if="shown('updatedBy')" label="修改人" min-width="130">
            <template #default="{ row }">{{ actor(row.updatedBy) }}</template>
          </el-table-column>
          <el-table-column v-if="shown('updatedAt')" label="修改时间" v-bind="directorySortColumn('updatedAt')" width="180">
            <template #default="{ row }">{{ dateTime(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column
            v-if="view === 'PUBLIC' && shown('claimStatus')"
            label="认领状态"
            width="210"
            ><template #default="{ row }"
              ><span>{{ row.claimBlockedReason || '可认领' }}</span
              ><span
                v-if="row.cooldownUntil && new Date(row.cooldownUntil).getTime() > now"
                class="secondary-line"
                >还需{{ remainingTime(row.cooldownUntil, now) }}</span
              ></template
            ></el-table-column
          >
          <el-table-column
            v-if="
              (view === 'ALL' && can('crm:store:manage')) ||
              view === 'MINE' ||
              (view === 'PUBLIC' && can('crm:pool:claim')) ||
              (view === 'COOPERATED' && canOpenCooperationActions)
            "
            label="操作"
            :width="view === 'MINE' ? 120 : view === 'COOPERATED' ? 100 : 80"
            :fixed="compactViewport ? false : 'right'"
            ><template #default="{ row }"
              ><div class="row-actions">
                <el-tooltip
                  v-if="view === 'PUBLIC' && row.poolType === 'PUBLIC' && can('crm:pool:claim')"
                  :content="row.claimBlockedReason || '认领门店'"
                  :disabled="!row.claimBlockedReason"
                >
                  <span
                    class="claim-action"
                    :tabindex="row.claimBlockedReason ? 0 : undefined"
                    :aria-label="
                      row.claimBlockedReason ? `暂不可认领：${row.claimBlockedReason}` : undefined
                    "
                    :title="row.claimBlockedReason || undefined"
                  >
                    <el-button
                      size="small"
                      type="primary"
                      plain
                      :disabled="!!row.claimBlockedReason || pendingId === row.id"
                      :loading="pendingId === row.id"
                      @click="claim(row as StoreRow)"
                      ><SupplyActionLabel code="crm:pool:claim" fallback="认领" /></el-button
                    >
                  </span>
                </el-tooltip>
                <el-button
                  v-if="view === 'ALL' && can('crm:store:manage') && (row.recordStatus !== 'DELETED' || can('crm:store:archive'))"
                  link
                  type="primary"
                  @click="row.recordStatus === 'DELETED' ? changeArchive(row as StoreRow, true) : openEdit(row as StoreRow)"
                  >{{ row.recordStatus === 'DELETED' ? '恢复' : '维护' }}</el-button
                >
                <template v-if="view === 'COOPERATED'">
                  <el-button
                    v-if="isOwnStore(row as StoreRow) && can('crm:pool:private-read')"
                    link
                    type="primary"
                    @click="navigateStore('MINE', row.id)"
                    >去跟进</el-button
                  >
                  <el-button
                    v-else-if="canGoPublic(row as StoreRow)"
                    link
                    type="primary"
                    @click="navigateStore('PUBLIC', row.id)"
                    >去公海</el-button
                  >
                </template>
                <template v-if="view === 'MINE'">
                  <el-button
                    v-if="isOwnStore(row as StoreRow)"
                    link
                    type="primary"
                    @click="openDetail(row as StoreRow)"
                    >跟进</el-button
                  >
                  <el-button
                    v-if="isOwnStore(row as StoreRow) && can('crm:pool:release')"
                    link
                    @click="release(row as StoreRow)"
                    >释放</el-button
                  >
                </template>
              </div></template
            ></el-table-column
          >
        </el-table>
      </div>
      <CrmStoreMap
        v-else-if="mapQuery && context && (!locationRequested || mapFocusRow)"
        :query="mapQuery"
        :focus-only="locationRequested"
        :business-status-labels="businessStatusLabels"
        :focus-row="mapFocusRow"
        @detail="openDetail"
      />
      <footer v-if="displayMode === 'list'" class="table-footer">
        <span v-if="locationRequested" class="page-position" aria-live="polite">
          {{ loading ? '正在定位门店…' : total === 1 ? '已定位 1 家门店' : '未找到可查看的门店' }}
        </span>
        <el-pagination
          v-else
          :current-page="pageIndex + 1"
          v-model:page-size="pageSize"
          :total="total"
          :page-sizes="[20, 50, 100]"
          :disabled="loading"
          :hide-on-single-page="false"
          layout="total, sizes, ->, prev, slot, next"
          @size-change="search"
          @current-change="changePage"
        >
          <span class="page-position" aria-live="polite"
            >{{ pageIndex + 1 }} / {{ Math.max(1, Math.ceil(total / pageSize)) }}</span
          >
        </el-pagination>
      </footer>
    </div>

    <div v-if="view === 'LEADS'" class="store-table-surface">
      <div class="lead-toolbar">
        <el-radio-group v-model="reviewMode" @change="searchLeads"
          ><el-radio-button :value="false">我的提报</el-radio-button
          ><el-radio-button v-if="can('crm:lead:review')" :value="true"
            >待我审核</el-radio-button
          ><el-radio-button v-if="can('crm:lead:review')" value="history">审核记录</el-radio-button
          ></el-radio-group
        ><span class="muted">{{ reviewMode === true ? '优先显示等待最久的提报' : '手动提报通过后进入公海，退回后可修改重提' }}</span>
      </div>
      <CrmLeadHistory :can-revoke="can('crm:lead:revoke')" v-if="reviewMode === 'history'" :key="historyVersion" @detail="viewLead" />
      <template v-else>
      <OrderRegisterFilterCard
        class="lead-filters"
        :loading="loading"
        @search="searchLeads"
        @reset="resetLeads"
      >
        <template #primary>
          <el-input
            v-model="leadFilters.keyword"
            maxlength="100"
            aria-label="提报门店名称或地址"
            placeholder="搜索提报门店名称或地址"
            clearable
            :prefix-icon="Search"
          />
          <el-select
            v-if="!reviewMode"
            v-model="leadFilters.status"
            aria-label="提报审核状态"
            placeholder="全部审核状态"
            clearable
          >
            <el-option label="待审核" value="PENDING_REVIEW" /><el-option
              label="已通过"
              value="APPROVED"
            /><el-option label="已退回" value="REJECTED" />
          </el-select>
        </template>
      </OrderRegisterFilterCard>
      <div class="store-table-viewport">
        <el-table
          v-loading="loading"
          :data="leads"
          height="100%"
          class="store-table"
          scrollbar-always-on
          empty-text="暂无门店提报"
        >
          <el-table-column label="门店名称" width="220" :fixed="compactViewport ? false : 'left'"
            ><template #default="{ row }"
              ><button class="store-name" :title="row.name" @click="viewLead(row as StoreLead)">
                {{ row.name }}</button
              ><span class="secondary-line">{{ typeName(row.storeTypeCode) }}</span></template
            ></el-table-column
          >
          <el-table-column label="地区 / 地址" min-width="280"
            ><template #default="{ row }"
              ><span>{{ leadAreaLabels.get(row.areaCode) ?? row.areaCode }}</span
              ><span class="secondary-line">{{ row.address }}</span></template
            ></el-table-column
          >
          <el-table-column label="来源" width="110"
            ><template #default><StoreSourceBadge source="MANUAL" /></template></el-table-column
          >
          <el-table-column label="审核状态" width="112"
            ><template #default="{ row }"
              ><el-tag
                size="small"
                :type="
                  row.status === 'APPROVED'
                    ? 'success'
                    : row.status === 'REJECTED'
                      ? 'warning'
                      : 'info'
                "
                >{{ row.storefrontReviewAvailable ? '待补证' : (leadLabels[row.status] ?? row.status) }}</el-tag
              ></template
            ></el-table-column
          >
          <el-table-column v-if="reviewMode" label="提报人" min-width="120"
            ><template #default="{ row }">{{
              auditActorLabel(row.submitterUserId)
            }}</template></el-table-column
          >
          <el-table-column label="提交时间" width="166"
            ><template #default="{ row }">{{
              dateTime(row.submittedAt)
            }}</template></el-table-column
          >
          <el-table-column v-if="reviewMode === true" label="已等待" width="110">
            <template #default="{ row }">{{ waitTime(row.submittedAt) }}</template>
          </el-table-column>
          <el-table-column label="审核时间" width="166"
            ><template #default="{ row }">{{ dateTime(row.reviewedAt) }}</template></el-table-column
          >
          <el-table-column
            prop="reviewReason"
            label="审核意见"
            min-width="200"
            show-overflow-tooltip
          />
          <el-table-column label="入库结果" min-width="120"
            ><template #default="{ row }"
              ><el-button
                v-if="row.resultStoreId && canViewResult"
                link
                type="primary"
                :loading="resultLoading === row.id"
                @click="viewLeadResult(row as StoreLead)"
                >查看门店</el-button
              ><span v-else>{{ row.resultStoreId ? '已入库' : '—' }}</span></template
            ></el-table-column
          >
          <el-table-column
            v-if="reviewMode || can('crm:lead:create')"
            label="操作"
            width="140"
            :fixed="compactViewport ? false : 'right'"
            ><template #default="{ row }"
              ><div class="row-actions">
                <template v-if="reviewMode && can('crm:lead:review')"
                  ><el-button link type="primary" @click="reviewLead(row as StoreLead)"
                    ><SupplyActionLabel code="crm:lead:review" fallback="审核" /></el-button
                  ></template
                ><el-button
                  v-else-if="row.status === 'REJECTED' && can('crm:lead:create')"
                  link
                  type="primary"
                  @click="openResubmit(row as StoreLead)"
                  >修改重提</el-button
                ><span v-else class="cell-missing">—</span>
              </div></template
            ></el-table-column
          >
        </el-table>
      </div>
      <footer class="table-footer">
        <el-pagination
          v-model:current-page="leadPage"
          v-model:page-size="leadPageSize"
          :total="leadTotal"
          :page-sizes="[20, 50, 100]"
          :disabled="loading"
          layout="total, sizes, ->, prev, pager, next"
          @size-change="searchLeads"
          @current-change="loadLeads"
        />
      </footer>
      </template>
    </div>

    <div v-if="view === 'COVERAGE'" v-loading="loading" class="coverage-surface">
      <p>
        统计范围：{{
          context?.scopeLabel
        }}。覆盖率以当前筛选范围内已入库且未确认停业的有效门店为分母。
      </p>
      <el-descriptions v-if="coverage" :column="3" border
        ><el-descriptions-item label="有效门店">{{ coverage.total }}</el-descriptions-item
        ><el-descriptions-item label="公海 / 私海"
          >{{ coverage.publicCount }} / {{ coverage.privateCount }}</el-descriptions-item
        ><el-descriptions-item label="已合作">{{ coverage.cooperatedCount }}</el-descriptions-item
        ><el-descriptions-item label="拜访覆盖率">{{
          rate(coverage.visit, coverage.total)
        }}</el-descriptions-item
        ><el-descriptions-item label="建联覆盖率">{{
          rate(coverage.wecom, coverage.total)
        }}</el-descriptions-item
        ><el-descriptions-item label="合作覆盖率">{{
          rate(coverage.cooperation, coverage.total)
        }}</el-descriptions-item
        ><el-descriptions-item label="价值 A / B / C"
          >{{ coverage.tierA }} / {{ coverage.tierB }} / {{ coverage.tierC }}</el-descriptions-item
        ><el-descriptions-item label="未评级">{{ coverage.unratedCount }}</el-descriptions-item
        ><el-descriptions-item label="来源待核验"
          >拜访 {{ coverage.unknownVisitCount }} 家；企微
          {{ coverage.unknownWecomCount }} 家，合作 {{ coverage.unknownCooperationCount ?? '—' }} 家</el-descriptions-item
        ></el-descriptions
      >
      <p class="muted">
        拜访、建联、合作存在交叉，不能相加作为总客户数。未知来源不能视作确定的零。
      </p>
    </div>

    <el-dialog v-if="offersOpen" v-model="offersOpen" title="待我接收" width="min(580px, 94vw)">
      <el-table :data="offers" empty-text="暂无待接收客户">
        <el-table-column prop="name" label="客户" />
        <el-table-column prop="address" label="地址" />
        <el-table-column width="90">
          <template #default="{ row }"><el-button type="primary" link @click="acceptTransfer(row as TransferOffer)">接收</el-button></template>
        </el-table-column>
      </el-table>
    </el-dialog>
    <el-drawer
      :model-value="detailOpen"
      @update:model-value="setStoreDetailOpen"
      :title="selected?.name || '门店详情'"
      size="min(660px, 100%)"
      destroy-on-close
    >
      <div v-if="selected" v-loading="detailLoading" class="store-detail">
        <p v-if="profile" class="detail-heading">分店 {{ profile.approvedBranchAlias || '待核准' }} · {{ ownerLabel(selected) }} · 门店 {{ selected.id }}</p>
        <div class="detail-tags">
          <el-tag>{{ poolLabel(selected) }}</el-tag
          ><el-tag :type="selected.cooperationStatus === 'COOPERATED' ? 'success' : 'info'">{{
            selected.cooperationStatus === 'COOPERATED' ? '已合作' : '未合作'
          }}</el-tag
          ><el-tag type="info">{{
            selected.customerTier === 'UNRATED' ? '未评级' : `价值 ${selected.customerTier}`
          }}</el-tag
          ><el-tag type="info">{{ activityLabels[selected.activityStatus] }}</el-tag>
        </div>
        <el-button v-if="isOwnStore(selected) && can('crm:pool:release')" size="small" @click="offerTransfer(selected)">交接给同事</el-button>
        <el-button v-if="can('crm:store:manage')" size="small" @click="addAlias(selected)">添加搜索别名</el-button>
        <section v-if="selected.poolType === 'PRIVATE'" class="ownership-work">
          <div class="ownership-work-heading">
            <strong>{{ phaseLabels[selected.phase ?? ''] ?? '客户跟进' }}</strong>
            <span :class="{ urgent: !selected.holdReason && nearDeadline(selected.deadlineAt) }">
              {{ selected.holdReason ? '暂缓回收' : remainingTime(selected.deadlineAt, now) }}
            </span>
          </div>
          <p>{{ phaseGuidance[selected.phase ?? ''] ?? '' }}</p>
          <dl>
            <div>
              <dt>当前负责人</dt>
              <dd>{{ ownerLabel(selected) }}</dd>
            </div>
            <div>
              <dt>保护截止</dt>
              <dd>{{ dateTime(selected.deadlineAt) }}</dd>
            </div>
            <div>
              <dt>最近有效拜访</dt>
              <dd>{{ dateTime(selected.lastVisitAt) }}</dd>
            </div>
            <div>
              <dt>最近有效订单</dt>
              <dd>{{ dateTime(selected.lastOrderAt) }}</dd>
            </div>
          </dl>
          <p
            v-if="
              isOwnStore(selected) && can('crm:store:visit-write') && !storeWorkBlocked(selected)
            "
            class="work-entry-note"
          >
            到店拜访请从销售工作台「CRM 私海」进入，继续采集定位、照片和录音证据。
          </p>
        </section>
        <el-alert
          v-if="storeWorkBlocked(selected)"
          :title="`${businessStatusLabels[selected.businessStatus]}：暂停新拜访和开单。${selected.businessStatusReason || '请联系负责人核实经营情况。'}`"
          type="warning"
          :closable="false"
          show-icon
        />
        <el-alert
          v-if="selected.holdReason"
          :title="holdLabels[selected.holdReason] ?? '归属正在核验，暂缓回收'"
          type="warning"
          :closable="false"
        />
        <el-tabs v-model="detailTab" @tab-change="loadHistory">
          <el-tab-pane :label="profile ? '门店资料' : '基本资料'" name="profile">
            <el-descriptions :column="1" border
              ><el-descriptions-item label="建档来源"><StoreSourceBadge :source="selected.creationSource" /></el-descriptions-item
              ><el-descriptions-item v-if="sourceIds.length" label="订货宝客户 ID">
                <span>{{ sourceIds.join('、') }}</span>
                <el-button link type="primary" class="source-details" @click="detailTab = 'sources'">查看关联</el-button>
              </el-descriptions-item
              ><el-descriptions-item label="门店类型">{{
                typePath(selected.storeTypeCode)
              }}</el-descriptions-item
              ><el-descriptions-item label="所属地区">{{
                [selected.provinceName, selected.cityName, selected.countyName]
                  .filter(Boolean)
                  .join(' / ')
              }}</el-descriptions-item
              ><el-descriptions-item label="详细地址">{{ selected.address }}</el-descriptions-item
              ><el-descriptions-item label="地图位置"
                ><button
                  v-if="hasMapCoordinates(selected)"
                  type="button"
                  @click="locateStore(selected)"
                  class="map-link"
                >
                  <el-icon><LocationFilled /></el-icon>定位到地图</button
                ><span v-else>位置待完善</span></el-descriptions-item
              ><el-descriptions-item label="经纬度 / 坐标系"
                >{{ selected.longitude ?? '—' }}, {{ selected.latitude ?? '—' }} /
                {{ selected.coordinateSystem ?? '—' }}</el-descriptions-item
              ><template v-if="profile">
                <el-descriptions-item label="坐标核验">{{ profile.coordinateVerification || '未记录' }}</el-descriptions-item>
                <el-descriptions-item label="行政区划">{{ selected.areaCode }} · 版本 {{ profile.adminAreaVersion }} · 生效日未记录</el-descriptions-item>
                <el-descriptions-item label="经营区域">{{ profile.regionCode || '未记录' }} · 版本及生效日未记录</el-descriptions-item>
                <el-descriptions-item label="当前部门">{{ profile.currentDepartmentName || '未记录' }}</el-descriptions-item>
                <el-descriptions-item v-if="profile.ownershipStartedAt" label="归属起点">{{ dateTime(profile.ownershipStartedAt) }}
                  <span v-if="profile.departmentIdAtStart"> · 当时部门 ID {{ profile.departmentIdAtStart }}</span>
                </el-descriptions-item>
                <el-descriptions-item label="读取时间">{{ dateTime(profile.asOf) }}（北京时间）</el-descriptions-item>
              </template><el-descriptions-item label="公开电话">{{
                selected.publicPhone || '未维护'
              }}</el-descriptions-item
              ><el-descriptions-item label="高德 POI"
                ><el-button
                  v-if="selected.primaryPoi"
                  link
                  type="primary"
                  @click="copy(selected.primaryPoi)"
                  >{{ selected.primaryPoi }} · 复制</el-button
                ><span v-else>未关联</span></el-descriptions-item
              ><el-descriptions-item label="公司门店 ID">{{ selected.id }}</el-descriptions-item
              ><el-descriptions-item label="经营状态">{{
                businessStatusLabels[selected.businessStatus] ?? selected.businessStatus
              }}</el-descriptions-item>
              <el-descriptions-item label="状态核实依据">{{
                selected.businessStatusReason || '未记录'
              }}</el-descriptions-item>
              <el-descriptions-item label="档案状态">{{
                recordStatusLabels[selected.recordStatus] ?? selected.recordStatus
              }}</el-descriptions-item
              ><el-descriptions-item label="客户池">{{ poolLabel(selected) }}</el-descriptions-item
              ><el-descriptions-item label="负责人">{{ ownerLabel(selected) }}</el-descriptions-item
              ><el-descriptions-item label="创建人">{{
                actor(selected.createdBy)
              }}</el-descriptions-item
              ><el-descriptions-item label="创建时间">{{
                dateTime(selected.createdAt)
              }}</el-descriptions-item
              ><el-descriptions-item label="修改人">{{
                actor(selected.updatedBy)
              }}</el-descriptions-item
              ><el-descriptions-item label="修改时间">{{
                dateTime(selected.updatedAt)
              }}</el-descriptions-item></el-descriptions
            >
          </el-tab-pane>
          <el-tab-pane v-if="showLinkedOrders" label="订单" name="orders" lazy>
            <StoreLinkedOrders v-if="detailTab === 'orders'" :key="selected.id" :store-id="selected.id" />
          </el-tab-pane>
          <el-tab-pane v-if="contactView" label="联系人" name="contacts">
            <CrmStoreContacts v-if="detailTab === 'contacts'" :key="selected.id" :store-id="selected.id" :view="contactView" :jump-person="personLink" :multi-role="context?.contactMultiRole"
              :employee-bound="!!context?.employeeId" :jump-identity="identityLink" @person="jump" @identity="jump" :editable="contactView === 'MINE' ? isOwnStore(selected) && can('crm:store:visit-write') : can('crm:store:manage')" />
          </el-tab-pane>
          <template v-if="can('crm:store:history-read')">
            <el-tab-pane v-if="profile" label="经营记录" name="history" />
            <template v-else>
              <el-tab-pane label="拜访记录" name="visits" />
              <el-tab-pane label="归属历史" name="ownership" />
              <el-tab-pane label="资料变更" name="audit" />
            </template>
          </template>
          <el-tab-pane v-if="sourceData" :label="sourceIds.length ? '订货宝同步' : '来源信息'" name="sources">
            <StoreSourceList :data="sourceData" />
          </el-tab-pane>
        </el-tabs>
        <template v-if="can('crm:store:history-read')">
          <el-radio-group v-if="detailTab === 'history'" v-model="historyTab" size="small" @change="loadHistory">
            <el-radio-button value="visits">拜访记录</el-radio-button>
            <el-radio-button value="ownership">归属历史</el-radio-button>
            <el-radio-button value="audit">资料变更</el-radio-button>
          </el-radio-group>
          <el-alert v-if="historyError" type="warning" :title="historyError" :closable="false" />
          <template v-else-if="!detailLoading">
          <section v-if="activeHistory === 'visits'">
            <p class="muted">
              展示最近 100 条记录。已提交拜访按门店累计编号，历任负责人的记录都会保留。
            </p>
            <el-timeline>
              <el-timeline-item
                v-for="(item,index) in storeVisits"
                :key="item.id ?? index"
                :timestamp="limited ? date(item.visitedAt) : dateTime(item.visitedAt)"
              >
                <strong v-if="!limited && item.storeVisitNo">{{ item.visitType === 'INITIAL' ? '初访' : '复访' }} · 第 {{ item.storeVisitNo }} 次</strong>
                <p><span v-if="!limited && item.salespersonId">{{ item.salespersonName || ('员工 ' + item.salespersonId) }} · </span><VisitStatusBadge :status="item.status" :label="visitLabels[item.status] ?? item.status" /></p>
                <template v-if="!limited"><p v-if="item.reviewSource === 'TEMPORARY_H5'">临时打卡历史记录 · 提交于 {{ dateTime(item.submittedAt) }}</p>
                <p>{{ item.resultSummary || '尚未提交拜访结果' }}</p>
                <p v-if="item.reviewReason && item.reviewSource !== 'TEMPORARY_H5'">核验依据：{{ visitReviewReason(item.reviewReason) }}</p>
                <el-button v-if="item.id && item.revision != null && item.status === 'EFFECTIVE' && can('crm:store:visit-review')" link type="danger" :disabled="invalidatingVisit !== ''" @click="invalidateVisit(item)">标记无效</el-button>
                <TemporaryCheckinHistory v-if="item.reviewSource === 'TEMPORARY_H5' && item.captureRef" :visit="item.captureRef" :store="selected.id" :view="effectiveView" :permissions="context?.permissions ?? []" />
                <CrmVisitEvidence
                  v-else-if="item.captureRef"
                  :capture-id="item.captureRef"
                  :permissions="context?.permissions ?? []"
                />

              </template></el-timeline-item>
            </el-timeline>
            <el-empty v-if="!storeVisits.length" description="暂无拜访记录" />
          </section>
          <section v-if="activeHistory === 'ownership'"><p class="muted">最近100次归属；回公海不会删除历史。</p>
            <el-timeline
              ><el-timeline-item
                v-for="(item,index) in ownerships"
                :key="item.id ?? index"
                :timestamp="dateTime(item.startedAt)"
                ><span v-if="!limited && item.ownerEmployeeId">员工 {{ item.ownerEmployeeId }} · </span>
                {{ acquireLabels[item.acquireType] ?? item.acquireType }}
                <p>
                  {{
                    item.endedAt
                      ? `结束于 ${dateTime(item.endedAt)}${!limited && item.endReason ? ' · ' + (endReasonLabels[item.endReason] ?? item.endReason) : ''}`
                      : '当前归属'
                  }}
                </p></el-timeline-item
              ></el-timeline
            ><el-empty v-if="!ownerships.length" description="暂无归属历史"
          /></section>
          <section v-if="activeHistory === 'audit'"><p class="muted">最近 100 条变更，仅显示有权查看的字段。</p>
            <el-timeline
              ><el-timeline-item
                v-for="(item,index) in events"
                :key="item.id ?? index"
                :timestamp="limited ? date(item.occurredAt) : dateTime(item.occurredAt)"
                ><strong>{{ eventLabels[item.type] ?? item.type }}</strong>
                <p v-if="!limited && item.actorUserId">{{ actor(item.actorUserId) }}</p>
                <pre v-if="!limited && item.beforeData">修改前：{{ pretty(item.beforeData) }}</pre>
                <pre v-if="!limited && item.afterData">修改后：{{ pretty(item.afterData) }}</pre>
              </el-timeline-item></el-timeline
            ><el-empty v-if="!events.length" description="暂无变更记录"
          /></section>
          </template>
        </template>
      </div>
      <template #footer
        ><div v-if="selected" class="drawer-actions">
          <el-button v-if="canChangeStatus(selected)" @click="statusEditing = selected"
            >维护经营状态</el-button
          >
          <el-button v-if="view === 'ALL' && can('crm:store:manage') && selected.recordStatus === 'DELETED' && can('crm:store:archive')" @click="changeArchive(selected, true)">恢复门店</el-button>
          <el-button v-if="view === 'ALL' && can('crm:store:manage') && selected.recordStatus !== 'DELETED'" @click="openEdit(selected)"
            >维护资料</el-button
          ><el-button
            v-if="
              view === 'MINE' &&
              selected.ownerEmployeeId === context?.employeeId &&
              selected.poolType === 'PRIVATE' &&
              can('crm:pool:release')
            "
            @click="release(selected)"
            >释放到公海</el-button
          ><el-button
            v-if="view === 'PUBLIC' && selected.poolType === 'PUBLIC' && can('crm:pool:claim')"
            type="primary"
            :disabled="!!selected.claimBlockedReason"
            :loading="pendingId === selected.id"
            @click="claim(selected)"
            >认领到私海门店</el-button
          >
        </div></template
      >
    </el-drawer>

    <CrmStoreIntake
      v-if="createOpen"
      :store-types="storeTypes"
      :statuses="businessStatuses"
      :lead="resubmitLead ?? undefined"
      :initial-keyword="filters.keyword"
      :initial-area="filters.county || filters.city || filters.province"
      @close="closeIntake"
      @saved="onIntakeSaved"
      @navigate="navigateStore"
    />
    <CrmStoreLeadReview
      v-if="reviewing"
      :lead="reviewing.lead"
      :review-mode="!!reviewMode"
      :read-only="reviewing.readOnly"
      :can-request-review="!reviewMode && can('crm:lead:create')"
      @requested="onStorefrontReviewRequested"
      :can-view-result="canViewResult"
      @result="viewLeadResult"
      :areas="context?.areas ?? []"
      :store-types="storeTypes"
      :statuses="businessStatuses"
      @close="reviewing = null"
      @saved="onLeadReviewed"
    />
    <CrmStoreStatusEditor
      v-if="statusEditing"
      :store="statusEditing"
      :statuses="businessStatuses"
      :management="view === 'ALL'"
      @close="statusEditing = null"
      @saved="onStatusSaved"
    />
    <CrmStoreEditor
      v-if="editing"
      :store="editing"
      :can-remove="can('crm:store:archive')"
      @remove="changeArchive(editing, false)"
      :store-types="storeTypes"
      :statuses="businessStatuses"
      @close="editing = null"
      @saved="onStoreSaved"
    />
  </section>
  <el-dialog v-if="canReview" v-model="reviewOpen" title="本次待核实的门店与联系人" width="min(740px, 96vw)" destroy-on-close>
    <ReviewCards v-if="reviewOpen" :employee-bound="!!context?.employeeId" auto-open :view="effectiveView === 'TEAM' ? 'TEAM' : effectiveView === 'MINE' ? 'MINE' : 'ALL'" />
  </el-dialog>
  <el-dialog v-if="canPreview && context" v-model="previewOpen" title="订货宝 · 门店匹配预览" width="min(1120px, 96vw)" destroy-on-close>
    <StoreMatchPreview v-if="previewOpen" :employee-bound="!!context.employeeId" :areas="context.areas" :pilot="pilot" />
  </el-dialog>
  <el-dialog v-if="overview === 'legacy'" v-model="wecomOpen" :title="view === 'MINE' ? '我的企微客户' : '企微私域概览'" width="1000px" destroy-on-close><CrmWecomOverview v-if="wecomOpen" :employee-bound="!!context?.employeeId" :view="view === 'MINE' ? 'MINE' : 'ALL'" /></el-dialog>
  <el-dialog v-model="poolPolicyOpen" title="客户保护规则" width="900px" destroy-on-close :close-on-click-modal="false"><CrmPoolPolicyEditor /></el-dialog>
</template>

<script lang="ts">
// One return to the original store list, never rows or customer identifiers.
const storeReturns = new WeakMap<object, {
  path: string
  version: number
  filters: Record<string, string>
  top: number
  until: number
}>()
</script>

<script setup lang="ts">
import StoreSourceBadge from './StoreSourceBadge.vue'
import LocatedRecordFilter from '@/components/supply/LocatedRecordFilter.vue'
import { useListLocation, validRecordId } from '@/composables/useListLocation'
import { randomId } from '@/utils/random-id'
import { verificationReason } from '@/api/core/visit-verification'
import SupplyActionLabel from '@/components/supply/SupplyActionLabel.vue'
import CrmPoolPolicyEditor from './CrmPoolPolicyEditor.vue'
import SupplyPageHelp from '@/components/supply/SupplyPageHelp.vue'
import { authorizationKey } from './crm-authorization'
import { useAuthStore } from '@/stores/auth'
import { useNavigationStore } from '@/stores/navigation'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { wecomCustomers } from '@/api/core/wecom-customers'
import type { StoreProfile } from '@/api/core/crm-store'
import { compatible, sameSnapshot, stageIdentity, discardIdentity } from './store-detail'
import { setContactJump, takeContactJump } from './contact-jump'
import { overviewMode, visiblePage, wecomPath } from './store-navigation'
import { computed, nextTick, onDeactivated, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { toast, feedbackDialog } from '@/utils/feedback'
import {
  List,
  MapLocation,
  Location,
  LocationFilled,
  Plus,
  Search,
  Setting,
} from '@element-plus/icons-vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import CrmStoreMap from './CrmStoreMap.vue'
import CrmVisitEvidence from './CrmVisitEvidence.vue'
import TemporaryCheckinHistory from './TemporaryCheckinHistory.vue'
import VisitStatusBadge from '@/components/supply/VisitStatusBadge.vue'
import CrmStoreEditor from './CrmStoreEditor.vue'
import CrmStoreContacts from './CrmStoreContacts.vue'
import ReviewCards from './ReviewCards.vue'
import StoreMatchPreview from './StoreMatchPreview.vue'
import SourceLookup from './SourceLookup.vue'
import StoreSourceList from './StoreSourceList.vue'
import StoreLinkedOrders from './StoreLinkedOrders.vue'
import { sourceLinks, type Pilot, type StoreSources } from '@/api/core/crm-source-link'
import CrmWecomOverview from './CrmWecomOverview.vue'
import type { ContactView } from '@/api/core/crm-store-contacts'
import CrmStoreIntake from './CrmStoreIntake.vue'
import CrmStoreStatusEditor from './CrmStoreStatusEditor.vue'
import CrmLeadHistory from './CrmLeadHistory.vue'
import CrmStoreLeadReview from './CrmStoreLeadReview.vue'
import {
  crmStoreApi,
  type TransferOffer,
  type StoreContext,
  type StoreCoverage,
  type CoverageSource,
  type StoreEvent,
  type StoreLead,
  type StoreOwnership,
  type StoreQuery,
  type StoreSortField,
  type StoreRow,
  type StoreView,
  type StoreVisit,
} from '@/api/core/crm-store'
import { resolveBizDict, type DictItemView } from '@/api/core/business-settings'
import { storeClassificationCatalog } from '@/utils/crm-store-classification'
import { auditActorLabel } from '@/utils/audit-actor'
import { ApiError } from '@/api/core/error'
import { hasMapCoordinates } from '@/utils/map-coordinates'
import {
  GEO_REGIONS,
  remainingTime,
  storeAreaOptions,
  storeLeadAreaOptions,
  STORE_BUSINESS_STATUS_LABELS,
  storeWorkBlocked,
} from '@/utils/crm-store'

const route = useRoute(),
  router = useRouter()
const view = computed<StoreView>(
  () =>
    (({
      public: 'PUBLIC',
      mine: 'MINE',
      cooperated: 'COOPERATED',
      leads: 'LEADS',
      library: 'ALL',
      analysis: 'COVERAGE',
    })[String(route.path.split('/').at(-1))] as StoreView) ?? 'PUBLIC',
)
const auth = useAuthStore()
const menu = useNavigationStore()
const access = useSupplyAuthorizationStore()
const title = computed(() => {
  const key = 'supply.crm.stores.' + route.path.split('/').at(-1)
  const name = visiblePage(menu.getNavigation('SUPPLY_CHAIN'), key, route.path)?.displayName
  return name?.trim() || {
    PUBLIC: '公海门店', MINE: '私海门店', TEAM: '私海门店', COOPERATED: '合作门店',
    ALL: '全部门店', LEADS: '门店提报', COVERAGE: '门店覆盖',
  }[view.value]
})
const isList = computed(() => !['LEADS', 'COVERAGE'].includes(view.value))
// 从订单、联系人或旧编码直达时，按原始字符串 ID 定位，不用名称模糊检索同名分店。
const locationRequested = computed(() => isList.value && route.query.storeId !== undefined)
const locatedId = computed(() => locationRequested.value && validRecordId(route.query.storeId) ? route.query.storeId : undefined)
const { currentId: currentStoreId, rowClassName: storeRowClass } = useListLocation<StoreRow>(row => row.id)
async function locateById(id: string): Promise<void> {
  if (locatedId.value === id) {
    displayMode.value = 'list'
    await openDetail(id)
    return
  }
  const query = { ...route.query }
  delete query.detail
  query.storeId = id
  await router.push({ path: route.path, query })
}
const displayMode = ref<'list' | 'map'>('list')
const compactMedia = window.matchMedia?.('(max-width: 600px)')
const compactViewport = ref(compactMedia?.matches ?? false)
function updateViewport() {
  compactViewport.value = compactMedia?.matches ?? false
}
onMounted(() => compactMedia?.addEventListener('change', updateViewport))
onBeforeUnmount(() => compactMedia?.removeEventListener('change', updateViewport))
const mapFocusRow = ref<StoreRow | null>(null)
const mapQuery = ref<StoreQuery | null>(null)
function locateStore(row: StoreRow) {
  if (!hasMapCoordinates(row)) return
  setStoreDetailOpen(false)
  mapFocusRow.value = row
  displayMode.value = 'map'
}
const context = ref<StoreContext | null>(null),
  rows = ref<StoreRow[]>([]),
  loading = ref(false),
  error = ref(''),
  total = ref(0)
const filters = reactive({
  keyword: '',
  region: '',
  province: '',
  city: '',
  county: '',
  cooperation: '',
  tier: '',
  activity: '',
  potential: '',
  storeType: '',
  pool: '',
  recordStatus: '',
  businessStatus: '',
  phase: '',
  protection: '',
})
const team = ref(false),
  reviewMode = ref<boolean | 'history'>(false),
  pageSize = ref(20),
  nextCursor = ref<string | null>(null),
  pageIndex = ref(0),
  cursors = ref<(string | undefined)[]>([undefined])
const areas = computed(() =>
  storeAreaOptions(context.value?.areas ?? [], filters.region, filters.province, filters.city),
)
const optionalColumns = [
  { key: 'type', label: '门店类型' },
  { key: 'province', label: '省份' },
  { key: 'city', label: '市' },
  { key: 'county', label: '区县' },
  { key: 'address', label: '地址' },
  { key: 'tags', label: '门店标签' },
  { key: 'claimStatus', label: '认领状态' },
  { key: 'lastVisit', label: '最近拜访' },
  { key: 'lastOrder', label: '最近成交' },
  { key: 'activity', label: '交易活跃度' },
  { key: 'phone', label: '公开电话' },
  { key: 'poi', label: '高德 POI' },
  { key: 'createdBy', label: '创建人' },
  { key: 'createdAt', label: '创建时间' },
  { key: 'updatedBy', label: '修改人' },
  { key: 'updatedAt', label: '修改时间' },
]
const directoryList = computed(() => view.value === 'ALL' || view.value === 'COOPERATED')
type DirectorySort = { prop: StoreSortField; order: 'ascending' | 'descending' }
const defaultDirectorySort: DirectorySort = { prop: 'createdAt', order: 'descending' }
const directorySort = ref<DirectorySort>(defaultDirectorySort)
const sortOrders: DirectorySort['order'][] = ['ascending', 'descending']
function directorySortColumn(prop: StoreSortField) {
  return { prop, sortable: directoryList.value && 'custom' as const, sortOrders }
}
watch(view, () => { directorySort.value = defaultDirectorySort })
function changeDirectorySort({ prop, order }: { prop: string | null; order: string | null }) {
  if (!directoryList.value || !prop || (order !== 'ascending' && order !== 'descending')) return
  if (directorySort.value.prop === prop && directorySort.value.order === order) return
  directorySort.value = { prop: prop as StoreSortField, order }
  pageIndex.value = 0
  cursors.value = [undefined]
  void loadRows()
}
const defaultColumns = computed(() =>
  view.value === 'MINE'
    ? ['address', 'tags', 'lastVisit', 'phone']
    : view.value === 'COOPERATED'
      ? ['address', 'lastOrder', 'phone', 'createdAt']
      : view.value === 'ALL'
        ? ['poi', 'type', 'province', 'city', 'county', 'address', 'tags', 'createdAt', 'updatedBy', 'updatedAt']
        : ['poi', 'type', 'province', 'city', 'county', 'address', 'tags'],
)
const columns = ref([...defaultColumns.value]),
  shown = (key: string) => columns.value.includes(key)
const now = ref(Date.now()),
  timer = setInterval(() => {
    now.value = Date.now()
    void checkDetailAccess()
  }, 30000)
let loadGeneration = 0,
  detailGeneration = 0
onBeforeUnmount(() => {
  clearInterval(timer)
  loadGeneration++
  detailGeneration++
})
const can = (permission: string) => context.value?.permissions.includes(permission) === true
const isOwnStore = (row: StoreRow) =>
  !!context.value?.employeeId &&
  row.ownerEmployeeId === context.value.employeeId &&
  row.poolType === 'PRIVATE'
const effectiveView = computed<StoreView>(() =>
  view.value === 'MINE' && team.value ? 'TEAM' : view.value,
)
const contactView = computed<ContactView | null>(() => {
  if (!selected.value || selected.value.recordStatus === 'DELETED' || effectiveView.value === 'PUBLIC') return null
  if (effectiveView.value === 'ALL' && can('crm:store:library-read')) return 'ALL'
  if (effectiveView.value === 'MINE' && isOwnStore(selected.value) && can('crm:pool:private-read')) return 'MINE'
  if (effectiveView.value === 'TEAM' && can('crm:pool:private-read') && can('crm:pool:team-read')) return 'TEAM'
  return null
})
const activityLabels: Record<string, string> = {
  ACTIVE: '活跃',
  DORMANT: '沉睡',
  NEVER_ORDERED: '从未成交',
  UNKNOWN: '暂无活跃记录',
}
const potentialLabels: Record<string, string> = {
  HIGH: '高潜力',
  MEDIUM: '中潜力',
  LOW: '低潜力',
  UNKNOWN: '潜力未知',
}
const phaseLabels: Record<string, string> = {
  FIRST_VISIT: '待首访',
  FOLLOW_UP: '持续跟进',
  COOPERATING: '合作维护',
}
const recordStatusLabels: Record<string, string> = {
  ACTIVE: '正常',
  SUSPENDED: '已停用',
  CLOSED: '已关闭档案',
  DELETED: '已删除',
  MERGED: '已合并',
}
const phaseGuidance: Record<string, string> = {
  FIRST_VISIT: '本轮认领后 24 小时内完成首访；历史合作不会自动获得 60 天保护。',
  FOLLOW_UP: '完成拜访后延续 7 天跟进期；本轮有效成交后进入 60 天合作维护。',
  COOPERATING: '60 天内完成拜访或复购可延长归属；拜访不改变交易活跃度。',
}
const leadLabels: Record<string, string> = {
  PENDING_REVIEW: '待审核',
  APPROVED: '已通过',
  REJECTED: '已退回',
  WITHDRAWN: '已撤回',
}
const eventLabels: Record<string, string> = {
  FILE_IMPORTED: '门店资料导入',
  STORE_DELETED: '删除门店',
  STORE_RESTORED: '恢复门店',
  APPROVAL_REVOKED: '撤销通过',
  SOURCE_CLASSIFICATION_APPLIED: '按来源补齐行业分类',
  SOURCE_CLASSIFICATION_REVIEW_REQUIRED: '来源分类待核验',
  PROFILE_UPDATED: '门店资料修改',
  AMAP_ADMITTED: '高德地图加入公海',
  TIANDITU_ADMITTED: '天地图加入公海',
  BUSINESS_STATUS_CHANGED: '经营状态变更',
  RESUBMITTED: '修改后重新提报',
  CLAIMED: '认领到私海',
  RELEASED: '释放到公海',
  AUTO_RELEASED: '到期自动回公海',
  PROTECTION_UPDATED: '保护期限更新',
  RECOVERY_HELD: '暂缓回收',
  ORDER_AUTHORIZED: '订单作业授权',
  VISIT_CHECKED_IN: '拜访签到',
  VISIT_SUBMITTED: '提交拜访',
  VISIT_CANCELLED: '取消未完成拜访',
  VISIT_EFFECTIVE: '拜访有效',
  VISIT_INVALID: '拜访无效',
  VISIT_VOID: '撤销拜访有效性',
  VISIT_INVALIDATED: '风控标记拜访无效',
  SUBMITTED: '提交门店',
  APPROVED: '审核通过',
  REJECTED: '审核驳回',
}
const holdLabels: Record<string, string> = {
  SOURCE_UNAVAILABLE: '拜访或订单来源暂不可用，系统将重试核验，暂缓回收',
  PENDING_REVIEW: '拜访待核验，暂缓回收',
  PENDING_ORDER: '订单正在受理，暂缓回收',
}
function visitReviewReason(reason: string) {
  const labels: Record<string, string> = {
    AUTO_EVIDENCE_COMPLETE: '客观条件已满足',
    RECORDING_PENDING: '录音上传核验中',
    VISIT_TIME_INVALID: '到店、离店时间异常',
    RESULT_MISSING: '待提交拜访结果',
    CONTACT_NOT_CONFIRMED: '未确认接触负责人',
    DWELL_TOO_SHORT: '停留时长不足',
    STOREFRONT_PHOTO_MISSING: '缺少有效门头照',
    RECORDING_UNVERIFIED: '录音未通过技术校验',
    RECORDING_TOO_SHORT: '录音时长不足',
    AI_PENDING: '智能核验处理中',
    AI_REVIEW_REQUIRED: '智能核验发现异常',
    AI_LOW_CONFIDENCE: '智能核验置信度不足',
  }
  return reason
    .split(',')
    .map((code) => labels[code.trim()] ?? verificationReason(code.trim()))
    .join('；')
}
const visitLabels: Record<string, string> = {
  PROCESSING: '核验中',
  INSUFFICIENT: '证据不足',
  ERROR: '处理异常',
  APPEALED: '申诉处理中',
  IN_PROGRESS: '拜访中',
  SUBMITTED: '待核验',
  EFFECTIVE: '有效',
  VISITED: '拜访',
  COMMUNICATED: '沟通',
  CANCELLED: '已取消',
  INVALID: '核验未通过',
  VOID: '已撤销',
}
const acquireLabels: Record<string, string> = {
  CLAIM: '认领',
  ASSIGN: '分配',
  TRANSFER: '转移',
  INITIALIZATION: '初始化',
}
const poolPolicyOpen = ref(false)
const reviewOpen = ref(false)
const canReview = computed(() => ['MINE','ALL'].includes(view.value) && can('crm:match:case-read') &&
  (view.value === 'ALL' ? can('crm:store:library-read')
    : can('crm:pool:private-read') && (!team.value || can('crm:pool:team-read'))))
const previewOpen = ref(false)
const canPreview = computed(() => view.value === 'ALL' && can('crm:match:read') && can('crm:store:library-read'))
watch([context, effectiveView], () => { previewOpen.value = false; reviewOpen.value = false })
const storeTable = ref<{ setScrollTop: (n: number) => void; setScrollLeft: (n: number) => void }>()
let scrollTop = 0
function rememberScroll(position: { scrollTop: number }) {
  scrollTop = position.scrollTop
}
function takeStoreReturn() {
  const actor = auth.user
  if (!actor) return
  const state = storeReturns.get(actor)
  storeReturns.delete(actor)
  if (state && state.until > Date.now() && state.path === route.path &&
      !route.query.storeId && !team.value && state.version === access.context?.version) {
    Object.assign(filters, state.filters)
    return state.top
  }
}
const wecomOpen = ref(false)
const checking = ref(false)
const overview = computed(() => overviewMode(
  effectiveView.value, context.value, import.meta.env.VITE_CRM_WECOM_CUSTOMER_JUMP === 'true',
  !!auth.user && access.context?.mode === 'ACTIVE' &&
    !!visiblePage(menu.getNavigation('SUPPLY_CHAIN'), 'supply.crm.people.wecom', wecomPath),
  access.can,
))
let probe: AbortController | undefined
let lease: ReturnType<typeof setTimeout> | undefined
function closeWecom() {
  clearTimeout(lease)
  probe?.abort()
  checking.value = wecomOpen.value = false
}
watch([overview, effectiveView, context], closeWecom, { flush: 'sync' })
async function openWecom() {
  const view = effectiveView.value
  if (!overview.value || checking.value || (view !== 'MINE' && view !== 'ALL')) return
  if (overview.value === 'legacy') {
    wecomOpen.value = true
    lease = setTimeout(closeWecom, 30000)
    return
  }
  // Reuse the guarded query for server-side scope and switch checks. Never reuse its rows.
  const request = probe = new AbortController()
  checking.value = true
  const start = Date.now()
  try {
    const page = await wecomCustomers.search({ view }, 1, 1, request.signal)
    if (request.signal.aborted || overview.value !== 'directory') return
    const until = start + Math.min(30000, page.expiresAt - page.asOf)
    const actor = auth.user
    if (!(until > Date.now()) || !actor || !access.context) throw new Error()
    const state = { path: route.path, version: access.context.version, top: scrollTop, filters: { ...filters }, until }
    storeReturns.set(actor, state)
    setTimeout(() => {
      if (storeReturns.get(actor) === state) storeReturns.delete(actor)
    }, until - Date.now())
    await router.push({ path: wecomPath, query: { view } })
  } catch {
    if (!request.signal.aborted) toast.warning('企微客户暂不可用，请核对授权范围及同步状态')
  } finally {
    if (probe === request) checking.value = false
  }
}
onMounted(() => window.addEventListener('blur', closeWecom))
onBeforeUnmount(() => {
  closeWecom()
  window.removeEventListener('blur', closeWecom)
})
const endReasonLabels: Record<string, string> = {
  VOLUNTARY_RETURN: '主动释放',
  TRANSFER: '同事已接收',
  EMPLOYEE_LEFT: '离职自动回公海',
  TEAM_HANDOVER: '团队交接到公海',
  STORE_CLOSED: '门店停业结束归属',
  FIRST_VISIT_TIMEOUT: '首访或成交超期',
  FOLLOWUP_TIMEOUT: '跟进或成交超期',
  COOPERATION_TIMEOUT: '合作维护超期',
}
const storeTypes = ref<DictItemView[]>([]),
  businessStatuses = ref<DictItemView[]>([])
const businessStatusLabels = computed(() => ({
  ...STORE_BUSINESS_STATUS_LABELS,
  ...Object.fromEntries(
    businessStatuses.value.map((item) => [item.dictionaryItemCode, item.dictionaryItemName]),
  ),
}))
const businessStatusType = (code: string) =>
  code === 'OPEN'
    ? 'success'
    : code === 'TEMP_CLOSED'
      ? 'warning'
      : code === 'CLOSED'
        ? 'danger'
        : 'info'
const poolLabel = (row: StoreRow) =>
  row.poolType === 'PRIVATE' ? '私海' : storeWorkBlocked(row) ? '停止作业' : '公海'
const canOpenCooperationActions = computed(() =>
  ['crm:pool:private-read', 'crm:pool:public-read'].some(can),
)
const canViewResult = computed(
  () => canOpenCooperationActions.value || can('crm:store:library-read'),
)
const canGoPublic = (row: StoreRow) =>
  row.poolType === 'PUBLIC' &&
  row.recordStatus === 'ACTIVE' &&
  !row.claimBlockedReason &&
  !storeWorkBlocked(row) &&
  can('crm:pool:public-read')
const resultLoading = ref('')
async function viewLeadResult(lead: StoreLead) {
  if (!lead.resultStoreId || resultLoading.value) return
  resultLoading.value = lead.id
  const views: StoreView[] = []
  if (can('crm:store:library-read')) views.push('ALL')
  if (can('crm:pool:private-read')) views.push('MINE')
  if (can('crm:pool:public-read')) views.push('PUBLIC')
  try {
    for (const target of views) {
      try {
        await crmStoreApi.detail(lead.resultStoreId, target)
      } catch (e) {
        if (e instanceof ApiError && (e.status === 403 || e.status === 404)) continue
        throw e
      }
      reviewing.value = null
      await navigateStore(target, lead.resultStoreId)
      return
    }
    toast.warning('门店已入库，当前归属或地区不在您的查看权限内')
  } catch (e) {
    toast.error(e, '请求失败，请稍后重试')
  } finally {
    resultLoading.value = ''
  }
}
const canChangeStatus = (row: StoreRow) =>
  row.recordStatus === 'ACTIVE' &&
  view.value === 'MINE' &&
  isOwnStore(row) &&
  can('crm:store:status-write')
const leadAreaLabels = computed(
  () =>
    new Map(
      storeLeadAreaOptions(context.value?.areas ?? []).map((area) => [area.value, area.label]),
    ),
)
const classificationCatalog = computed(() => storeClassificationCatalog(storeTypes.value))
const typeFilterOptions = computed(() => [
  { value: '__UNCLASSIFIED__', label: '未分类' },
  ...storeClassificationCatalog(storeTypes.value, true).options,
])
function typeName(code: string | null) {
  return code
    ? (classificationCatalog.value.byCode.get(code)?.dictionaryItemName ?? code)
    : '未分类'
}
function typePath(code: string | null) {
  return code ? (classificationCatalog.value.paths.get(code) ?? typeName(code)) : '未分类'
}
function waitTime(value: string | null) {
  if (!value) return '—'
  const minutes = Math.floor((Date.now() - Date.parse(value)) / 60_000)
  if (!Number.isFinite(minutes)) return '—'
  if (minutes < 1) return '不足 1 分钟'
  return minutes < 60 ? minutes + ' 分钟' : Math.floor(minutes / 60) + ' 小时 ' + minutes % 60 + ' 分钟'
}
const dateTime = (value: string | null) =>
  value
    ? new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
    : '—'
const date = (value: string | null) =>
  value ? new Date(value).toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }) : '—'
const actor = (value: string) =>
  (
    ({
      SYSTEM: '系统',
      CRM_LIFECYCLE: '归属自动任务',
      SALES_EVIDENCE: '销售证据自动核验',
    }) as Record<string, string>
  )[value] || auditActorLabel(value)
function ownerLabel(row: StoreRow) {
  if (row.poolType === 'PUBLIC') return '未分配'
  if (!row.ownerName) return '负责人姓名未记录'
  // 本人返回 HR 姓名，其他负责人当前返回员工编码，复用租户内批量姓名解析。
  return row.ownerEmployeeId === context.value?.employeeId
    ? row.ownerName
    : auditActorLabel(row.ownerName)
}
const nearDeadline = (value: string | null) =>
  !!value && Date.parse(value) - now.value < 24 * 3600000
function rate(source: CoverageSource | undefined, total: number) {
  if (!total) return '暂无门店'
  if (!source) return '待核验'
  const { status, knownPositive, knownTotal, unknownCount } = source
  const counts = `已知 ${knownPositive} / ${knownTotal}`
  if (status === 'NOT_CONNECTED') return `未接入（${counts}）`
  if (status !== 'COMPLETE' || unknownCount || knownTotal !== total) return `待核验（${counts}）`
  return `${((knownPositive / total) * 100).toFixed(1)}%（${counts}）`
}
const message = (e: unknown) => (e instanceof Error ? e.message : '请求失败，请稍后重试')
function tierDescription(row: StoreRow) {
  return row.customerTier === 'UNRATED'
    ? ({
        DATA_INCOMPLETE: '订单来源尚未核验完整',
        NO_COOPERATION: '从未成交，保持未评级',
        RULE_PENDING: '分层规则尚未发布',
      }[row.tierUnratedReason ?? ''] ?? '尚未完成评级')
    : '近365天净成交额：A≥3000元；1000≤B<3000元；已合作且低于1000元为C，含零成交老客户。'
}
function pretty(value: string) {
  try {
    const labels: Record<string,string> = { businessStatus:'经营状态', poolType:'客户池', coordinateSystem:'坐标系', recordStatus:'档案状态' }
    return Object.entries(JSON.parse(value)).filter(([key]) => Object.hasOwn(labels,key))
      .map(([key,v]) => labels[key] + ' ' + String(v)).join('，') || '无可展示差异'
  } catch {
    return '无可展示差异'
  }
}
function query(): StoreQuery {
  return {
    view: effectiveView.value,
    ...filters,
    storeType: filters.storeType || undefined,
    phase: view.value === 'MINE' || filters.pool === 'PRIVATE' ? filters.phase : undefined,
    protection:
      view.value === 'MINE' || filters.pool === 'PRIVATE' ? filters.protection : undefined,
    cursor: cursors.value[pageIndex.value],
    size: pageSize.value,
  }
}
function changeRegion() {
  filters.province = ''
  filters.city = ''
  filters.county = ''
}
function changeProvince() {
  filters.city = ''
  filters.county = ''
}
function resetFilters() {
  Object.keys(filters).forEach((key) => {
    filters[key as keyof typeof filters] = ''
  })
  void search()
}
function search() {
  if (locationRequested.value) {
    const query = { ...route.query }
    delete query.storeId
    delete query.detail
    return router.replace({ path: route.path, query })
  }
  currentStoreId.value = ''
  return loadFirstPage()
}
function loadFirstPage(openTarget = false) {
  pageIndex.value = 0
  cursors.value = [undefined]
  nextCursor.value = null
  mapFocusRow.value = null
  mapQuery.value = { ...query(), cursor: undefined, size: 20 }
  if (displayMode.value === 'map' && isList.value) {
    loading.value = false
    return Promise.resolve()
  }
  return loadRows(openTarget)
}
async function changeTeam() {
  const query = { ...route.query }
  query.team = team.value ? '1' : '0'
  delete query.storeId
  delete query.detail
  await router.replace({ path: route.path, query })
}
let locationRequest: AbortController | undefined
async function loadRows(openTarget = false) {
  const generation = ++loadGeneration
  locationRequest?.abort()
  loading.value = true
  error.value = ''
  rows.value = []
  try {
    const id = locatedId.value
    if (locationRequested.value) {
      total.value = 0
      nextCursor.value = null
      if (!id) throw new Error('门店编号无效，请返回列表重新查询')
      const request = locationRequest = new AbortController()
      const snapshot = await readStore(id, effectiveView.value, request.signal)
      if (generation !== loadGeneration || request.signal.aborted || id !== locatedId.value) return
      rows.value = [snapshot.store]
      total.value = 1
      currentStoreId.value = id
      mapFocusRow.value = snapshot.store
      storeTable.value?.setScrollTop(0)
      storeTable.value?.setScrollLeft(0)
      if (openTarget) void openDetail(snapshot.store, snapshot)
    } else if (view.value === 'COVERAGE') {
      const result = await crmStoreApi.coverage(query())
      if (generation === loadGeneration) coverage.value = result
    } else {
      const result = await crmStoreApi.list({
        ...mapQuery.value!,
        ...(directoryList.value && {
          sortBy: directorySort.value.prop,
          sortDirection: directorySort.value.order === 'ascending' ? 'asc' : 'desc',
        }),
        cursor: cursors.value[pageIndex.value],
        size: pageSize.value,
      })
      if (generation === loadGeneration) {
        rows.value = result.items
        total.value = result.total
        nextCursor.value = result.nextCursor
      }
    }
  } catch (e) {
    if (generation === loadGeneration) {
      error.value = message(e)
      total.value = 0
      nextCursor.value = null
      coverage.value = null
    }
  } finally {
    if (generation === loadGeneration) loading.value = false
  }
}
function clearStoreDetail() {
  accessCheck?.abort()
  accessCheck = undefined
  detailRequest?.abort()
  historyRequest?.abort()
  profile.value = undefined
  sourceData.value = null
  historyError.value = ''
  detailGeneration++
  selected.value = null
  detailOpen.value = detailLoading.value = false
  ownerships.value = []
  events.value = []
  storeVisits.value = []
  closeWecom()
}
async function reload(openTarget = true) {
  locationRequest?.abort()
  currentStoreId.value = ''
  clearStoreDetail()
  const generation = ++loadGeneration
  loading.value = true
  error.value = ''
  context.value = null
  rows.value = []
  total.value = 0
  mapFocusRow.value = null
  if (locationRequested.value) displayMode.value = 'list'
  leads.value = []
  coverage.value = null
  detailOpen.value = false
  try {
    let result = await crmStoreApi.context(effectiveView.value)
    if (generation !== loadGeneration) return
    // 管理台首次进私海优先团队。保留个人直达和用户手动选择，按团队权限重新取得数据范围。
    if (effectiveView.value === 'MINE' && route.query.team == null && !route.query.storeId &&
        result.permissions.includes('crm:pool:team-read') && result.permissions.includes('crm:pool:private-read')) {
      const group = await crmStoreApi.context('TEAM')
      if (generation !== loadGeneration) return
      if (!group.emptyScopeReason && group.permissions.includes('crm:pool:team-read') &&
          group.permissions.includes('crm:pool:private-read')) {
        team.value = true
        result = group
      }
    }
    if (effectiveView.value === 'TEAM' && (!result.permissions.includes('crm:pool:private-read') ||
        !result.permissions.includes('crm:pool:team-read') || result.emptyScopeReason)) {
      error.value = '无权查看团队门店'
      return
    }
    const top = takeStoreReturn()
    context.value = result
    const activeScope = context.value
    if (view.value === 'LEADS') {
      if (initializeLeadTab || !can('crm:lead:review')) reviewMode.value = can('crm:lead:review')
      initializeLeadTab = false
      await loadLeads()
    }
    else await loadFirstPage(openTarget)
    if (top && activeScope === context.value) {
      await nextTick()
      if (activeScope === context.value) storeTable.value?.setScrollTop(top)
    }
    if (activeScope !== context.value) return
    const dictionaryGeneration = loadGeneration
    void resolveBizDict('CRM_STORE_TYPE')
      .then((result) => {
        if (dictionaryGeneration === loadGeneration) storeTypes.value = result.items
      })
      .catch(() => {
        if (dictionaryGeneration === loadGeneration) storeTypes.value = []
      })
    void resolveBizDict('CRM_STORE_BUSINESS_STATUS')
      .then((result) => {
        if (dictionaryGeneration === loadGeneration) businessStatuses.value = result.items
      })
      .catch(() => {
        if (dictionaryGeneration === loadGeneration) businessStatuses.value = []
      })
  } catch (e) {
    if (generation === loadGeneration) error.value = message(e)
  } finally {
    if (generation === loadGeneration) loading.value = false
  }
}
function changePage(page: number) {
  if (page > pageIndex.value + 1) return nextPage()
  if (page < pageIndex.value + 1) return previousPage()
}
async function nextPage() {
  if (!nextCursor.value) return
  cursors.value[pageIndex.value + 1] = nextCursor.value
  pageIndex.value++
  await loadRows()
}
async function previousPage() {
  if (pageIndex.value === 0) return
  pageIndex.value--
  await loadRows()
}
const pendingId = ref(''),
  claimRequests = new Map<string, string>()
async function claim(row: StoreRow) {
  if (pendingId.value || row.claimBlockedReason) return
  const request = claimRequests.get(row.id) ?? randomId()
  claimRequests.set(row.id, request)
  pendingId.value = row.id
  try {
    await crmStoreApi.claim(row.id, row.revision, request)
    claimRequests.delete(row.id)
    toast.success('已认领，可在私海门店中查看')
    detailOpen.value = false
    await search()
  } catch (e) {
    toast.error(e, '请求失败，请稍后重试')
    await loadRows()
  } finally {
    pendingId.value = ''
  }
}
const selected = ref<StoreRow | null>(null),
  detailOpen = ref(false),
  detailLoading = ref(false),
  detailTab = ref('profile'),
  ownerships = ref<StoreOwnership[]>([]),
  events = ref<StoreEvent[]>([]),
  storeVisits = ref<StoreVisit[]>([])
const integrated = import.meta.env.VITE_CRM_STORE_DETAIL_ENABLED === 'true'
const sourcesEnabled = import.meta.env.VITE_CRM_STORE_SOURCES_ENABLED === 'true'
const profile = ref<StoreProfile>()
const sourceData = ref<StoreSources | null>(null)
const pilot = ref<Pilot>()
const canFindSource = computed(() => integrated && sourcesEnabled && effectiveView.value === 'ALL' &&
  !!auth.user && access.context?.mode === 'ACTIVE' && !!context.value?.areas.length &&
  ['crm:store:library-read','crm:store:source-read'].every(p => can(p) && access.can(p)))
watch([canFindSource, context, () => authorizationKey(auth.user, access.context)], async (_, __, cleanup) => {
  pilot.value = undefined
  if (!canFindSource.value) return
  let alive = true
  cleanup(() => { alive = false })
  try {
    const result = await sourceLinks.capabilities()
    if (alive && (result.linked || result.enabled)) pilot.value = result
  } catch { /* Older CRM versions have no pilot. Keep the existing library available. */ }
}, { flush: 'sync', immediate: true })
const sourceIds = computed(() => (sourceData.value?.items ?? [])
  .filter(item => item.status === 'ACTIVE' && item.sourceObjectId)
  .map(item => item.sourceObjectId))
const showLinkedOrders = computed(() => !!selected.value && !!auth.user && detailOpen.value &&
  access.context?.mode === 'ACTIVE' && access.can('order:register-orders:read') &&
  !!visiblePage(menu.getNavigation('SUPPLY_CHAIN'), 'supply.order.sales-orders', '/supply-chain/order/sales-orders'))
const historyTab = ref('visits')
const historyError = ref('')
const limited = computed(() => ['PUBLIC','COOPERATED'].includes(effectiveView.value))
const directoryPath = '/supply-chain/crm/people/directory'
const personLink = computed(() => !!profile.value && !!auth.user && !!contactView.value &&
  access.context?.mode === 'ACTIVE' && access.can(contactView.value === 'ALL' ? 'crm:store:library-read' : 'crm:pool:private-read') &&
  (contactView.value !== 'TEAM' || access.can('crm:pool:team-read')) &&
  access.can('crm:person:read') && !!visiblePage(menu.getNavigation('SUPPLY_CHAIN'), 'supply.crm.people.directory', directoryPath))
const identityLink = computed(() => profile.value?.wecomJump === true &&
  contactView.value === effectiveView.value && !!auth.user && access.context?.mode === 'ACTIVE' &&
  overviewMode(effectiveView.value, context.value, true,
    !!visiblePage(menu.getNavigation('SUPPLY_CHAIN'), 'supply.crm.people.wecom', wecomPath), access.can) === 'directory')
let detailRequest: AbortController | undefined
let historyRequest: AbortController | undefined
// 只复核当前门店的读取资格，不用后台响应覆盖正在编辑的表单。
let accessCheck: AbortController | undefined
function clearLocatedStore() {
  if (!locatedId.value) return
  locationRequest?.abort()
  currentStoreId.value = ''
  rows.value = []
  handoverRows.value = []
  mapFocusRow.value = null
  total.value = 0
}
async function checkDetailAccess() {
  const row = selected.value ?? (locatedId.value ? rows.value[0] : undefined)
  if (!integrated || !row || document.hidden || accessCheck) return
  const request = accessCheck = new AbortController()
  try {
    const current = await crmStoreApi.detail(row.id, effectiveView.value, request.signal)
    if (request.signal.aborted) return
    if (current.id === row.id && current.policyVersion === row.policyVersion &&
        current.recordStatus === row.recordStatus && current.currentOwnershipId === row.currentOwnershipId &&
        current.ownerEmployeeId === row.ownerEmployeeId) return
  } catch (e) {
    if (request.signal.aborted) return
    const status = (e as { response?: { status: number } }).response?.status
    if (!status || ![401, 403, 404, 409].includes(status)) {
      toast.warning('暂时无法核对门店权限，请检查网络后重试')
      return
    }
  } finally {
    if (accessCheck === request) accessCheck = undefined
  }
  clearLocatedStore()
  clearStoreDetail()
  toast.warning('门店状态或权限已变化，请重新打开')
}
watch(detailOpen, open => { if (!open) clearStoreDetail() }, { flush:'sync' })
watch(effectiveView, () => clearStoreDetail(), { flush: 'sync' })
let activePage = true
let resumeDetail = false
// 只记录主动关闭。切走页签、权限清理和请求取消不能改写用户正在前往的地址。
function setStoreDetailOpen(open: boolean) {
  const rememberClose = !open && detailOpen.value && activePage && locatedId.value &&
    locatedId.value === selected.value?.id && route.query.detail !== 'closed'
  detailOpen.value = open
  if (rememberClose) void router.replace({ path: route.path, query: { ...route.query, detail: 'closed' } })
}
function hidePage() {
  if (!activePage || !locationRequested.value) return clearStoreDetail()
  resumeDetail = detailOpen.value
  clearScope()
}
function restorePage(event: PageTransitionEvent) {
  if (event.persisted && activePage && locationRequested.value) void reload(resumeDetail)
}
onMounted(() => {
  window.addEventListener('focus', checkDetailAccess)
  document.addEventListener('visibilitychange', checkDetailAccess)
  window.addEventListener('pagehide', hidePage)
  window.addEventListener('pageshow', restorePage)
})
onBeforeUnmount(() => {
  window.removeEventListener('focus', checkDetailAccess)
  document.removeEventListener('visibilitychange', checkDetailAccess)
  window.removeEventListener('pagehide', hidePage)
  window.removeEventListener('pageshow', restorePage)
  locationRequest?.abort()
  clearStoreDetail()
})
async function jump(id: string, lease?: number) {
  const actor = auth.user, version = access.context?.version, view = contactView.value, store = selected.value?.id
  if (!actor || version == null || !view || !store || !profile.value || document.hidden ||
      !/^[1-9]\d{0,18}$/.test(id) || version !== profile.value.policyVersion) return
  // 仅跳转凭据短时有效，企微身份不得超过原有授权期限。
  const until = Math.min(Date.now() + 30000, lease ?? Infinity)
  const target = lease === undefined ? directoryPath : wecomPath
  if (lease === undefined) {
    if (!personLink.value) return
    setContactJump(actor, id, view, version, until)
  } else {
    if (!identityLink.value || view === 'TEAM' || !actor.tenantId ||
        !stageIdentity(actor, { tenant: actor.tenantId, version, view, store, identityId: id, until })) return
  }
  const state = { path: route.path, version, top: scrollTop, filters: { ...filters }, until }
  storeReturns.set(actor, state)
  setTimeout(() => { if (storeReturns.get(actor) === state) storeReturns.delete(actor) }, until-Date.now())
  try {
    const failure = await router.push({ path: target })
    if (!failure && router.currentRoute.value.path === target) return
  } catch { /* failed navigation must not leave a pending jump */ }
  discardIdentity(actor)
  takeContactJump(actor)
  storeReturns.delete(actor)
  toast.warning('目标页面暂不可用')
}
type StoreSnapshot = { store: StoreRow; profile?: StoreProfile }
async function readStore(id: string, view: StoreView, signal: AbortSignal): Promise<StoreSnapshot> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const store = integrated ? await crmStoreApi.detail(id, view, signal) : await crmStoreApi.detail(id, view)
    signal.throwIfAborted()
    if (store.id !== id) throw new Error('门店已变化')
    if (!integrated || store.masterRevision === undefined || store.summaryRevision === undefined ||
        store.currentOwnershipId === undefined || store.ownershipRevision === undefined) return { store }
    if (!compatible(store, access.context?.version) || !auth.user || access.context?.mode !== 'ACTIVE') continue
    const extra = await crmStoreApi.profile(id, view, signal)
    signal.throwIfAborted()
    if (sameSnapshot(store, extra, view, access.context?.version)) return { store, profile: extra }
  }
  throw new Error('门店资料已变化，请重新打开')
}
async function openDetail(row: StoreRow | string, snapshot?: StoreSnapshot) {
  const id = typeof row === 'string' ? row : row.id
  if (locatedId.value && locatedId.value !== id) return locateById(id)
  clearStoreDetail()
  const generation = ++detailGeneration, view = effectiveView.value
  const request = detailRequest = new AbortController()
  const alive = () => generation === detailGeneration && !request.signal.aborted
  detailOpen.value = true
  detailLoading.value = true
  detailTab.value = 'profile'
  historyTab.value = 'visits'
  try {
    const result = snapshot ?? await readStore(id, view, request.signal)
    if (!alive()) return
    selected.value = result.store
    profile.value = result.profile
    currentStoreId.value = id
    if (locatedId.value === id && !snapshot) {
      rows.value = [result.store]
      total.value = 1
      mapFocusRow.value = result.store
    }
    if (result.profile && sourcesEnabled && ['crm:store:library-read','crm:store:source-read']
        .every(action => can(action) && access.can(action))) {
      try {
        const data = await crmStoreApi.sources(id, request.signal, view)
        if (alive() && data.storeId === id && ['CONNECTED','NOT_CONNECTED','CONFIRMED_EMPTY'].includes(data.status)) {
          sourceData.value = data
        }
      } catch (e) {
        if (alive() && (e as { response?: {status: number} }).response?.status !== 403) toast.warning('来源信息读取失败')
      }
    }
  } catch (e) {
    if (alive()) {
      if (locatedId.value === id) clearLocatedStore()
      clearStoreDetail()
      toast.error(e, '门店详情不可用，请刷新后重试')
    }
  } finally {
    if (generation === detailGeneration) detailLoading.value = false
  }
}
const activeHistory = computed(() => detailTab.value === 'history' ? historyTab.value : detailTab.value)
async function loadHistory() {
  historyRequest?.abort()
  const row = selected.value, tab = activeHistory.value, generation = detailGeneration
  historyError.value = ''
  storeVisits.value = []
  ownerships.value = []
  events.value = []
  detailLoading.value = false
  if (!row || !can('crm:store:history-read') || !['visits','ownership','audit'].includes(tab)) return
  const request = historyRequest = new AbortController()
  const live = () => generation === detailGeneration && !request.signal.aborted
  const args: [string, StoreView, AbortSignal?] = [row.id, effectiveView.value]
  if (integrated) args.push(request.signal)
  detailLoading.value = true
  try {
    if (tab === 'visits') {
      const result = await crmStoreApi.visits(...args)
      if (live()) storeVisits.value = result
    } else if (tab === 'ownership') {
      const result = await crmStoreApi.ownerships(...args)
      if (live()) ownerships.value = result
    } else {
      const result = await crmStoreApi.events(...args)
      if (live()) events.value = result
    }
  } catch (e) {
    if (!live()) return
    if ([401,403,409].includes((e as {response?: {status: number}}).response?.status ?? 0)) clearStoreDetail()
    else historyError.value = '经营记录读取失败，请重试'
    toast.error(e, '记录暂不可用')
  } finally {
    if (live()) detailLoading.value = false
  }
}
const invalidatingVisit = ref('')
async function invalidateVisit(visit: StoreVisit) {
  const row = selected.value
  if (!row || limited.value || !visit.id || visit.revision == null || invalidatingVisit.value || !can('crm:store:visit-review')) return
  invalidatingVisit.value = visit.id
  try {
    await feedbackDialog.prompt('该拜访将不再计入有效次数，销售可对此申诉。', '标记拜访无效', {
      inputType: 'textarea', inputPlaceholder: '请填写无效原因',
      confirmButtonText: '标记无效', cancelButtonText: '取消',
      inputValidator: value => (!!value?.trim() && value.trim().length <= 1000) || '请填写1000字以内的无效原因',
      beforeClose: async (action, instance, done) => {
        if (instance.confirmButtonLoading) return
        if (action !== 'confirm') { done(); return }
        instance.confirmButtonLoading = true
        try {
          await crmStoreApi.invalidateVisit(row.id, visit, instance.inputValue.trim())
          done()
        } catch (error) { toast.error(error, '请求失败，请稍后重试') }
        finally { instance.confirmButtonLoading = false }
      },
    })
    toast.success('已标记为无效')
    if (integrated) {
      await loadRows()
      if (selected.value === row) await openDetail(row)
      return
    }
    await Promise.all([loadHistory(), loadRows()])
    const detail = await crmStoreApi.detail(row.id, effectiveView.value)
    if (selected.value?.id === row.id) selected.value = detail
  } catch (error) {
    toast.error(error, '请求失败，请稍后重试')
  } finally { invalidatingVisit.value = '' }
}

async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success('已复制')
  } catch {
    toast.warning('复制失败，请手动选择复制')
  }
}
const offersOpen = ref(false)
const offers = ref<TransferOffer[]>([])
async function showOffers() {
  const active = context.value
  const result = await crmStoreApi.offers()
  if (!active || active !== context.value) return
  offers.value = result
  offersOpen.value = true
}
async function acceptTransfer(item: TransferOffer) {
  await crmStoreApi.accept(item)
  toast.success('已接收，可在私海门店中查看')
  await showOffers()
  await search()
}
async function offerTransfer(row: StoreRow) {
  const answer = await feedbackDialog.prompt(
    '对方在「待我接收」确认后生效。重新指定会替换原交接，留空提交可撤回。', '交接给同事',
    { inputPlaceholder: '请输入接收人的员工编码', confirmButtonText: '确认', cancelButtonText: '取消' },
  ).catch(() => null)
  if (!answer) return
  const target = answer.value?.trim() || null
  await crmStoreApi.offer(row,target)
  toast.success(target ? '交接已发起，等待同事接收' : '已撤回交接')
  detailOpen.value = false
  await search()
}
const handoverRows = ref<StoreRow[]>([])
const handingOver = ref(false)
const canHandover = computed(() => effectiveView.value === 'TEAM' && displayMode.value === 'list'
  && can('crm:pool:team-read') && can('crm:store:manage'))
function setHandoverRows(items: StoreRow[]) {
  handoverRows.value = items
}
async function handover() {
  if (handingOver.value || !canHandover.value || !handoverRows.value.length) return
  const items = handoverRows.value.slice()
  const answer = await feedbackDialog.prompt(
    `将 ${items.length} 家客户释放到公海，其他销售可认领。保留订单和拜访历史。`,
    '客户交接', { inputPlaceholder: '交接原因', confirmButtonText: '确认释放', cancelButtonText: '取消',
      inputValidator: (v) => (!!v?.trim() && v.trim().length <= 500) || '请填写500字以内的交接原因' },
  ).catch(() => null)
  if (!answer) return
  handingOver.value = true
  const failed: string[] = []
  try {
    for (const row of items) {
      try { await crmStoreApi.handover(row, answer.value.trim()) }
      catch { failed.push(row.name) }
    }
    if (failed.length) toast.warning(`已释放 ${items.length - failed.length} 家，${failed.length} 家未确认，请刷新核对（${failed.slice(0,3).join('、')}）`)
    else toast.success(`已释放 ${items.length} 家客户到公海`)
    await search()
  } finally { handingOver.value = false }
}
async function addAlias(row: StoreRow) {
  const answer = await feedbackDialog.prompt('销售可用别名搜索此门店，正式店名保持不变。','添加搜索别名',{
    inputValidator: (v) => (!!v?.trim() && v.trim().length <= 100) || '请填写100字以内的门店别名',
  }).catch(() => null)
  if (!answer) return
  await crmStoreApi.alias(row,answer.value.trim())
  toast.success('搜索别名已保存')
}
async function release(row: StoreRow) {
  try {
    const { value } = await feedbackDialog.prompt(
      '释放后门店进入公海，原归属人按认领时规则进入冷却期；拜访、成交和跟进历史保留。',
      '释放到公海',
      {
        inputPlaceholder: '请填写释放原因',
        confirmButtonText: '确认释放',
        cancelButtonText: '取消',
        inputValidator: (value) =>
          (!!value?.trim() && value.trim().length <= 500) || '请填写500字以内的释放原因',
      },
    )
    await crmStoreApi.release(row.id, row.revision, value)
    toast.success('已释放到公海，本人按原规则进入认领冷却期')
    detailOpen.value = false
    await search()
  } catch (e) {
    toast.error(e, '请求失败，请稍后重试')
  }
}
const leadPage = ref(1),
  leadPageSize = ref(20),
  leadTotal = ref(0)
const leadFilters = reactive({ keyword: '', status: '' })
const appliedLeadFilters = ref({ keyword: '', status: '' })
const leads = ref<StoreLead[]>([]),
  coverage = ref<StoreCoverage | null>(null)
function searchLeads() {
  leadPage.value = 1
  appliedLeadFilters.value = { ...leadFilters, keyword: leadFilters.keyword.trim() }
  return loadLeads()
}
function resetLeads() {
  Object.assign(leadFilters, { keyword: '', status: '' })
  return searchLeads()
}
const historyVersion = ref(0)
async function loadLeads() {
  const generation = ++loadGeneration
  if (reviewMode.value === 'history') {
    loading.value = false
    error.value = ''
    historyVersion.value++
    return
  }
  loading.value = true
  error.value = ''
  try {
    const result = await crmStoreApi.leads({
      review: reviewMode.value,
      page: leadPage.value,
      size: leadPageSize.value,
      keyword: appliedLeadFilters.value.keyword || undefined,
      status: reviewMode.value ? undefined : appliedLeadFilters.value.status || undefined,
    })
    if (!Array.isArray(result?.items))
      throw new Error('提报数据加载失败：接口版本不匹配，请更新 CRM 服务后重试')
    if (generation === loadGeneration) {
      leads.value = result.items
      leadTotal.value = result.total
      if (!result.items.length && result.total && leadPage.value > 1) {
        leadPage.value = Math.ceil(result.total / leadPageSize.value)
        await loadLeads()
      }
    }
  } catch (e) {
    if (generation === loadGeneration) error.value = message(e)
  } finally {
    if (generation === loadGeneration) loading.value = false
  }
}
const reviewing = ref<{ lead: StoreLead; readOnly?: boolean } | null>(null)
async function viewLead(lead: StoreLead) {
  reviewing.value = { lead, readOnly: true }
  if (!reviewMode.value && lead.reviewerUserId === 'STORE_AUTO_REVIEW' && lead.status === 'REJECTED') {
    try {
      const detail = await crmStoreApi.lead(lead.id)
      if (reviewing.value?.readOnly && reviewing.value.lead.id === lead.id) reviewing.value.lead = detail
    } catch { /* The list already contains the recorded decision. */ }
  }
}
function reviewLead(row: StoreLead) {
  if (can('crm:lead:review')) reviewing.value = { lead: row }
}
async function onStorefrontReviewRequested(lead: StoreLead) {
  if (reviewing.value?.lead.id === lead.id) reviewing.value.lead = lead
  await loadLeads()
}
async function onLeadReviewed() {
  reviewing.value = null
  toast.success('审核完成')
  await loadLeads()
}
const createOpen = ref(false),
  resubmitLead = ref<StoreLead | null>(null)
function closeIntake() {
  createOpen.value = false
  resubmitLead.value = null
}
function openResubmit(lead: StoreLead) {
  resubmitLead.value = lead
  createOpen.value = true
}
function openCreate() {
  if (!['PUBLIC', 'ALL'].includes(view.value) || !can('crm:lead:create')) return
  resubmitLead.value = null
  createOpen.value = true
}
async function onIntakeSaved() {
  if (view.value === 'LEADS') {
      if (initializeLeadTab || !can('crm:lead:review')) reviewMode.value = can('crm:lead:review')
      initializeLeadTab = false
      await loadLeads()
    }
  else await loadRows()
}
async function navigateStore(target: StoreView, id?: string) {
  createOpen.value = false
  resubmitLead.value = null
  const page = {
    PUBLIC: 'public',
    MINE: 'mine',
    TEAM: 'mine',
    COOPERATED: 'cooperated',
    ALL: 'library',
    LEADS: 'leads',
    COVERAGE: 'analysis',
  }[target]
  const path = `/supply-chain/crm/stores/${page}`
  if (route.path === path) {
    if (id) await locateById(id)
    return
  }
  await router.push({ path, query: id ? { storeId: id } : {} })
}
const statusEditing = ref<StoreRow | null>(null)
async function onStatusSaved() {
  const changed = statusEditing.value
  statusEditing.value = null
  toast.success('经营状态已更新，变更记录已保存')
  if (changed && detailOpen.value && selected.value?.id === changed.id) {
    if (view.value === 'MINE') detailOpen.value = false
    else await openDetail(changed)
  }
  await loadRows()
}
const editing = ref<StoreRow | null>(null)
const changingArchive = ref(false)
async function changeArchive(row: StoreRow | null, restore: boolean) {
  if (!row || changingArchive.value || !can('crm:store:manage') || !can('crm:store:archive')) return
  changingArchive.value = true
  const action = restore ? '恢复门店' : '删除门店'
  try {
    const { business } = await crmStoreApi.deletionImpact(row.id)
    if (!restore && business.length) {
      await feedbackDialog.alert(`「${row.name}」涉及${business.join('、')}，请先核对关联业务。`, '暂不能删除')
      return
    }
    const impact = restore ? '恢复后可在正常名录中查到。' : '未发现关联业务。删除后将从正常名录和销售作业入口移除，可在名录筛选「已删除」后恢复。'
    const { value } = await feedbackDialog.prompt(`「${row.name}」${impact}请填写原因。`, action, {
      inputType: 'textarea', inputValidator: (v: string) => (!!v?.trim() && v.trim().length <= 500) || '请填写 1 至 500 字原因',
      confirmButtonText: action,
    })
    await crmStoreApi.archive(row, restore, value.trim())
    editing.value = null
    detailOpen.value = false
    toast.success(restore ? '门店已恢复' : '门店已删除')
    await search()
  } catch (e) {
    toast.error(e, '请求失败，请稍后重试')
  } finally { changingArchive.value = false }
}
function openEdit(row: StoreRow) {
  if (view.value !== 'ALL' || !can('crm:store:manage')) return
  editing.value = { ...row }
}
async function onStoreSaved() {
  const row = editing.value
  editing.value = null
  if (row && detailOpen.value && selected.value?.id === row.id) await openDetail(row)
  await loadRows()
}
let initializeLeadTab = true
watch(displayMode, (mode) => {
  if (mode === 'list' && context.value && isList.value) void loadRows()
})
function clearScope() {
  loadGeneration++
  locationRequest?.abort()
  currentStoreId.value = ''
  clearStoreDetail()
  context.value = null
  mapQuery.value = mapFocusRow.value = null
  loading.value = false
  rows.value = []
  leads.value = []
  coverage.value = null
  total.value = 0
  offersOpen.value = false
  offers.value = []
  editing.value = statusEditing.value = reviewing.value = null
  poolPolicyOpen.value = createOpen.value = false
  handoverRows.value = []
}
onDeactivated(() => {
  activePage = false
  resumeDetail = detailOpen.value
  clearScope()
})
watch(() => authorizationKey(auth.user, access.context), () => {
  if (auth.user) {
    discardIdentity(auth.user)
    takeContactJump(auth.user)
  }
  clearScope()
  for (const key of Object.keys(filters)) filters[key as keyof typeof filters] = ''
  if (auth.user) storeReturns.delete(auth.user)
  error.value = '授权已变化，请刷新后重新查看'
}, { flush: 'sync' })
onActivated(() => {
  // 认领、释放及权限维护可能发生在其他页签，重新打开时刷新并保留当前筛选。
  if (activePage) return
  activePage = true
  void reload(resumeDetail)
})
watch(
  [() => route.path, () => route.query.team, () => route.query.storeId, () => route.query.detail],
  (_, previous) => {
    if (!route.path.startsWith('/supply-chain/crm/stores/')) {
      clearScope()
      return
    }
    const sameScope = previous?.[0] === route.path && previous[1] === route.query.team
    const sameStore = sameScope && !!locatedId.value && previous[2] === locatedId.value
    resumeDetail = !!locatedId.value && route.query.detail !== 'closed'
    if (sameStore && !resumeDetail) {
      detailOpen.value = false
      return
    }
    createOpen.value = false
    resubmitLead.value = null
    statusEditing.value = null
    reviewing.value = null
    team.value = view.value==='MINE' && route.query.team==='1'
    if (previous?.[0] === route.path &&
        ((view.value === 'MINE' && previous[1] !== route.query.team) || previous[2] !== route.query.storeId || sameStore)) {
      if (activePage) void reload(resumeDetail)
      return
    }
    columns.value = [...defaultColumns.value]
    initializeLeadTab = true
    Object.keys(filters).forEach((key) => {
      filters[key as keyof typeof filters] = ''
    })
    if (activePage) void reload(resumeDetail)
  },
  { immediate: true },
)
</script>

<style scoped lang="scss">
@use '@/assets/styles/variables' as *;
.name-tags {
  margin-top: 8px;
}
.ownership-work {
  padding: 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  margin: 16px 0;
  p {
    color: $color-text-secondary;
    font-size: 13px;
    line-height: 1.6;
    margin: 10px 0 0;
  }
  dl {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin: 16px 0 0;
  }
  dt {
    color: $color-text-secondary;
    font-size: 12px;
  }
  dd {
    margin: 4px 0 0;
    font-size: 13px;
  }
  .work-entry-note {
    padding-top: 12px;
    border-top: 1px solid var(--el-border-color-lighter);
  }
}
.ownership-work-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 14px;
}
.store-workspace {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  min-width: 0;
  gap: 12px;
  color: $color-text-primary;
}
.store-heading,
.store-heading-title,
.heading-actions,
.row-actions,
.table-footer,
.detail-tags,
.drawer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.store-heading {
  flex: none;
  justify-content: space-between;
  flex-wrap: wrap;
}
.store-heading-title,
.heading-actions {
  flex-wrap: wrap;
}
.heading-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.heading-actions :deep(.el-radio-button__inner) {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.store-heading h1 {
  font-size: var(--app-font-size-heading);
  line-height: 32px;
  margin: 0;
  font-weight: 600;
}
.scope-label {
  display: flex;
  align-items: center;
  gap: 4px;
  color: $color-text-secondary;
  font-size: var(--app-font-size-base);
}
.scope-label .el-icon {
  color: $color-primary;
}
.page-alert {
  flex: none;
}
.store-filters {
  flex: none;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  overflow: visible;
}
.store-filters :deep(.el-card__body) {
  padding: 0;
}
.store-filters :deep(.order-register-filter__fields) {
  gap: 8px;
  max-height: 35dvh;
  overflow-y: auto;
}
.store-filters :deep(.order-register-filter__fields.is-collapsed) {
  max-height: var(--order-filter-row-height, 34px);
  overflow: hidden;
}
.store-filters :deep(.order-register-filter__actions .el-button + .el-button) {
  margin-left: 0;
}
.store-filters .el-select,
.store-filters .el-cascader {
  flex: 0 1 150px;
  width: 150px;
  min-width: 0;
  max-width: 100%;
}
.store-filters .keyword-input {
  flex: 0 1 260px;
  width: 260px;
  min-width: 0;
  max-width: 100%;
}
.column-options {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}
.store-table-surface,
.coverage-surface {
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  overflow: hidden;
  min-width: 0;
  min-height: 0;
  flex: 1;
}
.store-table-surface {
  display: flex;
  flex-direction: column;
}
.store-table-viewport {
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.store-table {
  --el-table-header-bg-color: #f3f6fb;
  --el-table-border-color: #e8edf5;
  --el-table-row-hover-bg-color: #f4f8ff;
  font-size: var(--app-font-size-base);
}
.store-table :deep(th.el-table__cell) {
  height: var(--app-table-row-height);
  color: var(--app-table-header-color);
  font-weight: 600;
}
.store-table :deep(td.el-table__cell) {
  padding: 8px 0;
  height: var(--app-table-row-height);
}
.store-name[aria-current="true"] {
  color: $color-primary;
}
.store-table :deep(.cell) {
  padding-left: 14px;
  padding-right: 14px;
}
.store-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-width: 0;
}
.source-details { margin-inline-start: 10px; }
.store-identity { display: flex; align-items: center; gap: 6px; }
.store-name {
  display: block;
  width: 100%;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.5;
  padding: 0;
  border: 0;
  background: none;
  color: var(--app-text-primary);
  cursor: pointer;
  font: inherit;
  font-size: var(--app-font-size-base);
  font-weight: 600;
  text-align: left;
}
.store-name:hover {
  color: #2563eb;
}
.store-name:focus-visible,
.store-address:focus-visible {
  outline: 2px solid #2563eb;
  outline-offset: 3px;
}
.store-tags .el-tag--success {
  --el-tag-bg-color: #ddf7e9;
  --el-tag-text-color: #168052;
}
.store-tags .el-tag {
  flex: none;
  white-space: nowrap;
  border: 0;
  border-radius: 4px;
}
.store-address {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 0;
  color: var(--app-text-regular);
  font-size: var(--app-font-size-base);
  text-decoration: none;
  line-height: 20px;
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
}
button.store-address {
  cursor: pointer;
}
.store-address .el-icon {
  flex: none;
  margin-top: 2px;
  font-size: 18px;
  color: var(--el-color-primary);
}
.store-address span {
  overflow-wrap: anywhere;
}
.store-address.is-unlocated .el-icon {
  color: var(--app-text-secondary);
}
.store-address small {
  display: block;
  font: inherit;
  color: var(--app-text-secondary);
}
.poi-code {
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  color: var(--app-text-regular);
  cursor: pointer;
  font-variant-numeric: tabular-nums;
}
.poi-code:hover {
  color: var(--el-color-primary);
}
.poi-code:focus-visible,
.claim-action:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.cell-missing {
  color: var(--app-text-secondary);
}
.reset-columns {
  margin-top: 8px;
}
.column-options {
  max-height: min(58vh, 480px);
  overflow-y: auto;
}
.store-tags :deep(.el-tag--info) {
  --el-tag-text-color: var(--app-text-secondary);
}

button.store-address:hover {
  color: #2563eb;
}
.secondary-line {
  display: block;
  font-size: var(--app-font-size-base);
  line-height: 22px;
}
.secondary-line {
  color: var(--app-text-secondary);
}
.urgent {
  color: #b45309;
}
.row-actions {
  gap: 4px;
}
.row-actions .el-button + .el-button {
  margin-left: 6px;
}
.table-footer {
  flex: none;
  padding: 8px 12px;
  min-height: 48px;
  border-top: 1px solid $color-border-base;
}
.table-footer .el-pagination {
  flex: 1;
  min-width: 0;
  gap: 8px;
  font-variant-numeric: tabular-nums;
}
.table-footer :deep(.el-pagination__sizes),
.table-footer :deep(.btn-prev) {
  margin-left: 0;
}
.page-position {
  min-width: 44px;
  text-align: center;
  color: $color-text-regular;
  font-size: var(--app-font-size-base);
}
.muted {
  color: #64748b;
  font-size: var(--app-font-size-base);
}
.lead-filters {
  padding: 0 12px 12px;
  flex: none;
}
.lead-toolbar {
  display: flex;
  gap: 16px;
  align-items: center;
  padding: 12px;
  flex: none;
  flex-wrap: wrap;
}
.coverage-surface {
  overflow: auto;
  padding: 16px;
}
.detail-tags {
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.map-link {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #2563eb;
  border: 0;
  background: none;
  cursor: pointer;
  padding: 0;
  font: inherit;
}
.store-detail pre {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: var(--app-font-size-base);
  background: #f8fafc;
  padding: 12px;
}
.drawer-actions {
  justify-content: flex-end;
}
@media (max-width: 600px) {
  .store-workspace {
    gap: 8px;
  }
  .store-heading {
    gap: 8px;
  }
  .store-heading-title {
    width: 100%;
  }
  .heading-actions {
    gap: 6px;
  }
  .heading-actions :deep(.el-button) {
    padding-inline: 10px;
  }
  .column-settings-label {
    display: none;
  }
  .heading-actions :deep(.el-button[aria-label='列设置'] > span) {
    display: none;
  }
  .store-filters :deep(.order-register-filter__line) {
    gap: 8px;
  }
  .store-filters :deep(.order-register-filter__actions) {
    gap: 4px;
  }
  .store-filters :deep(.order-register-filter__actions .el-button) {
    padding-inline: 8px;
  }
  .table-footer {
    padding: 8px;
  }
  .table-footer .el-pagination {
    gap: 4px;
    flex-wrap: wrap;
  }
  .table-footer :deep(.el-pagination__sizes .el-select) {
    width: 100px;
  }
}
</style>
