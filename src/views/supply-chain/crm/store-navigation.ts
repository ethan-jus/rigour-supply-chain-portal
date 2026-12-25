import type { NavigationNode } from '@/types/management'
import type { StoreContext, StoreView } from '@/api/core/crm-store'

export const wecomPath = '/supply-chain/crm/people/wecom'

export function visiblePage(nodes: NavigationNode[], key: string, path: string): NavigationNode | undefined {
  for (const node of nodes) {
    if (!node.visible) continue
    if (node.type === 'PAGE' && node.routeKey === key && node.routePath === path) return node
    const page = visiblePage(node.children, key, path)
    if (page) return page
  }
}

export function overviewMode(
  view: StoreView,
  context: StoreContext | null,
  enabled: boolean,
  page: boolean,
  can: (action: string) => boolean,
) {
  if (!context || context.emptyScopeReason) return
  if (view === 'MINE') {
    if (!context.employeeId || !context.permissions.includes('crm:pool:private-read')) return
  } else if (view !== 'ALL' || !context.national || !context.permissions.includes('crm:store:library-read')) return
  if (!enabled || !page || !can('crm:wecom-customer:read')) {
    return view === 'MINE' || can('crm:store:manage') ? 'legacy' : undefined
  }
  if (!can(view === 'ALL' ? 'crm:store:library-read' : 'crm:pool:private-read') ||
      !can('crm:store:wecom-status') || !can('crm:store:wecom-identity')) return
  return 'directory'
}
