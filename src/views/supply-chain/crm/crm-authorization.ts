import type { useAuthStore } from '@/stores/auth'
import type { SupplyContext } from '@/api/core/supply-settings'

const codes = (permissions?: string[]) => [...new Set(permissions)].sort()

// Equivalent session refreshes must not clear a live page. Watch the scalar result synchronously.
export function authorizationKey(user: ReturnType<typeof useAuthStore>['user'] | undefined, context?: SupplyContext | null) {
  return JSON.stringify([!!user, user?.tenantId, user?.id, codes(user?.permissions),
    context?.version, context?.mode, codes(context?.permissions)])
}
