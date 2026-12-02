import type { PayrollComponentVersionView } from '@/api/core/payroll-scheme/models/PayrollComponentVersionView'
import type { PayrollComponentListRow } from '@/api/core/payroll-scheme/models/PayrollComponentListRow'
import type { PayrollComponentListGroup } from '@/api/core/payroll-scheme/models/PayrollComponentListGroup'
import { businessMonthRange } from './business-date'

export function allowancePlanLabel(plan: PayrollComponentVersionView) {
  const amount =
    plan.definition.allowance?.items.reduce((sum, item) => sum + (item.amount ?? 0), 0) ?? 0
  return `${plan.definition.name} · ${amount.toFixed(2)}元/月 · ${plan.definition.effectiveFrom}起 · v${plan.version}`
}

function stateAt(row: PayrollComponentVersionView, date: string) {
  return (row.stateChanges ?? [])
    .filter((change) => !change.retired && change.effectiveMonth <= date.slice(0, 7))
    .sort((a, b) => b.revision - a.revision)[0]
}

export function allowanceVersionsForMonth(
  versions: PayrollComponentVersionView[],
  role: string,
  department: number | null,
  month: string,
): PayrollComponentVersionView[] {
  const [start, end] = businessMonthRange(month)
  const families = new Map<string, PayrollComponentVersionView>()
  for (const row of versions) {
    if (row.deleted || row.definition.kind !== 'ALLOWANCE' || row.definition.effectiveFrom > start)
      continue
    const previous = families.get(row.ruleId)
    if (!previous || previous.version < row.version) families.set(row.ruleId, row)
  }
  return [...families.values()].filter((row) => {
    const definition = row.definition
    const scope = department == null ? definition.departmentIds : [department]
    return (
      (definition.role === role || definition.role === 'ALL') &&
      definition.effectiveTo >= end &&
      stateAt(row, start)?.enabled !== false &&
      scope.some(
        (id) =>
          definition.departmentIds.includes(id) &&
          !(row.stateChanges ?? []).some(
            (change) =>
              change.retired &&
              change.effectiveMonth <= month &&
              (!change.replacedDepartmentIds || change.replacedDepartmentIds.includes(id)),
          ),
      )
    )
  })
}

/** The persisted version identifies the linked rule. The month determines the applied version. */
export function linkedAllowanceVersion(
  versions: PayrollComponentVersionView[],
  applicableVersions: PayrollComponentVersionView[],
  anchorId?: string | null,
) {
  if (!anchorId) return undefined
  const anchor = versions.find((row) => row.id === anchorId && row.definition.kind === 'ALLOWANCE')
  return anchor && applicableVersions.find((row) => row.ruleId === anchor.ruleId)
}

export function componentListGroupKey(row: PayrollComponentListRow): string {
  return row.ruleCode?.trim() || row.ruleId
}

/** Keep one rule's standards together when filtering and paginating the maintenance list. */
export function groupComponentListRows(
  rows: PayrollComponentListRow[],
): PayrollComponentListGroup[] {
  const groups = new Map<string, PayrollComponentListGroup>()
  for (const row of rows) {
    const key = componentListGroupKey(row)
    if (!groups.has(key)) groups.set(key, { key, rows: [] })
    groups.get(key)!.rows.push(row)
  }
  return [...groups.values()]
}

/** Match the same immutable version as the backend; an expired revision never revives an old one. */
export function componentVersionState(
  row: PayrollComponentVersionView,
  versions: PayrollComponentVersionView[],
  date: string,
): '使用中' | '待生效' | '已停用' | '已到期' | '历史版本' | '已废弃' {
  const family = versions.filter((other) => !other.deleted && other.ruleId === row.ruleId)
  if (row.stateChanges?.some((change) => change.retired)) {
    return family.some((other) => other.version > row.version) ? '历史版本' : '已废弃'
  }
  if (row.definition.effectiveFrom > date) {
    return family.some(
      (other) =>
        other.version > row.version &&
        other.definition.effectiveFrom <= row.definition.effectiveFrom,
    )
      ? '历史版本'
      : '待生效'
  }
  const selected = family
    .filter((other) => other.definition.effectiveFrom <= date)
    .sort((a, b) => b.version - a.version)[0]
  if (selected?.id !== row.id) return '历史版本'
  if (row.definition.effectiveTo < date) return '已到期'
  const state = stateAt(row, date)
  return state?.enabled === false ? '已停用' : '使用中'
}

/** Lifecycle dates affect display only; keep the original definition for history and re-enabling. */
export function componentVersionPeriod(
  row: PayrollComponentVersionView,
  versions: PayrollComponentVersionView[],
  date: string,
): string {
  const { effectiveFrom, effectiveTo } = row.definition
  const configured = `${effectiveFrom} 至 ${effectiveTo === '9999-12-31' ? '长期有效' : effectiveTo}`
  if (!['已停用', '已废弃'].includes(componentVersionState(row, versions, date))) return configured
  if (!stateAt(row, date)) return configured
  const time = new Date(stateAt(row, date)!.time)
  if (Number.isNaN(time.getTime())) return `${effectiveFrom} 至 已停用（日期待核对）`
  const stoppedOn = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(time)
  // A new version saved while its family is stopped has never been enabled.
  if (stoppedOn < effectiveFrom) return `尚未启用（${stoppedOn} 已停用）`
  return `${effectiveFrom} 至 ${stoppedOn}`
}

export function visibleComponentVersions(
  versions: PayrollComponentVersionView[],
  date: string,
  includeHistory = false,
) {
  return versions
    .filter((row) => !row.deleted)
    .filter((row) => includeHistory || componentVersionState(row, versions, date) !== '历史版本')
    .sort((a, b) => a.ruleCode.localeCompare(b.ruleCode) || b.version - a.version)
}
