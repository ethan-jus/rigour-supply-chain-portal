import type { PayrollDetail, PayrollRecord } from '@/api/core/payroll'
import type { PayrollCommissionCategory } from '@/api/core/payroll/models/PayrollCommissionCategory'
import type { PayrollCommissionProduct } from '@/api/core/payroll/models/PayrollCommissionProduct'
import type { PayrollCommissionDiagnostic } from '@/api/core/payroll-scheme/models/PayrollCommissionTraceView'
import { displayDateTime } from './business-date'

export const commissionCountExplanation =
  '订单数按订单去重；商品提成记录按订单中的商品行及提成角色分别统计，包含待核定记录，不是商品件数。'

export const commissionRole = (role: string) =>
  (
    ({ SALES: '销售提成', CITY_MANAGER: '城市总提成', CITY_TEAM: '团队提成' }) as Record<
      string,
      string
    >
  )[role] || role

export const commissionDiagnosticFields = [
  { key: 'originalSellerCode', label: '原销售员工编号' },
  { key: 'recipientEmployeeCode', label: '本次提成归属员工编号' },
  { key: 'closingPayerCode', label: '结清回款人编号' },
  { key: 'departmentId', label: '规则匹配部门 ID' },
  { key: 'departmentSource', label: '部门取值依据' },
  { key: 'orderDate', label: '订单日期' },
  { key: 'fullyPaidDate', label: '整单结清日期' },
  { key: 'ruleDate', label: '提成标准取值日期' },
  { key: 'ruleVersion', label: '提成规则版本' },
  { key: 'ruleVersionId', label: '提成规则版本 ID' },
  { key: 'ruleCode', label: '提成规则编码' },
  { key: 'skuCode', label: '规格编码' },
  { key: 'issueCode', label: '提成核对原因' },
] as const satisfies readonly { key: keyof PayrollCommissionDiagnostic; label: string }[]

export const commissionOrderTimeField = {
  key: 'orderAtUtc',
  label: '下单时间（北京时间）',
} as const

const departmentSourceLabels: Record<string, string> = {
  ORDER_ATTRIBUTION: '订单归属',
  ORDER_DATE_ASSIGNMENT: '原销售下单日任职',
  ORDER_TIME_ASSIGNMENT: '原销售下单时任职',
  CLOSING_PAYER_ASSIGNMENT: '末笔有效回款人整单结清日任职',
  PAID_DATE_ASSIGNMENT: '原销售整单付清日任职',
  ORDER_DEPARTMENT_AFTER_DEPARTURE: '原销售离职后沿用下单部门',
  CITY_MANAGER_ASSIGNMENT: '城市管理任职',
  VERIFIED_ROSTER_CITY: '历史名册城市与订单城市一致',
}

const commissionIssueLabels: Record<string, string> = {
  ORDER_BEFORE_HIRE: '订单早于原销售入职',
  ORDER_ROSTER_CITY_MISMATCH: '订单城市与历史名册城市不一致',
  ORDER_CITY_EVIDENCE_MISSING: '订单缺少城市证据',
  ORDER_CITY_EVIDENCE_UNAVAILABLE: '城市核对来源暂不可用',
  ORDER_DEPARTMENT_AMBIGUOUS: '下单时部门归属缺少唯一依据',
  ORDER_DEPARTMENT_MISSING: '缺少下单日部门证据',
  PAID_DATE_DEPARTMENT_AMBIGUOUS: '付清日部门归属冲突',
  PAID_DATE_DEPARTMENT_MISSING: '缺少付清日部门证据',
  ORDER_DATE_RULE_UNCONFIGURED: '订单日期未匹配提成规则',
  RULE_DATE_UNMATCHED: '标准日期未匹配提成规则',
  RULE_DISABLED: '适用提成规则已停用',
  RULE_CONFLICT: '同一日期匹配多条提成规则',
  PRODUCT_STANDARD_UNCONFIGURED: '商品提成标准未配置',
  PRODUCT_UNMAPPED: '商品规格未映射',
  UNIT_UNMATCHED: '商品单位未匹配',
  PRODUCT_RULE_CONFLICT: '同一商品匹配多条提成标准',
  ORDER_EVIDENCE_PENDING: '订单或结清依据待核对',
  ORDER_LINES_UNVERIFIED: '订单商品行待核对',
  ORIGINAL_SALE_UNVERIFIED: '原销售归属待核对',
  ORDER_REFUND_REVIEW: '订单退款待核对',
  QUANTITY_EVIDENCE_PENDING: '商品数量待核对',
  BASE_AMOUNT_UNVERIFIED: '计提基数待核对',
  CLOSING_PAYER_DEPARTMENT_AMBIGUOUS: '结清回款人在结清日的任职部门不唯一',
  CLOSING_PAYER_DEPARTMENT_MISSING: '缺少结清回款人在结清日的有效任职部门',
  CLOSING_PAYER_RULE_UNCONFIGURED: '结清回款人所在部门在结清日未配置有效提成规则',
  CLOSING_PAYER_UNVERIFIED: '结清回款人待核对',
  SETTLEMENT_EVIDENCE_PENDING: '整单结清依据待核对',
  SETTLEMENT_SOURCE_UNAVAILABLE: '回款数据暂不可用',
  SOURCE_LINE_MISSING: '本次试算缺少原提成行',
  ALREADY_RELEASED: '该商品行已计提',
}

export function commissionIssueReason(line: PayrollDetail) {
  const code = line.trace?.diagnostic?.issueCode
  if (code && commissionIssueLabels[code]) return commissionIssueLabels[code]
  const reason = line.message?.trim() || ''
  for (const prefix of [`${line.orderNo} / ${line.productName}：`, `${line.orderNo}：`]) {
    if (reason.startsWith(prefix)) return reason.slice(prefix.length)
  }
  return reason || '提成金额待核定'
}

export function commissionDiagnosticValue(
  diagnostic: PayrollCommissionDiagnostic | null | undefined,
  key: keyof PayrollCommissionDiagnostic,
) {
  const value = diagnostic?.[key]
  if (value == null || value === '') return '-'
  if (key === 'orderAtUtc') {
    const time = String(value)
    const zonedTime = /(?:Z|[+-]\d{2}:\d{2})$/.test(time) ? time : `${time}Z`
    const shanghaiTime = displayDateTime(zonedTime)
    const fraction = zonedTime.match(/\.\d{1,9}(?=Z|[+-]\d{2}:\d{2}$)/)?.[0] ?? ''
    return shanghaiTime === '—' ? '-' : `${shanghaiTime}${fraction}`
  }
  if (key === 'departmentSource') return departmentSourceLabels[value] || value
  if (key === 'issueCode') {
    const label = commissionIssueLabels[value]
    return label ? `${label}（${value}）` : value
  }
  return key === 'ruleVersion' ? `v${value}` : String(value)
}

/** Receipts belong to an order line, independently of the number of recipient roles. */
export function commissionCollections(lines: PayrollDetail[]): number | null {
  const receipts = new Map<string, number>()
  for (const line of lines) {
    const trace = line.trace
    const amount =
      trace?.collectionAmount ??
      (trace?.method === 'PERCENT' && trace.fullyPaidDate ? trace.baseAmount : null)
    if (amount == null) return null
    const key = JSON.stringify([
      trace?.orderId || line.orderNo,
      trace?.originalLineId || line.sourceLineId,
    ])
    const previous = receipts.get(key)
    if (previous != null && Math.abs(previous - amount) > 0.000001) return null
    receipts.set(key, amount)
  }
  return Math.round([...receipts.values()].reduce((sum, amount) => sum + amount, 0) * 100) / 100
}

function commissionCategory(line: PayrollDetail) {
  const product = line.trace?.product
  const path = (product?.categoryPath || product?.categoryName || '')
    .split(' / ')
    .map((s) => s.trim())
  if (path.includes('台球周边')) {
    const cloth = path.some((name) => name === '台呢' || name === '台尼')
    return {
      key: cloth ? 'BILLIARDS_CLOTH' : 'BILLIARDS_OTHER',
      name: cloth ? '台球周边 / 台呢' : '台球周边（不含台呢）',
    }
  }
  return {
    key: product?.categoryId == null ? 'UNKNOWN' : String(product.categoryId),
    name: product?.categoryPath || product?.categoryName || '历史快照未记录分类',
  }
}

/** 分类、规格和规则按稳定 ID 分组；不同单位、单价、受益角色不能混算。只汇总后端快照金额。 */
export function commissionCategories(lines: PayrollDetail[]): PayrollCommissionCategory[] {
  const categories = new Map<string, { name: string; products: Map<string, PayrollDetail[]> }>()
  for (const line of lines) {
    const product = line.trace?.product
    const { key: categoryKey, name } = commissionCategory(line)
    const category = categories.get(categoryKey) || {
      name,
      products: new Map<string, PayrollDetail[]>(),
    }
    const key = JSON.stringify([
      product?.variantId ?? line.trace?.variantId ?? line.productName,
      line.recipientRoleCode,
      line.unitCode,
      line.ruleId,
      line.ruleRevision,
      line.trace?.method,
      line.trace?.rate,
    ])
    category.products.set(key, [...(category.products.get(key) || []), line])
    categories.set(categoryKey, category)
  }
  const sum = (values: (number | null | undefined)[]) =>
    values.reduce<number>((c, v) => c + Math.round((v ?? 0) * 100), 0) / 100
  const countOrders = (values: PayrollDetail[]) =>
    new Set(values.map((d) => d.trace?.orderId || d.orderNo)).size
  return [...categories].map(([key, group]) => {
    const products: PayrollCommissionProduct[] = [...group.products].map(([key, lines]) => {
      const first = lines[0],
        trace = first.trace
      const pendingCount = lines.filter((d) => d.released == null).length
      const knownAmount = sum(lines.map((d) => d.released))
      return {
        key,
        collectionAmount: commissionCollections(lines),
        name: first.productName,
        variantCode: trace?.product?.variantCode || '—',
        role: commissionRole(first.recipientRoleCode),
        unit: first.unitCode,
        quantity: Math.round(lines.reduce((s, d) => s + d.quantity, 0) * 10000) / 10000,
        base: lines.some((d) => d.trace?.baseAmount == null)
          ? null
          : Math.round(lines.reduce((sum, d) => sum + (d.trace?.baseAmount ?? 0), 0) * 10000) /
            10000,
        rate: trace?.rate ?? null,
        method: trace?.method ?? null,
        rule: first.ruleName || '未匹配',
        ruleCode: trace?.appliedRule?.ruleCode || trace?.ruleCode || '—',
        version: first.ruleRevision,
        orderCount: countOrders(lines),
        amount: pendingCount ? null : knownAmount,
        knownAmount,
        pendingCount,
        lines,
      }
    })
    const all = products.flatMap((p) => p.lines)
    const pendingCount = products.reduce((s, p) => s + p.pendingCount, 0)
    const knownAmount = sum(products.map((p) => p.knownAmount))
    return {
      key,
      name: group.name,
      collectionAmount: commissionCollections(all),
      products,
      orderCount: countOrders(all),
      lineCount: all.length,
      amount: pendingCount ? null : knownAmount,
      knownAmount,
      pendingCount,
    }
  })
}

export function payrollAppliedRules(row: PayrollRecord) {
  const rules = [
    ...(row.calculation.scheme?.appliedRules || []),
    ...row.calculation.details.flatMap((d) => (d.trace?.appliedRule ? [d.trace.appliedRule] : [])),
  ]
  return [...new Map(rules.map((rule) => [rule.versionId, rule])).values()]
}
