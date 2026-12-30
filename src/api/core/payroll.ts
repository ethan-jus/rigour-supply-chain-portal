import type { PayrollPreview } from './payroll/models/PayrollPreview'
import type { PayrollSummary } from './payroll/models/PayrollSummary'
import type { PayrollSchemeSnapshotView } from './payroll-scheme/models/PayrollSchemeSnapshotView'
import type { PayrollDeterminationCommand } from './payroll/models/PayrollDeterminationCommand'
import type { PayrollDeterminationView } from './payroll/models/PayrollDeterminationView'
import type { PayrollCommissionDiagnostic, PayrollCommissionTraceView } from './payroll-scheme/models/PayrollCommissionTraceView'
import { apiClient } from './client'
import { ApiError } from './error'
import type { CostEmployee, CostAudit } from './cost'
export type PayrollRuleKind = 'BASE' | 'COMMISSION' | 'PERFORMANCE' | 'ALLOWANCE' | 'CITY_MANAGER'
export interface PayrollRuleCommand {
  cityCommission?: CityCommissionPolicy | null
  requestId: string
  revision: number | null
  name: string
  kindCode: PayrollRuleKind
  employeeCode: string | null
  cityCode: string | null
  cityName: string | null
  includeOwnSalesCommission: boolean | null
  departmentIds: number[]
  productId: string | null
  productVariantId: string | null
  productName: string | null
  unitCode: string | null
  categoryId?: number | null
  categoryName?: string | null
  groupCode: string | null
  recipientRoleCode: string | null
  methodCode: string | null
  rate: number | null
  amount: number | null
  effectiveFrom: string
  effectiveTo: string
  enabled: boolean
  remark: string
  performancePolicy: PerformancePolicy | null
  allowanceTypeCode?: string | null
  fixedAllowance?: {
    vehicleAllowance: number
    phoneAllowance: number
    computerAllowance: number
  } | null
}
export interface CityProductRule {
  productId: string
  productVariantId: string
  productName: string
  unitCode: string
  categoryId: number
  categoryName: string
  methodCode: string
  rate: number
}
export interface CityCommissionPolicy {
  teamPercent: number
  /** null 沿用部门标准；空数组不计独立商品提成。 */
  products: CityProductRule[] | null
}
export interface PerformancePolicy {
  mode: string
  bronzeBase: number | null
  firstMonthMode: string
  processPercent: number
  dailyCheckins: number
  checkinPenalty: number
  dailyVisits: number
  minimumSeconds: number
  visitPenalty: number
  secondMonthTarget: number
  laterMonthTarget: number
}
export interface PayrollCollectionEvidence {
  sourceId: string
  orderNo: string
  /** FULLY_PAID 记录为北京时间结清日，其余历史来源保留原依据日期。 */
  date: string
  actualCashDate?: string | null
  amount: number
  kind: string
  settlementMethod?: string | null
  returnNos?: string | null
  refundNos?: string | null
  reversalNos?: string | null
  settlementPaymentNo?: string | null
  paymentOwnerCode?: string | null
  paymentOwnerName?: string | null
}

export interface PerformanceResult {
  assessmentOverride?:
    | import('./hr-attendance/models/AttendanceAssessmentOverride').AttendanceAssessmentOverride
    | null
  processBudget: number | null
  processDeduction: number | null
  processPay: number | null
  collectionBudget: number | null
  collectionTarget: number | null
  collections: number | null
  collectionPay: number | null
  total: number | null
  days: {
    date: string
    checkins: number
    effectiveVisits: number
    missingCheckins: number
    missingVisits: number
    deduction: number | null
    evidenceComplete: boolean
  }[]
  sources: PayrollCollectionEvidence[]
  issues: string[]
}
export interface PayrollRule {
  createdBy?: string | null
  createdTime?: string | null
  id: string
  revision: number
  data: PayrollRuleCommand
  updatedTime: string
}
export interface PayrollInput {
  revision: number
  baseOverride: number | null
  allowanceOverride?: number | null
  departmentOverrideId?: number | null
  performanceOverride: number | null
  deduction: number
  reason: string
}
export interface PayrollDetail {
  trace?: PayrollCommissionTraceView | null
  sourceLineId: string
  sourceEmployeeCode?: string | null
  recipientRoleCode: string
  orderNo: string
  productName: string
  unitCode: string
  quantity: number
  ruleId: string | null
  ruleName: string | null
  ruleRevision: number
  accrued: number | null
  released: number | null
  message: string
}
export interface PayrollCalculation {
  scheme?: PayrollSchemeSnapshotView | null
  baseSalary: number | null
  performance: number | null
  commission: number | null
  heldCommission: number
  allowance: number | null
  deduction: number
  grossPay: number | null
  netPay: number | null
  issues: string[]
  details: PayrollDetail[]
  rules: PayrollRule[]
  input: PayrollInput
  settledOrders?: PayrollCollectionEvidence[] | null
  performanceDetail: PerformanceResult | null
  salarySource?: {
    payrollCategory: string | null
    regularized: boolean | null
    regularizationDate: string | null
    regularSalary: string | null
    probationSalary: string | null
    effectiveFrom: string | null
  } | null
  correctionAmount?: number
  corrections?: PayrollCorrection[]
  sourceFingerprint: string
}
export interface PayrollRecord {
  createdBy?: string | null
  createdByName?: string | null
  createdTime?: string | null
  paymentBlockReason?: string | null
  id: string
  month: string
  employeeCode: string
  employeeName: string
  departmentId: number | null
  departmentName: string | null
  cityName: string | null
  statusCode: string
  revision: number
  calculation: PayrollCalculation
  payments?: PayrollPayment[]
  correctionsIssued?: PayrollCorrection[]
  updatedTime: string
}
export interface PayrollListRecord extends Omit<PayrollRecord, 'calculation'> {
  payrollRole?: string | null
  actualPaid?: number
  hasPayments?: boolean
  calculation: Pick<
    PayrollCalculation,
    | 'scheme'
    | 'baseSalary'
    | 'performance'
    | 'commission'
    | 'allowance'
    | 'deduction'
    | 'grossPay'
    | 'netPay'
    | 'correctionAmount'
    | 'issues'
  >
}
export interface PayrollCategory {
  id: number
  parentId: number | null
  name: string
  sortOrder: number
}
export interface PayrollProduct {
  categoryId: number | null
  categoryName: string | null
  productId: string
  productVariantId: string
  productCode: string
  variantCode: string
  productName: string
  specification: string | null
  unitCode: string
}
export interface PayrollQuery {
  begin: number
  step: number
  month?: string
  keyword?: string
  employeeName?: string
  employeeCode?: string
  departmentId?: number
  statusCode?: string
  payrollCategory?: string
  payrollIds?: string[]
}

export type PayrollExportReference = Pick<PayrollRecord, 'id' | 'revision' | 'month' | 'employeeCode'>

export interface PayrollPerformanceCityBreakdown {
  cityCode: string | null
  cityName: string | null
  categories: {
    code: string
    name: string
    salesAmount: number | null
    collectionAmount: number | null
    commission: number | null
  }[]
  salesAmount: number | null
  collectionAmount: number | null
  commission: number | null
}

export interface PayrollPerformanceExport {
  payrollId: string
  payrollRevision: number
  month: string
  employeeCode: string
  employeeName: string
  cityName: string | null
  categories: {
    code: string
    name: string
    salesAmount: number
    collectionAmount: number
    commission: number | null
  }[]
  clothSales: {
    code: string
    name: string
    salesAmount: number
    /** 业绩所属月份内结清订单的台呢数量，按订单原单位分别汇总。 */
    quantities: { unitCode: string; quantity: number }[]
  }[]
  salesAmount: number
  collectionAmount: number | null
  refundAmount: number
  collectionTarget: number | null
  salesTarget: number | null
  commission: number | null
  issues: string[]
  cityCode: string | null
  role: string | null
  entryDate: string | null
  leaveDate: string | null
  summary: {
    expectedDays: number | null
    actualDays: number | null
    expectedCheckins: number | null
    actualCheckins: number | null
    expectedVisits: number | null
    actualVisits: number | null
    processDeduction: number | null
    collectionDeduction?: number | null
  } | null
  metrics: {
    code: string
    name: string
    actual: number | null
    target: number | null
    weight: number | null
    evidence: string | null
  }[]
  collectionTargetBasis: string | null
  cityBreakdown?: PayrollPerformanceCityBreakdown[] | null
  /** Resolved from the same order facts as the city totals; null city means unresolved. */
  commissionCities?: { sourceLineId: string; cityCode: string | null; cityName: string | null }[] | null
}
export interface PayrollCommissionReview {
  payrollId: string
  payrollRevision: number
  month: string
  employeeCode: string
  employeeName: string
  sourceFingerprint: string
  savedCommission: number | null
  previewCommission: number | null
  difference: number | null
  resolvedSubtotal: number
  lines: {
    sourceLineId: string
    recipientRole: string
    orderNo: string
    productName: string
    unitCode: string
    quantity: number | null
    savedAmount: number | null
    previewAmount: number | null
    ruleName: string | null
    basis: string | null
    diagnostic?: PayrollCommissionDiagnostic | null
  }[]
  issues: string[]
  orderIssues?: {
    orderNo?: string | null
    diagnostic: PayrollCommissionDiagnostic
    basis: string
  }[]
}
export interface PayrollPage<T> {
  total: number
  begin: number
  step: number
  items: T[]
}
export interface PayrollWorkspace extends PayrollPage<PayrollListRecord> {
  summary?: PayrollSummary | null
}
const base = '/hr/payroll',
  options = { stayOnUnauthorized: true }
export const getPayrollRules = (params: {
  begin: number
  step: number
  kindCode: PayrollRuleKind
  keyword: string
}) => apiClient.get<PayrollPage<PayrollRule>>(`${base}/rules`, { params, ...options })
export const savePayrollRule = (id: string | null, command: PayrollRuleCommand) =>
  id
    ? apiClient.put<PayrollRule>(`${base}/rules/${encodeURIComponent(id)}`, command, options)
    : apiClient.post<PayrollRule>(`${base}/rules`, command, options)
export const createCityManagerRules = (commands: PayrollRuleCommand[]) =>
  apiClient.post<PayrollRule[]>(`${base}/rules/city-managers`, commands, options)
export interface PayrollEmployee extends CostEmployee {
  payrollCategory: string | null
}
export const getPayrollEmployees = (forRules = false) =>
  apiClient.get<PayrollEmployee[]>(`${base}/${forRules ? 'rule-employees' : 'employees'}`, options)
export const getPayrollProducts = (
  keyword: string,
  categoryId?: number | null,
  productVariantId?: string | null,
  begin?: number,
) =>
  apiClient.get<PayrollProduct[]>(`${base}/products`, {
    params: {
      keyword,
      categoryId: categoryId ?? undefined,
      productVariantId: productVariantId ?? undefined,
      ...(begin == null ? {} : { begin }),
    },
    ...options,
  })
export const getPayrollProductCategories = () =>
  apiClient.get<PayrollCategory[]>(`${base}/product-categories`, options)
export const getPayroll = (params: PayrollQuery, signal?: AbortSignal) =>
  apiClient.get<PayrollPage<PayrollRecord>>(base, { params, signal, ...options })
export const getPayrollWorkspace = (params: PayrollQuery & { includeSummary: boolean }, signal?: AbortSignal) =>
  apiClient.get<PayrollWorkspace>(`${base}/workspace`, { params, signal, ...options, errorFeedback: 'inline' })
export const getPayrollSummary = (params: PayrollQuery, signal?: AbortSignal) =>
  apiClient.get<PayrollSummary>(`${base}/summary`, {
    params,
    signal,
    ...options,
  })
export const calculatePayroll = (month: string, employeeCodes: string[]) =>
  apiClient.post<PayrollRecord[]>(
    `${base}/calculate`,
    { month, employeeCodes },
    { ...options, timeout: 120000, errorFeedback: 'inline' },
  )
export const getPayrollInput = (month: string, employeeCode: string) =>
  apiClient.get<PayrollInput>(
    `${base}/inputs/${encodeURIComponent(month)}/${encodeURIComponent(employeeCode)}`,
    options,
  )
export const savePayrollInput = (month: string, employeeCode: string, data: PayrollInput) =>
  apiClient.put<PayrollInput>(
    `${base}/inputs/${encodeURIComponent(month)}/${encodeURIComponent(employeeCode)}`,
    data,
    options,
  )
export const savePayrollDetermination = (
  month: string,
  employeeCode: string,
  data: PayrollDeterminationCommand,
) =>
  apiClient.put<PayrollDeterminationView>(
    `${base}/determinations/${encodeURIComponent(month)}/${encodeURIComponent(employeeCode)}`,
    data,
    options,
  )
export const changePayrollStatus = (
  row: Pick<PayrollRecord, 'id' | 'revision'>,
  action: 'confirm' | 'reopen',
  reason: string,
) =>
  apiClient.post<PayrollRecord>(
    `${base}/${encodeURIComponent(row.id)}/${action}`,
    { revision: row.revision, reason },
    options,
  )
export const getPayrollHistory = (id: string) =>
  apiClient.get<CostAudit[]>(`${base}/${encodeURIComponent(id)}/history`, options)

export interface PayrollDepartment {
  id: number
  parentId: number | null
  name: string
  sortOrder: number
}
export const getPayrollDepartments = (ruleScope = true) =>
  apiClient.get<PayrollDepartment[]>(
    `${base}/${ruleScope ? 'rule-departments' : 'departments'}`,
    options,
  )

export interface PayrollPreparationEmployee {
  entryDate?: string | null
  leaveDate?: string | null
  canCalculate?: boolean
  unifiedMode?: boolean
  schemeName?: string | null
  schemeRole?: string | null
  employeeCode: string
  employeeName: string
  departmentId: number | null
  departmentName: string | null
  payrollCategory: string | null
  payrollStatus: string | null
  payrollId: string | null
  locked: boolean
  profileIssues: string[]
  ruleIssues: string[]
  revision: number
  employeeId: number
  regularized: boolean | null
  regularizationDate: string | null
  salaryEffectiveFrom: string | null
}
export interface PayrollPreparation {
  month: string
  employees: PayrollPreparationEmployee[]
  formerEmployees?: PayrollPreparationEmployee[]
}
export type { PayrollPreview } from './payroll/models/PayrollPreview'
export interface PayrollProfilePatch {
  probationSalary?: string | null
  regularSalary?: string | null
  employeeCode: string
  revision: number
  payrollCategory?: string | null
  regularized?: boolean | null
  regularizationDate?: string | null
  salaryEffectiveFrom?: string | null
}
export interface PayrollPayment {
  id: string
  requestId: string
  paidDate: string
  amount: number
  referenceNo: string
  reason: string
  createdTime: string
  attachments?: PayrollPaymentAttachment[]
}
export interface PayrollPaymentAttachment {
  id: string
  fileName: string
  contentType: string
  size: number
  createdBy: string
  createdByName: string
  createdTime: string
}
export interface PayrollCorrection {
  id: string
  sourcePayrollId: string
  sourceMonth: string
  targetMonth: string
  amount: number
  reason: string
  statusCode: string
  revision: number
  createdTime: string
}
export const getPayrollPreparation = (month: string) =>
  apiClient.get<PayrollPreparation>(`${base}/preparation`, { params: { month }, ...options })
export const previewPayroll = (month: string, employeeCodes: string[]) =>
  apiClient.post<PayrollPreview[]>(
    `${base}/preview`,
    { month, employeeCodes },
    { ...options, timeout: 120000 },
  )
export const updatePayrollProfiles = (employees: PayrollProfilePatch[], reason: string) =>
  apiClient.put<void>(`${base}/employee-profiles`, { employees, reason }, options)
export const getPayrollExportSelection = (params: PayrollQuery, signal?: AbortSignal) =>
  apiClient.get<PayrollExportReference[]>(`${base}/export-selection`, {
    ...options,
    params,
    paramsSerializer: { indexes: null },
    signal,
    errorFeedback: 'inline',
  })

export async function exportPayroll(params: PayrollQuery, signal?: AbortSignal): Promise<PayrollRecord[]> {
  const requestOptions = { ...options, signal, timeout: 120000, errorFeedback: 'inline' as const }
  const read = async () => {
    if (!params.payrollIds)
      return apiClient.get<PayrollRecord[]>(`${base}/export`, { params, ...requestOptions })
    try {
      // Large selections must not exceed gateway URL/header limits. This endpoint only reads.
      return await apiClient.post<PayrollRecord[]>(`${base}/export`, params, requestOptions)
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 405) throw error
      // Compatibility with GET-only services; the caller still enforces the selected ID set.
      const filters = { ...params }
      delete filters.payrollIds
      return apiClient.get<PayrollRecord[]>(`${base}/export`, {
        params: filters,
        ...requestOptions,
      })
    }
  }
  try {
    return await read()
  } catch (error) {
    // 只读导出可重新建立一次授权快照；无权访问和所有写入操作都不能据此重试。
    if (!(error instanceof ApiError) || error.code !== 'IAM_AUTHORIZATION_CHANGED') throw error
    return read()
  }
}
export interface PayrollReportExport {
  records: PayrollRecord[]
  facts: PayrollPerformanceExport[]
}

export interface PayrollCommissionReportExport {
  records: PayrollRecord[]
  facts: PayrollCommissionReview[]
}

export const exportPayrollReport = (params: PayrollQuery, signal?: AbortSignal) =>
  apiClient.post<PayrollReportExport>(`${base}/report-export`, params, {
    ...options,
    signal,
    timeout: 180000,
    errorFeedback: 'inline',
  })
export const exportPayrollCommissionReport = (params: PayrollQuery, signal?: AbortSignal) =>
  apiClient.post<PayrollCommissionReportExport>(`${base}/commission-review-report`, params, {
    ...options,
    signal,
    timeout: 180000,
    errorFeedback: 'inline',
  })
export const previewPayrollCommission = (params: PayrollQuery, signal?: AbortSignal) =>
  apiClient.post<PayrollCommissionReview[]>(`${base}/commission-review`, params, {
    ...options,
    signal,
    timeout: 180000,
    errorFeedback: 'inline',
  })
export const getPayrollDetail = (id: string) =>
  apiClient.get<PayrollRecord>(`${base}/${encodeURIComponent(id)}`, options)
export const registerPayrollPayment = (
  row: PayrollRecord,
  data: {
    requestId: string
    paidDate: string
    amount: number
    referenceNo: string
    reason: string
  },
) =>
  apiClient.post<PayrollRecord>(
    `${base}/${encodeURIComponent(row.id)}/paid`,
    { ...data, revision: row.revision },
    options,
  )
export const createPayrollCorrection = (
  row: PayrollRecord,
  data: { requestId: string; targetMonth: string; amount: number; reason: string },
) =>
  apiClient.post<PayrollCorrection>(
    `${base}/${encodeURIComponent(row.id)}/corrections`,
    { ...data, revision: row.revision },
    options,
  )
export const cancelPayrollCorrection = (
  id: string,
  correction: PayrollCorrection,
  reason: string,
) =>
  apiClient.post<void>(
    `${base}/${encodeURIComponent(id)}/corrections/${encodeURIComponent(correction.id)}/cancel`,
    { revision: correction.revision, reason },
    options,
  )
