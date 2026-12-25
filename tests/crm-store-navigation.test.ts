import { describe, it, expect } from 'vitest'
import type { NavigationNode } from '@/types/management'
import { supplyPageName } from '@/utils/supply-page-title'
import { groupedNavigation } from '@/utils/navigation-groups'
import { visiblePage, overviewMode } from '@/views/supply-chain/crm/store-navigation'
import { storeContext } from './fixtures/crm-stores'

const path = '/supply-chain/crm/stores/'
const leaf = (key: string, name: string) => ({
  parentId: 'tab', code: key, iconKey: null, sortOrder: 0, keepAlive: false, permissionCode: null,
  type: 'PAGE', visible: true, routeKey: 'supply.crm.stores.' + key, displayName: name,
  routePath: path + key, children: [], id: key,
} as NavigationNode)
const library = leaf('library', '本区门店')
const cooperated = leaf('cooperated', '合作门店')
const tabs = { type: 'MENU', id: 'tab', visible: true, displayName: '门店名录',
  routeKey: 'supply.tabs.crm.stores', children: [library, cooperated] } as NavigationNode

describe('CRM 旧书签和租户菜单', () => {
  it.each([library, cooperated])('保留容器和单页授权，标题取有效子页 $displayName', page => {
    const nodes = [{ ...tabs, children: [page] }]
    expect(supplyPageName(nodes, page.routePath!)).toBe(page.displayName)
    expect(groupedNavigation(nodes, 'CRM').flatMap(section => section.links).map(link => link.path)).toEqual([page.routePath])
    expect(visiblePage(nodes, page.routeKey, page.routePath!)).toBe(page)
    expect(visiblePage([{ ...nodes[0]!, visible: false }], page.routeKey, page.routePath!)).toBeUndefined()
  })
  it('双页只挂载一个分组，保留两个原地址', () => {
    expect(groupedNavigation([tabs], 'CRM').flatMap(section => section.links).map(link => link.paths))
      .toEqual([[library.routePath, cooperated.routePath]])
    expect(visiblePage([tabs], library.routeKey, cooperated.routePath!)).toBeUndefined()
  })
})

const context = { ...storeContext, permissions: ['crm:store:library-read', 'crm:pool:private-read'] }
describe('企微入口', () => {
  it.each(['TEAM', 'PUBLIC', 'COOPERATED'] as const)('%s 没有未关联池', view => {
    expect(overviewMode(view, context, true, true, () => true)).toBeUndefined()
  })
  it.each(['MINE', 'ALL'] as const)('%s 只暴露单一入口', view => {
    expect(overviewMode(view, context, false, true, () => true)).toBe('legacy')
    expect(overviewMode(view, context, true, false, () => true)).toBe('legacy')
    expect(overviewMode(view, context, true, true, () => true)).toBe('directory')
    expect(overviewMode(view, context, true, true, action => !action.endsWith('identity'))).toBeUndefined()
    expect(overviewMode(view, null, true, true, () => true)).toBeUndefined()
  })
  it('区域管理和无员工身份均不可进入', () => {
    expect(overviewMode('ALL', { ...context, national: false }, true, true, () => true)).toBeUndefined()
    expect(overviewMode('MINE', { ...context, employeeId: null }, true, true, () => true)).toBeUndefined()
  })
})

it('过渡分组中的档案和收货地址使用各自的页签名称', () => {
  const pages = [leaf('profiles','订货客户档案（旧）'), leaf('addresses','收货地址')]
  const nodes = [{ ...tabs, routeKey: 'supply.tabs.crm.customers', children: pages }]
  for (const item of pages) expect(supplyPageName(nodes,item.routePath!)).toBe(item.displayName)
})
