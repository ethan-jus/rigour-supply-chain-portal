<template>
  <RegionalContacts v-if="section === 'overview' && route.query.panel === 'regional-contacts'" />
  <el-alert v-else-if="filterError" type="error" :closable="false">
    {{ filterError }} <el-button link @click="scope.load">重试</el-button>
  </el-alert>
  <div v-else-if="!directory" class="bi-boot-skeleton" role="status" aria-label="正在读取部门范围">
    <div class="bi-boot-hero">
      <div class="sk-line sk-title" />
      <div class="sk-kpis">
        <div v-for="i in 5" :key="i" class="sk-kpi" />
      </div>
    </div>
    <div class="bi-boot-body">
      <div class="sk-card sk-chart" />
      <div class="sk-card sk-goals" />
    </div>
  </div>
  <BiSalesMeetingPresentation
    v-else-if="section === 'sales'"
    :key="route.fullPath"
    embedded
    :query="query"
    :scope-label="scopeLabel"
  />
  <BiMeetingPresentation
    v-else
    :key="route.fullPath"
    embedded
    :initial-city="section === 'city-operating'"
    :initial-page="initialPage"
    :query="query"
    :scope-label="scopeLabel"
    @overview="navigate('overview', $event)"
    @city="navigate('city-operating', $event)"
    @report="openSection"
  />
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { SupplyDashboardQuery } from '@/api/core/bi'
import { businessDate } from '@/utils/business-date'
import BiMeetingPresentation from './components/BiMeetingPresentation.vue'
import BiSalesMeetingPresentation from './components/BiSalesMeetingPresentation.vue'

import { provideDashboardFilters } from './department-filters'
const RegionalContacts = defineAsyncComponent(() => import('./components/RegionalContacts.vue'))
const scope = provideDashboardFilters()
const { options: directory, error: filterError } = scope
const route = useRoute()
const router = useRouter()
const section = computed(() => route.meta.dashboardSection)
const query = computed<SupplyDashboardQuery>(() => {
  const filters: SupplyDashboardQuery = {}
  for (const key of [
    'from',
    'to',
    'customerRegionCode',
    'regionCode',
    'ownerStaffCode',
    'customerTypeCode',
    'productCategoryId',
    'sourceSystemCode',
  ] as const) {
    const value = route.query[key]
    if (typeof value === 'string' && value) filters[key] = value
  }
  filters.regionCode = scope.department.value || undefined
  return filters
})
const scopeLabel = computed(() =>
  query.value.regionCode ? '当前授权范围 · 已筛选部门' : '当前授权范围',
)
const initialPage = computed(() => {
  const page = Number(route.query.page)
  return Number.isInteger(page) && page >= 0 && page <= 4 ? page : 0
})
function navigate(target: 'overview' | 'city-operating', filters: SupplyDashboardQuery, page = 0) {
  void router.push({
    path: target === 'overview' ? '/supply-chain/bi' : '/supply-chain/bi/city-operating',
    query: {
      ...filters,
      from: filters.from ? businessDate(filters.from) : undefined,
      to: filters.to ? businessDate(filters.to) : undefined,
      page: page || undefined,
    },
  })
}
function openSection(page: number, filters: SupplyDashboardQuery) {
  navigate('overview', filters, page)
}
</script>

<style scoped lang="scss">
.bi-boot-skeleton {
  min-height: 100%;
  background: #f1f5f9;
  padding: 20px 24px;
}
.bi-boot-hero {
  margin-bottom: 16px;
  padding: 22px 24px;
  border-radius: 14px;
  background: linear-gradient(135deg, #0f172a 0%, #172554 100%);
}
.sk-line {
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.12);
}
.sk-title {
  width: 180px;
  height: 24px;
  margin-bottom: 18px;
}
.sk-kpis {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
}
.sk-kpi {
  height: 86px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
}
.bi-boot-body {
  display: grid;
  grid-template-columns: 1.55fr 1fr;
  gap: 16px;
}
.sk-card {
  height: 360px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
}
</style>
