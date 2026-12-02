import { resolveBizDict } from '@/api/core/business-settings'
import type { RiskGrade } from './payment-risk-model'

// Colors encode existing business meanings; codes, names, order and status come from the tenant dictionary.
const colors: Record<string, string> = {
  LOW: '#70b8a3',
  MEDIUM: '#eab958',
  HIGH: '#ffab68',
  SEVERE: '#ed808c',
  UNKNOWN: '#99abc2',
}
export async function loadRiskDirectory(): Promise<RiskGrade[]> {
  const { items } = await resolveBizDict('PAYMENT_RISK_LEVEL', 'inline')
  return items
    .filter((item) => !item.canonicalItemCode)
    .sort((a, b) => a.ordinal - b.ordinal)
    .map((item) => ({
      key: item.dictionaryItemCode,
      name: item.dictionaryItemName,
      enabled: item.enabled !== false,
      color: colors[item.dictionaryItemCode] || '#8f9dca',
    }))
}
