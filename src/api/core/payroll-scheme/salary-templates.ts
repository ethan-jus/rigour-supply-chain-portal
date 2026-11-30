import { apiClient } from '../client'
import type { PayrollProrationPolicy } from './models/PayrollProrationPolicy'
import type { PayrollSchemeBaseSalary } from './models/PayrollSchemeBaseSalary'

export interface PayrollSalaryTemplateDefinition {
  departmentId: number
  name: string
  role: string
  baseSalary: PayrollSchemeBaseSalary
  performanceBase: number | null
  proration: PayrollProrationPolicy
  allowanceVersionId?: string | null
}

export interface PayrollSalaryTemplate extends PayrollSalaryTemplateDefinition {
  id: string
  version: number
}

export interface PayrollSalaryTemplateSaveCommand extends PayrollSalaryTemplateDefinition {
  previousId?: string
}

export interface PayrollSalaryTemplatePreviewRow {
  employeeCode: string
  employeeName: string
  status: 'CREATE' | 'UPDATE' | 'BLOCKED'
  message: string | null
  currentVersionId: string | null
  currentBaseSalary?: PayrollSchemeBaseSalary | null
  currentPerformanceBase?: number | null
}

export interface PayrollSalaryTemplateApplyCommand {
  month: string
  requestId: string
  selections: { employeeCode: string; expectedVersionId: string | null }[]
}

export interface PayrollSalaryTemplateApplyResult {
  created: number
  updated: number
}

const root = '/hr/payroll/salary-templates'
const options = { stayOnUnauthorized: true, errorFeedback: 'inline' as const }

export const getPayrollSalaryTemplates = (departmentId: number) =>
  apiClient.get<PayrollSalaryTemplate[]>(root, { ...options, params: { departmentId } })

export const savePayrollSalaryTemplate = (body: PayrollSalaryTemplateSaveCommand) =>
  apiClient.post<PayrollSalaryTemplate>(root, body, options)

export const previewPayrollSalaryTemplate = (id: string, month: string) =>
  apiClient.post<{ rows: PayrollSalaryTemplatePreviewRow[] }>(
    `${root}/${encodeURIComponent(id)}/preview`,
    { month },
    options,
  )

export const applyPayrollSalaryTemplate = (id: string, body: PayrollSalaryTemplateApplyCommand) =>
  apiClient.post<PayrollSalaryTemplateApplyResult>(
    `${root}/${encodeURIComponent(id)}/apply`,
    body,
    options,
  )
