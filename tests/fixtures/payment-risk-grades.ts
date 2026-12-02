import type { RiskGrade } from '@/views/supply-chain/bi/payment-risk-model'

export const fixtureGrades: RiskGrade[] = [
  ['LOW', '低风险'],
  ['MEDIUM', '中风险'],
  ['HIGH', '高风险'],
  ['SEVERE', '严重风险'],
  ['UNKNOWN', '待确认'],
].map(([key, name]) => ({ key: key!, name: name!, color: '#789abc', enabled: true }))
