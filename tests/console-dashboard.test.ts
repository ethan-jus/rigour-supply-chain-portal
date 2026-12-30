import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus from 'element-plus'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NavigationNode } from '@/types/management'
import { useConsoleWorkspace } from '@/stores/console-workspace'
import { useNavigationStore } from '@/stores/navigation'
import ConsoleDashboard from '@/components/console/ConsoleDashboard.vue'
import ConsoleSidebar from '@/components/console/ConsoleSidebar.vue'
import ConsoleEntrySearch from '@/components/console/ConsoleEntrySearch.vue'
import { consoleEntries } from '@/utils/console-navigation'
import { ApiError } from '@/api/core/error'
import { meetingFixture } from './fixtures/bi-meeting-data'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  overview: vi.fn(),
  analysis: vi.fn(),
  scope: vi.fn(),
  orders: vi.fn(),
  payments: vi.fn(),
}))
vi.mock('@/api', () => ({ apiClient: { get: mocks.get } }))
vi.mock('@/api/core/bi', () => ({
  getSupplyDashboardOverview: mocks.overview,
  getSupplyDashboardOperatingAnalysis: mocks.analysis,
}))
vi.mock('@/api/core/bi-access', () => ({ getBiEffectiveScope: mocks.scope }))
vi.mock('@/api/core/order-register', () => ({
  getOrderRegisterOrders: mocks.orders,
  getOrderRegisterPayments: mocks.payments,
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: '1', tenantId: 'demo' } }) }))
function node(
  id: string,
  displayName: string,
  routePath: string | null,
  children: NavigationNode[] = [],
  visible = true,
): NavigationNode {
  return {
    id,
    displayName,
    routePath,
    children,
    parentId: null,
    code: id,
    type: routePath ? 'PAGE' : 'MENU',
    permissionCode: null,
    routeKey: id,
    iconKey: 'Document',
    sortOrder: 0,
    visible,
    keepAlive: true,
  }
}
const home = node('supply.dashboard', '工作首页', '/supply-chain')
const order = node('supply.order.sales-orders', '销售订单', '/supply-chain/order/sales-orders')
const payments = node(
  'supply.order.sales-payments',
  '收款记录',
  '/supply-chain/order/sales-payments',
)
const bi = node('supply.bi.overview', '经营总览', '/supply-chain/bi')
const city = node('supply.bi.city', '城市经营', '/supply-chain/bi/city-operating')
const wrappers: ReturnType<typeof mount>[] = []
async function render(nodes: NavigationNode[] | null = [home, order, payments, bi]) {
  const pinia = createPinia()
  const navigation = useNavigationStore(pinia)
  if (nodes) {
    navigation.navigationByApplication.SUPPLY_CHAIN = nodes
    navigation.loadedApplications.push('SUPPLY_CHAIN')
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/supply-chain/:rest(.*)*',
        component: { template: '<div />' },
        meta: { applicationCode: 'SUPPLY_CHAIN', title: '工作首页' },
      },
    ],
  })
  await router.push('/supply-chain')
  await router.isReady()
  const global = { plugins: [pinia, router, ElementPlus] }
  const wrapper = mount(ConsoleDashboard, { global })
  wrappers.push(wrapper)
  await flushPromises()
  return { wrapper, navigation, router, global, workspace: useConsoleWorkspace(pinia) }
}
beforeEach(() => {
  localStorage.clear()
  Object.values(mocks).forEach((mock) => mock.mockReset())
  const fixture = meetingFixture()
  mocks.get.mockResolvedValue([])
  mocks.scope.mockResolvedValue({ accessLevel: 'TENANT' })
  mocks.overview.mockResolvedValue(fixture.current)
  mocks.analysis.mockResolvedValue(fixture.analysis)
  mocks.orders.mockResolvedValue({
    total: 12,
    items: [
      {
        id: 'ord-1',
        orderNo: 'ORD-1',
        customerName: '测试客户A',
        unpaidAmount: 1200,
        totalAmount: 2400,
        orderDate: '2026-09-22T10:00:00+08:00',
      },
    ],
  })
  mocks.payments.mockResolvedValue({
    total: 8,
    items: [
      {
        id: 'pay-1',
        orderNo: 'OLDER-ORDER',
        customerName: '测试客户',
        paidAmount: 500,
        paymentTime: '2026-09-23T08:00:00+08:00',
      },
    ],
  })
})
afterEach(() => wrappers.splice(0).forEach((wrapper) => wrapper.unmount()))

describe('供应链工作台', () => {
  it('reads actual receipts separately from order collections, calculates cohort repurchase and uses matching task filters', async () => {
    const { wrapper } = await render()
    expect(wrapper.get('h1').text()).toBe('工作首页')
    expect(wrapper.get('.summary-metric--receipts strong').text()).toBe('¥106.2万')
    expect(wrapper.get('.summary-metric--retention strong').text()).toBe('44.9%')
    expect(wrapper.get('.summary-metric--retention > b').text()).toBe('218 / 486')
    expect(mocks.overview).toHaveBeenCalledWith(
      expect.objectContaining({
        from: expect.stringMatching(/-01T00:00:00\+08:00$/),
        to: expect.stringMatching(/T23:59:59\.999999\+08:00$/),
      }),
      { errorFeedback: 'inline' },
      'OPERATING',
    )
    expect(mocks.orders).toHaveBeenCalledWith(
      expect.objectContaining({ orderStatusCode: 'SUBMITTED', step: 5 }),
      { errorFeedback: 'inline' },
    )
    expect(mocks.orders).toHaveBeenCalledWith(expect.objectContaining({ hasUnpaid: true }), { errorFeedback: 'inline' })
    expect(mocks.payments).toHaveBeenCalledWith(
      expect.objectContaining({ paymentStatusCode: 'RECEIVED' }),
      { errorFeedback: 'inline' },
    )
    expect(wrapper.get('.primary-action').attributes('href')).toMatch(
      /\/supply-chain\/order\/sales-orders\?month=\d{4}-\d{2}/,
    )
    expect(wrapper.get('.task-row-action').attributes('href')).toContain(
      'homeTask=unpaid&orderNo=ORD-1',
    )
    await wrapper.get('#home-task-payment').trigger('click')
    expect(wrapper.get('.task-row-action').attributes('href')).toContain(
      'homeTask=payment&orderNo=OLDER-ORDER',
    )
    expect(wrapper.get('.task-footer a').attributes('href')).toContain('homeTask=payment')
  })
  it('loads all four home metrics from the city board for a department-only manager', async () => {
    mocks.scope.mockResolvedValue({ accessLevel: 'SCOPED' })
    const { wrapper, navigation } = await render([home, city])
    const dateRange = expect.objectContaining({ from: expect.any(String), to: expect.any(String) })
    expect(mocks.overview).toHaveBeenCalledWith(dateRange, { errorFeedback: 'inline' }, 'CITY')
    expect(mocks.analysis).toHaveBeenCalledWith(dateRange, { errorFeedback: 'inline' }, true)
    expect(wrapper.get('.summary-metric--sales strong').text()).not.toBe('—')
    expect(wrapper.get('.summary-metric--receipts strong').text()).toBe('¥106.2万')
    expect(wrapper.findAll('.summary-metric strong')[2]?.text()).toBe('486家')
    expect(wrapper.get('.summary-metric--retention strong').text()).toBe('44.9%')
    expect(wrapper.find('[aria-label="打开经营总览大屏"]').exists()).toBe(false)
    navigation.navigationByApplication.SUPPLY_CHAIN = [home, bi]
    await flushPromises()
    expect(mocks.overview.mock.lastCall).toEqual([dateRange, { errorFeedback: 'inline' }, 'OPERATING'])
  })
  it('shows a denied city response without falling back to enterprise data', async () => {
    mocks.overview.mockRejectedValueOnce(new ApiError({ code: 'FORBIDDEN' }, 403))
    const { wrapper } = await render([home, city])
    expect(mocks.overview).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).toContain('当前账号暂无经营数据访问权限')
    expect(wrapper.get('.summary-metric--sales strong').text()).toBe('—')
  })
  it('does not request unauthorized data or promote descendants of hidden menu groups', async () => {
    const hidden = node('hidden', '隐藏业务', null, [order, payments, bi], false)
    const { wrapper } = await render([home, hidden])
    expect(consoleEntries([home, hidden]).map((item) => item.path)).toEqual(['/supply-chain'])
    expect(wrapper.text()).toContain('暂无经营数据访问权限')
    expect(wrapper.text()).toContain('暂无已授权的业务待办')
    expect(mocks.scope).not.toHaveBeenCalled()
    expect(mocks.orders).not.toHaveBeenCalled()
    expect(mocks.payments).not.toHaveBeenCalled()
  })
  it('shows missing targets and failures as unavailable rather than fabricated zero results', async () => {
    const fixture = meetingFixture()
    fixture.current.cityTargetCompletions = []
    mocks.overview.mockResolvedValue(fixture.current)
    mocks.analysis.mockRejectedValue(new Error('unavailable'))
    mocks.orders.mockRejectedValue(new Error('private details'))
    const { wrapper } = await render()
    expect(wrapper.text()).toContain('尚未设置目标')
    expect(wrapper.get('.summary-metric--retention strong').text()).toBe('—')
    expect(wrapper.text()).toContain('复购数据暂不可用')
    expect(wrapper.text()).toContain('待办加载失败')
    expect(wrapper.text()).not.toContain('private details')
    expect(wrapper.text()).not.toContain('暂无待回款事项')
  })
  it('keeps unavailable services inside their cards and recovers after retry', async () => {
    const unavailable = new ApiError({ code: 'SERVICE_UNAVAILABLE' }, 503)
    mocks.scope.mockRejectedValueOnce(unavailable)
    mocks.orders.mockRejectedValueOnce(unavailable)
    mocks.orders.mockRejectedValueOnce(unavailable)
    const { wrapper } = await render()
    expect(wrapper.text()).toContain('经营数据服务暂不可用，请稍后重试')
    expect(wrapper.text()).toContain('待办服务暂不可用，请稍后重试')
    expect(wrapper.text()).not.toContain('检查数据权限')
    expect(wrapper.text()).not.toContain('暂无待回款事项')
    expect(mocks.scope).toHaveBeenCalledWith({ errorFeedback: 'inline' })
    await wrapper.get('[aria-label="刷新首页数据"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('服务暂不可用')
    expect(wrapper.get('.summary-metric--receipts strong').text()).toBe('¥106.2万')
  })
  it('blocks BI queries when the server effective scope denies access', async () => {
    mocks.scope.mockResolvedValue({ accessLevel: 'DENIED' })
    const { wrapper } = await render()
    expect(mocks.overview).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('当前账号暂无经营数据访问权限')
  })
  it('discards in-flight business responses after permission removal', async () => {
    let resolve!: (data: unknown) => void
    mocks.payments.mockReturnValue(
      new Promise((yes) => {
        resolve = yes
      }),
    )
    const { wrapper, navigation } = await render()
    navigation.navigationByApplication.SUPPLY_CHAIN = [home]
    await flushPromises()
    resolve({
      total: 999,
      items: [{ id: 'secret', customerName: '不应显示的客户', paidAmount: 123 }],
    })
    await flushPromises()
    expect(wrapper.text()).not.toContain('不应显示的客户')
    expect(wrapper.text()).not.toContain('999')
  })
  it('waits for Shell navigation, retries failures and ignores unregistered routes', async () => {
    const { wrapper, navigation } = await render(null)
    expect(wrapper.text()).toContain('业务入口尚未加载')
    expect(mocks.get).not.toHaveBeenCalled()
    mocks.get.mockResolvedValueOnce([home, order])
    await navigation.fetchNavigation('SUPPLY_CHAIN')
    await flushPromises()
    expect(wrapper.get('.home-shortcuts').text()).toContain('销售订单')
    mocks.get.mockRejectedValueOnce(new Error('network'))
    await navigation.fetchNavigation('SUPPLY_CHAIN').catch(() => {})
    await flushPromises()
    expect(wrapper.text()).toContain('业务入口加载失败')
    expect(wrapper.find('a').exists()).toBe(false)
    mocks.get.mockResolvedValueOnce([node('unknown', '非法页面', '/unregistered')])
    await wrapper.get('.home-state button').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('暂无已授权的业务入口')
    expect(wrapper.text()).not.toContain('非法页面')
    expect(wrapper.find('a').exists()).toBe(false)
  })
  it('collapses the secondary column, reopens modules and searches the same authorized tree with keyboard navigation', async () => {
    const nodes = [home, node('supply.order.menu', '订单管理', null, [order, payments])]
    const { global, router } = await render(nodes)
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    await sidebar.get('[aria-label="收起二级菜单"]').trigger('click')
    expect(sidebar.classes()).toContain('is-collapsed')
    await sidebar.get('button[aria-label="订单管理"]').trigger('click')
    expect(sidebar.classes()).not.toContain('is-collapsed')
    expect(sidebar.get('.secondary-nav').text()).toContain('销售订单')
    const search = mount(ConsoleEntrySearch, { props: { entries: consoleEntries(nodes) }, global })
    wrappers.push(search)
    expect(search.find('input').exists()).toBe(false)
    await search.get('[aria-label="打开入口搜索"]').trigger('click')
    await search.get('input').setValue('临时搜索')
    await search.get('input').trigger('keydown.esc')
    expect(search.find('input').exists()).toBe(false)
    await search.get('[aria-label="打开入口搜索"]').trigger('click')
    expect((search.get('input').element as HTMLInputElement).value).toBe('')
    await search.get('input').setValue('订单管理')
    expect(search.findAll('a')).toHaveLength(2)
    await search.get('input').setValue('销售订单')
    await search.get('input').trigger('keydown.enter')
    await flushPromises()
    expect(router.currentRoute.value.path).toBe(order.routePath)
    expect(search.find('.entry-search__results').exists()).toBe(false)
    expect(search.find('input').exists()).toBe(false)
  })
  it('已选自动模式时悬停切换模块，离开后收起', async () => {
    localStorage.setItem('scdp.display-preferences.v1', JSON.stringify({secondaryMenuMode:'auto'}))
    const nodes = [home, node('supply.order.menu', '订单管理', null, [order, payments])]
    const { global, router } = await render(nodes)
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    expect(sidebar.classes()).toContain('is-collapsed')
    expect(sidebar.classes()).toContain('is-auto')
    expect(sidebar.find('[aria-label="展开二级菜单"]').exists()).toBe(false)
    await sidebar.get('button[aria-label="订单管理"]').trigger('mouseenter')
    expect(sidebar.get('.secondary-nav').isVisible()).toBe(true)
    expect(sidebar.find('[aria-label="展开二级菜单"]').exists()).toBe(false)
    expect(router.currentRoute.value.path).toBe('/supply-chain')
    await sidebar.trigger('mouseleave')
    await sidebar.trigger('mouseenter')
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(sidebar.get('.secondary-nav').isVisible()).toBe(true)
    await sidebar.trigger('mouseleave')
    await vi.waitFor(() => expect(sidebar.classes()).toContain('is-collapsed'))
    expect(sidebar.find('[aria-label="展开二级菜单"]').exists()).toBe(false)
    await sidebar.get('button[aria-label="订单管理"]').trigger('focus')
    expect(sidebar.get('.secondary-nav').isVisible()).toBe(true)
    await sidebar.trigger('keydown', { key: 'Escape' })
    expect(sidebar.classes()).toContain('is-collapsed')
  })
  it('常驻模式忽略悬停和离开，切换自动模式后收起，选中页面也会收起浮层', async () => {
    const nodes = [home, node('supply.order.menu', '订单管理', null, [order, payments])]
    const { global, workspace, router } = await render(nodes)
    workspace.setNavigationMode('pinned')
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    await sidebar.get('[aria-label="收起二级菜单"]').trigger('click')
    expect(sidebar.get('[aria-label="展开二级菜单"]').isVisible()).toBe(true)
    await sidebar.get('[aria-label="展开二级菜单"]').trigger('click')
    expect(sidebar.get('.secondary-nav').isVisible()).toBe(true)
    await sidebar.get('button[aria-label="订单管理"]').trigger('mouseenter')
    expect(sidebar.get('.secondary-nav__heading').text()).toContain(home.displayName)
    await sidebar.get('button[aria-label="订单管理"]').trigger('click')
    await sidebar.trigger('mouseleave')
    await new Promise((resolve) => setTimeout(resolve, 250))
    expect(sidebar.get('.secondary-nav').isVisible()).toBe(true)
    workspace.setNavigationMode('auto')
    await flushPromises()
    expect(sidebar.classes()).toContain('is-collapsed')
    await sidebar.get('button[aria-label="订单管理"]').trigger('click')
    await router.push(order.routePath!)
    await flushPromises()
    expect(sidebar.classes()).toContain('is-collapsed')
  })
  it.each(['auto', 'pinned'] as const)('%s 模式点选已打开的二级页面也遵循收起设置', async (mode) => {
    const nodes = [home, node('supply.order.menu', '订单管理', null, [order, payments])]
    const { global, workspace, router } = await render(nodes)
    workspace.setNavigationMode(mode)
    await router.push(order.routePath!)
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    const trigger = sidebar.get('button[aria-label="订单管理"]')
    await trigger.trigger('click')
    const link = sidebar.get(`a.secondary-link[href="${order.routePath}"] span`)
    await link.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe(String(mode === 'pinned'))
    await trigger.trigger('click')
    expect(trigger.attributes('aria-expanded')).toBe('true')
  })
  it('悬停其他模块只预览菜单，移开收起后仍选中当前页面所属模块', async () => {
    localStorage.setItem('scdp.display-preferences.v1', JSON.stringify({secondaryMenuMode:'auto'}))
    const sales = node('supply.sales.menu', '销售管理', null, [
      node('supply.sales.dashboard', '销售管控台', '/supply-chain/sales'),
    ])
    const hr = node('supply.hr.menu', '人事管理', null, [
      node('supply.hr.employees', '员工档案', '/supply-chain/hr/employees'),
    ])
    const nodes = [home, sales, hr]
    const { global, router } = await render(nodes)
    await router.push('/supply-chain/sales')
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    const salesButton = sidebar.get('button[aria-label="销售管理"]')
    const hrButton = sidebar.get('button[aria-label="人事管理"]')

    await hrButton.trigger('mouseenter')
    expect(sidebar.get('.secondary-nav').text()).toContain('员工档案')
    expect(hrButton.attributes('aria-expanded')).toBe('true')
    expect(hrButton.attributes('aria-pressed')).toBe('false')
    expect(salesButton.classes()).toContain('is-active')
    await sidebar.trigger('mouseleave')
    await vi.waitFor(() => expect(sidebar.classes()).toContain('is-collapsed'))
    expect(hrButton.classes()).not.toContain('is-active')
    expect(salesButton.attributes('aria-pressed')).toBe('true')
    await salesButton.trigger('focus')
    expect(sidebar.get('.secondary-nav').text()).toContain('销售管控台')
    expect(router.currentRoute.value.path).toBe('/supply-chain/sales')
  })
  it('keeps configured menu icons across sales pages and applies updates from the menu tree', async () => {
    const overview = {
      ...node('supply.sales.overview', '销售总览', '/supply-chain/sales/overview'),
      iconKey: 'TrendLine',
    }
    const board = {
      ...node('supply.tabs.sales.fieldwork', '团队外勤', null, [
        node('supply.sales.dashboard', '工作日', '/supply-chain/sales'),
        node('supply.sales.location', '轨迹对比', '/supply-chain/sales/exceptions/location', [], false),
      ]),
      iconKey: 'Route',
    }
    const sales = {
      ...node('supply.sales.menu', '销售', null, [node('team', '团队经营', null, [overview, board])]),
      iconKey: 'Route',
    }
    const { global, router } = await render([home, sales])
    await router.push(overview.routePath!)
    const sidebar = mount(ConsoleSidebar, { props: { nodes: [home, sales] }, global })
    wrappers.push(sidebar)

    const salesIcon = () => sidebar.get('button[aria-label="销售"] svg path').attributes('d')
    const menuIcon = (path: string) => sidebar.get(`a.secondary-link[href="${path}"] svg path`).attributes('d')
    const original = salesIcon()
    expect(original).toContain('M5 6a2 2')
    expect(menuIcon('/supply-chain/sales')).toBe(original)
    const overviewIcon = menuIcon(overview.routePath!)
    await router.push('/supply-chain/sales')
    await flushPromises()
    expect(salesIcon()).toBe(original)
    expect(menuIcon(overview.routePath!)).toBe(overviewIcon)
    expect(sidebar.get('.secondary-nav [aria-current="page"]').text()).toBe('团队外勤')
    expect(sidebar.text()).not.toContain('轨迹对比')

    const refreshed = structuredClone(sales)
    refreshed.iconKey = 'Target'
    refreshed.children[0]!.children[0]!.iconKey = 'Sliders'
    await sidebar.setProps({ nodes: [home, refreshed] })
    expect(salesIcon()).not.toBe(original)
    expect(menuIcon(overview.routePath!)).not.toBe(overviewIcon)
    expect(router.currentRoute.value.path).toBe('/supply-chain/sales')
  })

  it.each(['auto', 'pinned'] as const)('%s 模式浏览其他菜单不改变当前高亮，实际切换页面才更新', async (mode) => {
    const nodes = [home, node('supply.order.menu', '订单管理', null, [order, payments])]
    const { global, workspace, router } = await render(nodes)
    workspace.setNavigationMode(mode)
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    const orderButton = sidebar.get('button[aria-label="订单管理"]')
    await orderButton.trigger('focus')
    await orderButton.trigger('click')
    expect(orderButton.attributes('aria-expanded')).toBe('true')
    expect(orderButton.classes()).not.toContain('is-active')
    expect(sidebar.findAll('.module-link.is-active')).toHaveLength(1)
    await sidebar.trigger('keydown', { key: 'Escape' })
    expect(orderButton.classes()).not.toContain('is-active')
    await router.push(order.routePath!)
    await flushPromises()
    expect(orderButton.classes()).toContain('is-active')
    expect(orderButton.attributes('aria-pressed')).toBe('true')
    expect(sidebar.findAll('.module-link.is-active')).toHaveLength(1)
  })
  it('窗口缩窄时折叠侧栏且卸载时移除监听', async () => {
    const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => media),
    )
    try {
      const nodes = [home, node('supply.order.menu', '订单管理', null, [order])]
      const { global, workspace } = await render(nodes)
      workspace.setNavigationMode('pinned')
      const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
      const listener = media.addEventListener.mock.calls.at(-1)![1] as () => void
      expect(sidebar.classes()).not.toContain('is-collapsed')
      media.matches = true
      listener()
      await flushPromises()
      expect(sidebar.classes()).toContain('is-collapsed')
      await sidebar.get('button[aria-label="订单管理"]').trigger('click')
      expect(sidebar.classes()).not.toContain('is-collapsed')
      sidebar.unmount()
      expect(media.removeEventListener).toHaveBeenCalledWith('change', listener)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('菜单重新读取保留用户正在浏览的模块，路由变化与权限撤销仍重新定位', async () => {
    const hr = node('supply.hr.menu', '人事与绩效', null, [
      node('supply.hr.employees', '员工档案', '/supply-chain/hr/employees'),
    ])
    const orders = node('supply.order.menu', '订单管理', null, [order, payments])
    const nodes = [home, orders, hr]
    const { global, router } = await render(nodes)
    await router.push(order.routePath!)
    const sidebar = mount(ConsoleSidebar, { props: { nodes }, global })
    wrappers.push(sidebar)
    await sidebar.get('button[aria-label="人事与绩效"]').trigger('click')
    expect(sidebar.get('.secondary-nav').text()).toContain('员工档案')
    await sidebar.setProps({ nodes: structuredClone(nodes) })
    expect(sidebar.get('.secondary-nav').text()).toContain('员工档案')
    await router.push(payments.routePath!)
    await flushPromises()
    expect(sidebar.get('.secondary-nav').text()).toContain('收款记录')
    await sidebar.get('button[aria-label="人事与绩效"]').trigger('click')
    await sidebar.setProps({ nodes: [home, orders] })
    expect(sidebar.get('.secondary-nav').text()).not.toContain('员工档案')
    expect(sidebar.get('.secondary-nav').text()).toContain('收款记录')
  })
})
