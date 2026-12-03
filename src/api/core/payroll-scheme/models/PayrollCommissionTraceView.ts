import type { PayrollAppliedRuleView } from './PayrollAppliedRuleView'
import type { PayrollProductSnapshotView } from './PayrollProductSnapshotView'
import type { PayrollOrderSettlementView } from './PayrollOrderSettlementView'

export interface PayrollCommissionDiagnostic {
  originalSellerCode?: string | null
  recipientEmployeeCode?: string | null
  closingPayerCode?: string | null
  departmentId?: number | string | null
  departmentSource?: string | null
  orderDate?: string | null
  fullyPaidDate?: string | null
  ruleDate?: string | null
  ruleVersionId?: string | null
  ruleVersion?: number | null
  ruleCode?: string | null
  skuCode?: string | null
  issueCode?: string | null
  /** ISO local datetime serialized in UTC. */
  orderAtUtc?: string | null
}

export interface PayrollCommissionTraceView {
  diagnostic?: PayrollCommissionDiagnostic | null
  collectionAmount?: number | null
  settlement?: PayrollOrderSettlementView | null
  product?: PayrollProductSnapshotView | null
  appliedRule?: PayrollAppliedRuleView | null
  orderDate?: string | null
  orderId: string
  cityCode: string
  variantId: number | null
  baseAmount: number | null
  rate: number | null
  method: string
  fullyPaidDate: string
  refundedAmount: number | null
  ruleCode: string
  schemeVersionId: string
  originalLineId: string
}
