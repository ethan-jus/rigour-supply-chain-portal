import type { PayrollListRecord } from '../../payroll'

export interface PayrollBatchItem {
  record: PayrollListRecord
  status: 'WAITING' | 'SKIPPED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'STOPPED'
  message: string
}
