import type { AxiosRequestConfig } from 'axios'
import { apiClient } from './client'

export interface SupplyDashboardQuery {
  from?: string
  to?: string
  /** Operating department code, including descendants. */
  regionCode?: string
  customerRegionCode?: string
  ownerStaffCode?: string
  customerTypeCode?: string
  productCategoryId?: string | number
  sourceSystemCode?: string
}

export interface SupplyDashboardMetricCard {
  metricCode: string
  metricName: string
  value: number
  unit: string
  previousValue: number | null
  changeRate: number | null
  description: string | null
}

export interface SupplyDashboardTrendPoint {
  metricCode: string
  period: string
  value: number
  secondaryValue: number
}

export interface SupplyDashboardRankingItem {
  rankType: string
  dimensionCode: string
  dimensionName: string
  regionCode: string | null
  regionName: string | null
  /** HR 员工当前归属；不参与订单城市筛选。 */
  currentRegionName?: string | null
  /** 所选期间及筛选范围内的订单城市。 */
  orderRegionNames?: string[]
  salesAmount: number
  paidAmount: number
  unpaidAmount: number
  orderCount: number
  customerCount: number
  rate: number
}

export interface SupplyDashboardSalesMonthlyPerformance {
  period: string
  ownerStaffCode: string
  ownerStaffName: string
  regionCode: string | null
  regionName: string | null
  salesAmount: number
  paidAmount: number
  unpaidAmount: number
  orderCount: number
  customerCount: number
  rate: number
}

export interface SupplyDashboardPaymentAgingBucket {
  bucketCode: string
  bucketName: string
  orderCount: number
  customerCount: number
  unpaidAmount: number
}

export interface SupplyDashboardCityCostItem {
  regionCode: string
  regionName: string | null
  costAmount: number
  budgetAmount: number
  varianceAmount: number
  salesAmount: number
  costRate: number
  recordCount: number
  latestCostTime: string | null
}

export interface SupplyDashboardProductSalesItem {
  rankType: string
  dimensionCode: string
  dimensionName: string
  categoryCode: string
  categoryName: string
  salesQuantity: number
  salesAmount: number
  discountAmount: number
  refundAmount: number
  salesNetAmount: number
  estimatedCostAmount: number
  estimatedGrossProfit: number
  estimatedGrossProfitRate: number
  costCoverageRate: number
  orderCount: number
  customerCount: number
}

export interface SupplyDashboardCustomerSegmentItem {
  segmentCode: string
  segmentName: string
  customerCount: number
  salesAmount: number
  paidAmount: number
  unpaidAmount: number
  averageActivityScore: number
  churnRiskCustomerCount: number
}

export interface SupplyDashboardCustomerActivityItem {
  customerCode: string
  customerName: string
  regionCode: string | null
  regionName: string | null
  ownerStaffCode: string | null
  ownerStaffName: string | null
  customerTypeCode: string | null
  customerTypeName: string | null
  segmentCode: string
  segmentName: string
  salesAmount: number
  paidAmount: number
  unpaidAmount: number
  orderCount: number
  paymentCount: number
  lastOrderTime: string | null
  lastPaymentTime: string | null
  inactiveDays: number
  activityScore: number
  churnRiskLevel: string
}

export interface SupplyDashboardTargetCompletionItem {
  dimensionType: string
  dimensionCode: string
  dimensionName: string
  metricCode: string
  metricName: string
  targetValue: number
  actualValue: number | null
  achievementRate: number | null
  configuredMonthCount?: number | null
  periodMonthCount?: number | null
}

export interface SupplyDashboardInventoryItemSummary {
  categoryCode: string
  categoryName: string
  unitCode: string
  procurementQuantity: number
  shippedQuantity: number
  remainingQuantity: number
  inactiveRemainingQuantity: number
}

export interface SupplyDashboardInventoryReplenishmentItem {
  categoryCode: string
  categoryName: string
  productCode: string
  productName: string
  unitCode: string
  salesQuantity: number
  dailySalesQuantity: number
  availableQuantity: number
  inTransitQuantity: number
  coverageDays: number
  suggestedProcurementQuantity: number
  riskLevel: string
  inventoryStatus: string
}

export interface SupplyDashboardRiskItem {
  riskType: string
  riskLevel: string
  dimensionCode: string
  dimensionName: string
  description: string
  primaryValue: number
  secondaryValue: number
  observedAt: string | null
}

export interface SupplyDashboardDataFreshness {
  sourceCode: string
  sourceName: string
  latestUpdatedTime: string | null
  status: string
  description: string | null
}

export interface SupplyDashboardMetricDefinition {
  metricCode: string
  metricName: string
  formula: string
  source: string
  owner: string
  version: string
  exclusionRule: string
  updatedAt: string
  dataCutoffTime: string | null
}

export interface SupplyDashboardRolePerspective {
  roleCode: string
  roleName: string
  primaryMetricCodes: string[]
  primarySectionCodes: string[]
  description: string
}

export interface SupplyDashboardOverview {
  from: string
  to: string
  generatedAt: string
  metrics: SupplyDashboardMetricCard[]
  salesTrend: SupplyDashboardTrendPoint[]
  collectionTrend: SupplyDashboardTrendPoint[]
  cityCostTrend: SupplyDashboardTrendPoint[]
  citySalesRanking: SupplyDashboardRankingItem[]
  salesRanking: SupplyDashboardRankingItem[]
  salesMonthlyPerformance: SupplyDashboardSalesMonthlyPerformance[]
  cityCollectionRateRanking: SupplyDashboardRankingItem[]
  sourceSystemBreakdown: SupplyDashboardRankingItem[]
  productSalesRanking: SupplyDashboardProductSalesItem[]
  skuSalesRanking: SupplyDashboardProductSalesItem[]
  categorySalesRanking: SupplyDashboardProductSalesItem[]
  brandSalesRanking: SupplyDashboardProductSalesItem[]
  paymentRiskCityRanking: SupplyDashboardRankingItem[]
  paymentRiskSalesRanking: SupplyDashboardRankingItem[]
  paymentAgingBuckets: SupplyDashboardPaymentAgingBucket[]
  cityTargetCompletions: SupplyDashboardTargetCompletionItem[]
  salesTargetCompletions: SupplyDashboardTargetCompletionItem[]
  customerSegments: SupplyDashboardCustomerSegmentItem[]
  customerActivityRanking: SupplyDashboardCustomerActivityItem[]
  customerChurnRiskRanking: SupplyDashboardCustomerActivityItem[]
  inventoryItemSummary: SupplyDashboardInventoryItemSummary[]
  inventoryReplenishment: SupplyDashboardInventoryReplenishmentItem[]
  cityCostRanking: SupplyDashboardCityCostItem[]
  risks: SupplyDashboardRiskItem[]
  freshness: SupplyDashboardDataFreshness[]
  rolePerspectives: SupplyDashboardRolePerspective[]
  definitions: SupplyDashboardMetricDefinition[]
  operatingDetails?: {
    cityReceipts: {
      regionCode: string
      regionName: string | null
      receiptAmount: number
    }[]
    customerRetention: SupplyDashboardOperatingAnalysis['customerRetention']
    cityMonthlyGoals: SupplyDashboardOperatingAnalysis['cityMonthlyGoals']
  } | null
}

export interface SupplyDashboardRefreshRun {
  id: number | null
  jobCode: string
  tenantId: string
  statusCode: string
  startedTime: string
  completedTime: string | null
  watermarkTime: string | null
  pulledCount: number
  upsertedCount: number
  skippedCount: number
  failureReason: string | null
}

export type SupplyDashboardRefreshSourceCode =
  | 'CRM_CUSTOMER'
  | 'ORDER_SALES_ORDER'
  | 'ORDER_SALES_ORDER_LINE'
  | 'ERP_PRODUCT'
  | 'ORDER_PAYMENT_RECORD'
  | 'ERP_STOCK_BALANCE'
  | 'ERP_INVENTORY_OPERATION'
  | 'BI_RECONCILIATION_CURRENT'
  | 'HR_EMPLOYEE'
  | 'SALES_SUBMITTED_VISIT'

export interface SupplyDashboardRefreshCommand {
  sourceCodes?: SupplyDashboardRefreshSourceCode[]
  fullRefresh?: boolean
}

export interface SupplyDashboardDataTrustSource {
  sourceCode: string
  sourceName: string
  checkpointWatermarkTime: string | null
  lastSuccessTime: string | null
  checkpointStatus: string
  lastRunId: number | null
  lastRunStatus: string | null
  lastRunStartedTime: string | null
  lastRunCompletedTime: string | null
  pulledCount: number
  upsertedCount: number
  skippedCount: number
  delayMinutes: number
  delayLevel: string
  failureReason: string | null
  description: string
}

export interface SupplyDashboardDataTrust {
  generatedAt: string
  overallStatus: string
  overallDescription: string
  latestRefreshRun: SupplyDashboardRefreshRun | null
  sources: SupplyDashboardDataTrustSource[]
}

export interface DashboardFilterNode { code: string; name: string; parentCode: string | null }
export interface DepartmentDashboardFilters {
  departments: DashboardFilterNode[]
  customerRegions: DashboardFilterNode[]
  defaultDepartmentCode: string | null
}
export const getDepartmentDashboardFilters = () =>
  apiClient.get<DepartmentDashboardFilters>('/analytics/supply/dashboard/department-filters', { stayOnUnauthorized: true })

export interface SupplyDashboardFilterOption {
  optionType: string
  optionValue: string
  optionLabel: string
  usageCount: number
  parentOptionValue?: string | null
  categoryLevel?: number | null
  ordinal?: number | null
}

export interface SupplyDashboardFilterOptions {
  regions: SupplyDashboardFilterOption[]
  salesOwners: SupplyDashboardFilterOption[]
  customerTypes: SupplyDashboardFilterOption[]
  productCategories: SupplyDashboardFilterOption[]
  sourceSystems: SupplyDashboardFilterOption[]
}

const SUPPLY_DASHBOARD_PATH = '/analytics/supply/dashboard/overview'
export interface SupplyDashboardOperatingAnalysis {
  from: string
  to: string
  generatedAt: string
  previousFrom: string
  previousTo: string
  previousSalesRanking: SupplyDashboardRankingItem[]
  cityProducts: {
    regionCode: string | null
    regionName: string | null
    categoryCode: string
    categoryName: string
    salesAmount: number
    orderCount: number
    customerCount: number
  }[]
  cityCustomers: {
    regionCode: string | null
    regionName: string | null
    orderingCustomerCount: number
    repeatCustomerCount: number
  }[]
  /** Payment-date totals; includes receipts for orders from earlier months. */
  cityReceipts?: {
    regionCode: string
    regionName: string | null
    receiptAmount: number
    paymentCount: number
    customerCount: number
  }[]
  /** Current-period buyers with a valid order before the period started. */
  customerRetention?: {
    orderingCustomerCount: number
    returningCustomerCount: number
    newCustomerCount?: number | null
    annualReturningCustomerCount?: number | null
  } | null
  cityMonthlyGoals?: {
    regionCode: string
    regionName: string
    month: number
    salesTarget: number
    receiptTarget: number
    contactedStoreTarget: number
    orderedStoreTarget: number
    yangzhangguiSalesTarget: number
    configuredCount: number
  }[]
  /** Scoped HR roster, including current city staff with zero performance. */
  salesPeople?: {
    ownerStaffCode: string
    ownerStaffName: string
    employmentStatus: string | null
  }[]
  salesReceipts: {
    ownerStaffCode: string
    ownerStaffName: string
    paidAmount: number
    paymentCount: number
    customerCount: number
  }[]
}

export const getSupplyDashboardOperatingAnalysis = (
  params: SupplyDashboardQuery,
  feedback: Pick<AxiosRequestConfig, 'errorFeedback' | 'cacheBypass' | 'signal'> = {},
  cityBoard = false,
) =>
  apiClient.get<SupplyDashboardOperatingAnalysis>(
    '/analytics/supply/dashboard/operating-analysis',
    { params: cityBoard ? { ...params, cityBoard } : params, ...options, ...feedback },
  )
const SUPPLY_DASHBOARD_REFRESH_PATH = '/analytics/supply/dashboard/refresh-runs'
const SUPPLY_DASHBOARD_TRUST_PATH = '/analytics/supply/dashboard/trust'
const SUPPLY_DASHBOARD_FILTER_OPTIONS_PATH = '/analytics/supply/dashboard/filter-options'
const options = { stayOnUnauthorized: true }

export const getSupplyDashboardOverview = (
  params: SupplyDashboardQuery,
  feedback: Pick<AxiosRequestConfig, 'errorFeedback' | 'cacheBypass' | 'signal'> = {},
  projection?: 'OPERATING' | 'OPERATING_COMPARISON' | 'SALES' | 'SALES_COMPARISON' | 'CITY' | 'CITY_COMPARISON',
) =>
  apiClient.get<SupplyDashboardOverview>(SUPPLY_DASHBOARD_PATH, {
    params: projection ? { ...params, projection } : params,
    ...options,
    ...feedback,
  })

export type OverviewRankingKind = 'PRODUCT' | 'CATEGORY'

export const getOperatingOverviewRanking = (
  params: SupplyDashboardQuery,
  kind: OverviewRankingKind,
  feedback: Pick<AxiosRequestConfig, 'errorFeedback' | 'cacheBypass' | 'signal'> = {},
) =>
  apiClient.get<SupplyDashboardProductSalesItem[]>(`${SUPPLY_DASHBOARD_PATH}/ranking`, {
    params: { ...params, kind },
    ...options,
    ...feedback,
  })

export const createSupplyDashboardRefreshRun = (command: SupplyDashboardRefreshCommand = {}) =>
  apiClient.post<SupplyDashboardRefreshRun>(SUPPLY_DASHBOARD_REFRESH_PATH, command, { ...options, errorFeedback: 'inline' })

export const getSupplyDashboardDataTrust = (feedback: Pick<AxiosRequestConfig, 'signal'> = {}) =>
  apiClient.get<SupplyDashboardDataTrust>(SUPPLY_DASHBOARD_TRUST_PATH, { ...options, ...feedback })

export const getSupplyDashboardFilterOptions = () =>
  apiClient.get<SupplyDashboardFilterOptions>(SUPPLY_DASHBOARD_FILTER_OPTIONS_PATH, options)

export interface SupplyReceiptDetailRow {
  id: string
  paymentNo: string | null
  orderNo: string | null
  customerName: string | null
  regionName: string | null
  ownerStaffName: string | null
  occurredAt: string | null
  orderAmount: number | null
  paidAmount: number
  unpaidAmount: number | null
}
export interface SupplyReceiptDetails {
  total: number
  amount: number
  items: SupplyReceiptDetailRow[]
}
export const getSupplyReceiptDetails = (
  params: SupplyDashboardQuery & { kind: 'receipts' | 'unpaid'; begin: number; step: number },
) => apiClient.get<SupplyReceiptDetails>('/analytics/supply/dashboard/receipt-details', { params })
