import { stageIdentity } from '@/views/supply-chain/crm/store-detail'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, KeepAlive, reactive, ref } from 'vue'
import ElementPlus, { ElPagination, ElSelect } from 'element-plus'
import { createPinia } from 'pinia'
import Directory from '@/views/supply-chain/crm/WecomCustomersView.vue'
import { wecomCustomers } from '@/api/core/wecom-customers'
import { constantRoutes } from '@/router/routes'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }))
const currentRoute = reactive({ value: { path: '/supply-chain/crm/people/wecom', query: {} as { view?: string } } })
const paneRoute = reactive({ path: currentRoute.value.path, query: {} as { view?: string } })
const account = reactive({ user: { id: '100', tenantId: 'tenant', roles: [] as string[] } })
const context = reactive({
  mode: 'ACTIVE',
  version: 1,
  permissions: [
    'crm:wecom-customer:read',
    'crm:pool:private-read',
    'crm:store:wecom-status',
    'crm:store:wecom-identity',
    'crm:person:read',
    'crm:store:wecom-copy',
  ],
})
vi.mock('@/api/core/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => account }))
vi.mock('@/stores/supply-authorization', () => ({
  useSupplyAuthorizationStore: () => ({
    context,
    can: (s: string) => context.permissions.includes(s),
  }),
}))
vi.mock('@/stores/navigation', () => ({ useNavigationStore: () => ({ hasPath: () => true }) }))
vi.mock('vue-router', async (original) => ({
  ...(await original<typeof import('vue-router')>()),
  useRoute: () => paneRoute,
  useRouter: () => ({ push: api.push, currentRoute }),
}))

const active = { mine: true, employeeName: '销售甲', addedAt: 1000, state: 'ACTIVE' }
const person = {
  identityId: '9180234456789012346',
  profile: {
    nickname: '合成企微客户',
    displayId: 'wo••••123',
    avatarUrl: 'https://wx.qlogo.cn/test',
    canCopy: false,
  },
  visibleFollowSummary: [active],
  followRows: [],
  relationState: 'ACTIVE',
  linkState: 'LINKED',
  contactRef: { id: '3', name: '合成联系人' },
  storeRefs: [{ id: '5', name: '长安店' }],
}
const page = {
  items: [person],
  total: 1,
  persons: 1,
  stores: 1,
  activeFollows: 1,
  asOf: 1000,
  expiresAt: 31000,
  capabilities: { links: true, employees: false },
  employees: [],
  dataStatus: 'READY',
}
const show = () => mount(Directory, { global: { plugins: [createPinia(), ElementPlus] } })
let wrapper: ReturnType<typeof show>
beforeEach(() => {
  vi.resetAllMocks()
  currentRoute.value = { path: paneRoute.path, query: {} }
  paneRoute.query = currentRoute.value.query
  api.post.mockResolvedValue(page)
  api.get.mockResolvedValue(page)
  context.permissions = [
    'crm:wecom-customer:read',
    'crm:pool:private-read',
    'crm:store:wecom-status',
    'crm:store:wecom-identity',
    'crm:person:read',
    'crm:store:wecom-copy',
  ]
})
afterEach(() => {
  wrapper?.unmount()
  vi.useRealTimers()
})
it('registers an independent guarded route', () => {
  const route = constantRoutes
    .find((r) => r.path === '/supply-chain')
    ?.children?.find((r) => r.path === 'crm/people/wecom')
  expect(route?.meta).toMatchObject({
    permission: 'crm:wecom-customer:read',
    routeKey: 'supply.crm.people.wecom',
  })
})
it('keeps the keyword out of URLs and uses exact decimal keys', async () => {
  const signal = new AbortController().signal
  await wecomCustomers.search({ view: 'MINE', keyword: '合成姓名不记录' }, 20, 3, signal)
  expect(api.post).toHaveBeenCalledWith(
    '/crm/wecom/customers/query',
    { view: 'MINE', keyword: '合成姓名不记录', size: 20, page: 3 },
    expect.objectContaining({ cacheBypass: true, signal }),
  )
  await wecomCustomers.detail(person.identityId, 'MINE', 'detail-token', signal)
  expect(api.get.mock.calls[0][0]).toBe('/crm/wecom/customers/9180234456789012346')
  expect(api.get.mock.calls[0][1].params).toEqual({ view: 'MINE', cursor: 'detail-token' })
  expect(() => wecomCustomers.detail('1/2', 'MINE', undefined, signal)).toThrow()
})
it('企微客户总数未知时不展示末页，按服务端提示逐页查询', async () => {
  const partial = { ...page, total: null, dataStatus: 'PARTIAL' }
  api.post.mockResolvedValueOnce({ ...partial, nextCursor: 'next' }).mockResolvedValueOnce(partial)
  wrapper = show()
  await flushPromises()
  expect(wrapper.find('.compact-pagination__pages').exists()).toBe(false)
  const next = () => wrapper.get('.compact-pagination .btn-next')
  await next().trigger('click')
  await flushPromises()
  expect(api.post.mock.calls.map(([, query]) => query.page)).toEqual([1, 2])
  expect(api.post.mock.calls[1][1]).not.toHaveProperty('cursor')
  expect(next().attributes('disabled')).toBeDefined()
})
const openDetail = async () => {
  await wrapper.find('button.identity').trigger('click')
  await flushPromises()
}
it('keeps customer identity and employee account separate and masks the full ID on blur without losing the page', async () => {
  api.get.mockResolvedValue({
    ...page,
    items: [
      {
        ...person,
        profile: { ...person.profile, canCopy: true, externalUserId: 'woOriginal123' },
        followRows: [{
          ...active,
          fields: { userid: 'employeeA', remark: '脱敏备注', addWay: 1, tags: ['类型 · 门店'] },
        }],
      },
    ],
  })
  context.permissions.push('crm:store:wecom-account', 'crm:store:wecom-notes')
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('合成联系人')
  expect(wrapper.find('img').attributes('referrerpolicy')).toBe('no-referrer')
  await openDetail()
  expect(wrapper.text()).toContain('employeeA')
  expect(wrapper.text()).toContain('扫描二维码')
  expect(wrapper.text()).toContain('类型 · 门店')
  expect(wrapper.text()).not.toContain('woOriginal123')
  await wrapper
    .findAll('button')
    .find((b) => b.text() === '展开' && b.element.closest('.el-drawer'))!
    .trigger('click')
  expect(wrapper.text()).toContain('woOriginal123')
  window.dispatchEvent(new Event('blur'))
  await flushPromises()
  expect(wrapper.text()).not.toContain('woOriginal123')
  expect(wrapper.findAll('img')).toHaveLength(2)
  expect(wrapper.text()).toContain('企微客户详情')
  expect(wrapper.text()).toContain('合成企微客户')
})
it('does not load unapproved avatars or activate links after revocation', async () => {
  api.post.mockResolvedValue({
    ...page,
    items: [
      { ...person, profile: { ...person.profile, avatarUrl: 'https://wx.qlogo.cn.invalid/x' } },
    ],
  })
  wrapper = show()
  await flushPromises()
  expect(wrapper.find('img').exists()).toBe(false)
  context.permissions.splice(context.permissions.indexOf('crm:store:wecom-identity'), 1)
  await flushPromises()
  expect(wrapper.text()).not.toContain('合成企微客户')
})
it.each([
  'crm:wecom-customer:read',
  'crm:store:wecom-status',
  'crm:store:wecom-identity',
  'crm:pool:private-read',
])('requires %s independently', async (action) => {
  context.permissions = context.permissions.filter((x) => x !== action)
  wrapper = show()
  await flushPromises()
  expect(api.post).not.toHaveBeenCalled()
})
it.each([
  ['NOT_CONFIGURED', '尚未接入'],
  ['SYNCING', '正在同步'],
  ['STALE', '已过期'],
  ['PARTIAL', '合计暂不可用'],
  ['READY', '暂无符合条件'],
])('reports %s', async (status, msg) => {
  api.post.mockResolvedValue({
    ...page,
    items: [],
    total: status === 'READY' ? 0 : null,
    dataStatus: status,
  })
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain(msg)
  if (status !== 'READY') expect(wrapper.text()).not.toContain('共 0 条')
})
it('keeps local jump one-shot and bound to the login version', async () => {
  const { setContactJump, takeContactJump } = await import('@/views/supply-chain/crm/contact-jump')
  setContactJump(account, '5', 'MINE', 2, Date.now() + 1000)
  expect(takeContactJump({}, 2)).toBeUndefined()
  expect(takeContactJump(account, 2)?.id).toBe('5')
  expect(takeContactJump(account, 2)).toBeUndefined()
  setContactJump(account, '5', 'MINE', 2, Date.now() + 1000)
  expect(takeContactJump(account, 3)).toBeUndefined()
})
it('discards a late reply on account change', async () => {
  let resolve!: (p: typeof page) => void
  api.post.mockReturnValueOnce(
    new Promise((r) => {
      resolve = r
    }),
  )
  wrapper = show()
  account.user.id = 'other'
  resolve(page)
  await flushPromises()
  expect(wrapper.text()).not.toContain(person.profile.nickname)
  expect(api.post.mock.calls[0][2].signal.aborted).toBe(true)
})
it('clears expired results and does not treat expiry as an empty city', async () => {
  api.post.mockResolvedValue({ ...page, expiresAt: page.asOf })
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('重新查询')
  expect(wrapper.text()).not.toContain(person.profile.nickname)
})

it.each(['TEAM', 'ALL', 'invalid'])('来源视图 %s 不可用时禁止默认查询本人', async view => {
  currentRoute.value.query.view = view
  wrapper = show()
  await flushPromises()
  expect(api.post).not.toHaveBeenCalled()
  expect(wrapper.text()).not.toContain(person.profile.nickname)
})
it('双权从全国进入，按 ALL 查询，页面切换到无权视图立即清空', async () => {
  context.permissions.push('crm:store:library-read')
  currentRoute.value.query.view = 'ALL'
  wrapper = show()
  await flushPromises()
  expect(api.post.mock.calls[0]?.[1].view).toBe('ALL')
  currentRoute.value.query.view = 'TEAM'
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(1)
  expect(wrapper.text()).not.toContain(person.profile.nickname)
})

it('门店直达企微仅保留已核验的限时定位，关详情后不延长授权或开放批量操作', async () => {
  vi.useFakeTimers()
  stageIdentity(account.user, {tenant:'tenant',version:context.version,store:'5',identityId:person.identityId,
    view:'MINE',until:Date.now() + 15000})
  api.get.mockResolvedValueOnce({serverTime:1000,expiresAt:11000,items:[{key:person.identityId,identities:[{
    id:person.identityId,status:'SELF',profile:person.profile,
  }]}]})
  wrapper = show()
  await flushPromises()
  expect(wrapper.get('.located-record-row').text()).toContain(person.profile.nickname)
  wrapper.getComponent({ name: 'ElDrawer' }).vm.$emit('close')
  await flushPromises()
  expect(wrapper.find('.crm-drawer__shell').exists()).toBe(false)
  expect(wrapper.get('.located-record-row').text()).toContain(person.profile.nickname)
  expect(wrapper.find('.located-record-row .el-checkbox').exists()).toBe(false)
  expect(wrapper.get('.located-record-row').text()).not.toContain('拉群')
  await vi.advanceTimersByTimeAsync(10001)
  expect(wrapper.text()).not.toContain(person.profile.nickname)
  expect(wrapper.text()).toContain('来源授权已到期')
  expect(api.post).not.toHaveBeenCalled()
})

it.each(['success','wrong-store','denied','expired'])('门店一次性跳转 %s，不查询默认列表',async mode=>{
  const until=Date.now()+15000
  stageIdentity(account.user,{tenant:'tenant',version:context.version,store:'5',identityId:person.identityId,view:'MINE',until})
  api.get.mockResolvedValueOnce({serverTime:1000,expiresAt:11000,items:[{key:person.identityId,identities:[{id:person.identityId,status:'SELF',profile:person.profile}]}]})
  if(mode==='wrong-store')api.get.mockResolvedValueOnce({...page,items:[{...person,storeRefs:[]}]})
  if(mode==='denied')api.get.mockRejectedValueOnce({response:{status:403}})
  if(mode==='expired'){vi.useFakeTimers();vi.setSystemTime(until+1)}
  wrapper=show()
  await flushPromises()
  expect(api.post).not.toHaveBeenCalled()
  expect(api.get).toHaveBeenCalledTimes(mode==='expired'?0:2)
  expect(wrapper.text().includes('合成企微客户')).toBe(mode==='success')
})

it('初始化管理员双读权默认进入 ALL，同权限重排不清空', async () => {
  account.user = { id: 'admin', tenantId: 'tenant', roles: ['SUPPLY_BOOTSTRAP_ADMIN'] }
  context.permissions.push('crm:store:library-read')
  try {
    wrapper = show()
    await flushPromises()
    expect(api.post.mock.calls[0]?.[1].view).toBe('ALL')
    context.permissions = [...context.permissions].reverse()
    account.user = { ...account.user }
    await flushPromises()
    expect(wrapper.text()).not.toContain('登录身份或权限已变化')
    expect(api.post).toHaveBeenCalledTimes(1)
  } finally {
    account.user.roles = []
  }
})

it.each([['PUBLIC', '公海'], ['PRIVATE_EXPIRED', '私海已到期']])('公司目录标记 %s，跳转全部门店', async (state, label) => {
  context.permissions.push('crm:store:library-read')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  try {
    api.post.mockResolvedValueOnce({ ...page, items: [{ ...person, storeRefs: [{ id: '5', name: '长安店', ownershipState: state }] }] })
    wrapper = show()
    await flushPromises()
    expect(wrapper.text()).toContain(label)
    const jump = wrapper.findAll('button').find(b => b.text() === '长安店')
    expect(jump).toBeDefined()
    await jump!.trigger('click')
    expect(api.push).toHaveBeenCalledWith({ path: '/supply-chain/crm/stores/library', query: { storeId: '5' } })
  } finally {
    account.user.roles = []
  }
})

it('全企业客户显示三类关系及净增，不显示未接入的门店指标', async () => {
  context.permissions.push('crm:store:library-read')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  api.post.mockResolvedValue({
    ...page, directory: true, capabilities: { links: false, employees: true },
    reconciliation: { enterprise: 6, sales: 4, other: 2, otherNet: 1, pending: 3, pendingNet: 1,
      departed: 2, salesPairs: 5, otherPairs: 2, pendingPairs: 3 },
  })
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('企微关系 10 条')
  expect(wrapper.text()).toContain('2 名离职员工待分配 3 条')
  expect(wrapper.text()).not.toContain('已覆盖门店数')
  expect(wrapper.text()).not.toContain('待认人')
})

it.each(['mmhead.c2c.wechat.com', 'mmhead.hk.wechat.com'])('列表和详情加载可信 HTTPS 头像 %s', async host => {
  const avatarUrl = 'https://' + host + '/a/0'
  const response = { ...page, items: [{...person, profile: {...person.profile, avatarUrl}}] }
  api.post.mockResolvedValue(response)
  api.get.mockResolvedValue(response)
  wrapper = show()
  await flushPromises()
  await openDetail()
  expect(wrapper.findAll('img').map(el => el.attributes('src'))).toEqual([avatarUrl, avatarUrl])
  await wrapper.find('img').trigger('error')
  expect(wrapper.find('.fallback').exists()).toBe(true)
})
it('续查后保持列表和详情，切回页面自动刷新，不沿用失效权限', async () => {
  vi.useFakeTimers()
  wrapper = show()
  await flushPromises()
  await openDetail()
  await vi.advanceTimersByTimeAsync(31000)
  expect(api.post).toHaveBeenCalledTimes(2)
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(wrapper.text()).toContain('企微客户详情')
  window.dispatchEvent(new Event('pagehide'))
  window.dispatchEvent(new Event('pageshow'))
  await flushPromises()
  expect(api.post).toHaveBeenCalledTimes(3)
  expect(wrapper.text()).toContain(person.profile.nickname)
  context.permissions = []
  await vi.advanceTimersByTimeAsync(60000)
  expect(wrapper.text()).not.toContain(person.profile.nickname)
  expect(api.post).toHaveBeenCalledTimes(3)
})

it.each(['ALL', 'MINE', 'TEAM'])('从客户管理切回缓存的企微页 %s，按当前页签授权重查', async view => {
  context.permissions.push('crm:store:library-read')
  paneRoute.query.view = 'ALL'
  const shown = ref(true)
  const root = mount({ render: () => h(KeepAlive, () => shown.value ? h(Directory) : null) },
    { global: { plugins: [createPinia(), ElementPlus] } })
  try {
    await flushPromises()
    expect(root.text()).toContain(person.profile.nickname)
    await root.get('input[placeholder="昵称、联系人或店名"]').setValue('合成姓名')
    await root.get('form').trigger('submit')
    await flushPromises()
    expect(api.post.mock.calls.at(-1)?.[1].keyword).toBe('合成姓名')
    api.post.mockClear()
    currentRoute.value = { path: '/supply-chain/crm/people/directory', query: {} }
    shown.value = false
    await flushPromises()
    expect(root.text()).not.toContain(person.profile.nickname)
    expect(api.post).not.toHaveBeenCalled()
    currentRoute.value = { path: paneRoute.path, query: { view } }
    paneRoute.query = currentRoute.value.query
    await flushPromises()
    expect(api.post).not.toHaveBeenCalled()
    shown.value = true
    await flushPromises()
    if (view === 'TEAM') {
      expect(root.text()).not.toContain(person.profile.nickname)
      expect(api.post).not.toHaveBeenCalled()
    } else {
      expect(root.text()).toContain(person.profile.nickname)
      expect(api.post).toHaveBeenCalledTimes(1)
      expect(api.post.mock.calls[0]?.[1].view).toBe(view)
      expect(api.post.mock.calls[0]?.[1].keyword).toBe(view === 'ALL' ? '合成姓名' : undefined)
    }
  } finally {
    root.unmount()
  }
})

it('目录模式支持来源分段Tab切换并展示团队、添加渠道、标签与备注摘要', async () => {
  context.permissions.push('crm:store:library-read', 'crm:store:wecom-notes')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  try {
    api.post.mockResolvedValue({
      ...page,
      directory: true,
      capabilities: { links: false, employees: true, notes: true, teams: true },
      teams: ['西安一区', '杭州二区'],
      tags: ['核心客户', '高意向'],
      employees: [{ id: '1', name: '销售甲', team: '西安一区' }],
      reconciliation: {
        enterprise: 12,
        sales: 8,
        other: 2,
        otherNet: 1,
        pending: 3,
        pendingNet: 1,
        departed: 2,
        salesPairs: 9,
        otherPairs: 2,
        pendingPairs: 3,
      },
      items: [
        {
          ...person,
          myNoteSummary: '重点采购张经理',
          visibleFollowSummary: [
            {
              mine: true,
              employeeName: '销售甲',
              team: '西安一区',
              addedAt: 1766448000000,
              state: 'DIRECTORY_SALES',
              addWay: 1,
              tags: ['核心客户', '高意向'],
              remarkSummary: '重点采购张经理',
            },
          ],
        },
      ],
    })
    wrapper = show()
    await flushPromises()
    expect(wrapper.text()).toContain('西安一区')
    expect(wrapper.text()).toContain('扫描二维码')
    expect(wrapper.text()).toContain('重点采购张经理')
    expect(wrapper.text()).toContain('核心客户')
    const tab = wrapper.findAll('button[role="tab"]').find((b) => b.text().includes('离职待分配'))!
    await tab.trigger('click')
    await flushPromises()
    expect(api.post.mock.calls.at(-1)?.[1].relationState).toBe('UNASSIGNED')
    await wrapper.find('.crm-kpi__toggle').trigger('click')
    expect(wrapper.text()).toContain('展开统计')
  } finally {
    account.user.roles = []
  }
})

it('目录模式切回缓存页签加载期间不闪出好友状态下拉与OTHER裸值，且保持来源Tab不塌陷', async () => {
  context.permissions.push('crm:store:library-read', 'crm:store:wecom-notes')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  const directoryPage = {
    ...page,
    total: 5943,
    directory: true,
    capabilities: { links: false, employees: true, notes: true, teams: true },
    departments: [
      { id: '100', parentId: null, name: '西安战区' },
      { id: '101', parentId: '100', name: '西安市' },
    ],
    employees: [{ id: '1', name: '销售甲', team: '西安市', departmentId: '101' }],
    reconciliation: {
      enterprise: 12,
      sales: 8,
      other: 2,
      otherNet: 1,
      pending: 3,
      pendingNet: 1,
      departed: 2,
      salesPairs: 9,
      otherPairs: 2,
      pendingPairs: 3,
    },
  }
  api.post.mockResolvedValue(directoryPage)
  const shown = ref(true)
  const root = mount({ render: () => h(KeepAlive, () => (shown.value ? h(Directory) : null)) }, {
    global: { plugins: [createPinia(), ElementPlus] },
  })
  try {
    await flushPromises()
    const otherTab = root.findAll('button[role="tab"]').find((b) => b.text().includes('其他账号'))!
    await otherTab.trigger('click')
    await flushPromises()
    expect(api.post.mock.calls.at(-1)?.[1].relationState).toBe('OTHER')
    expect(root.getComponent(ElPagination).props('pageSizes')).toEqual([20, 50, 100, 200])
    api.post.mockClear()
    await root.get('[aria-label="第 298 页"]').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post.mock.calls[0][1]).toMatchObject({ relationState: 'OTHER', page: 298, size: 20 })
    expect(api.post.mock.calls[0][1]).not.toHaveProperty('cursor')

    shown.value = false
    await flushPromises()
    let resolveReload!: (p: typeof directoryPage) => void
    api.post.mockReturnValueOnce(
      new Promise((r) => {
        resolveReload = r
      }),
    )
    shown.value = true
    await flushPromises()
    expect(root.find('[aria-label="好友状态"]').exists()).toBe(false)
    expect(root.text()).not.toContain('OTHER')
    expect(root.text()).not.toContain(person.profile.nickname)
    expect(root.text()).toContain('企业去重客户')
    expect(root.text()).toContain('其他账号')

    resolveReload(directoryPage)
    await flushPromises()
    expect(root.text()).toContain(person.profile.nickname)
    expect(api.post).toHaveBeenCalledTimes(2)
    expect(api.post.mock.calls[1][1]).toEqual(api.post.mock.calls[0][1])
    expect(root.get('.compact-pagination [aria-current="page"]').text()).toBe('298')
    root.getComponent(ElPagination).getComponent(ElSelect).vm.$emit('change', 100)
    await flushPromises()
    expect(api.post).toHaveBeenCalledTimes(3)
    expect(api.post.mock.calls[2][1]).toMatchObject({ relationState: 'OTHER', page: 1, size: 100 })
    expect(root.get('.compact-pagination__pages button:last-child').text()).toBe('60')
  } finally {
    root.unmount()
    account.user.roles = []
  }
})

it('使用部门树筛选并在筛选生效后实时联动上方统计卡片标题与数值', async () => {
  context.permissions.push('crm:store:library-read', 'crm:store:wecom-notes')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  const baseDir = {
    ...page,
    directory: true,
    capabilities: { links: false, employees: true, notes: true, teams: true },
    departments: [
      { id: '100', parentId: null, name: '西安战区' },
      { id: '101', parentId: '100', name: '西安市' },
      { id: '200', parentId: null, name: '广州市' },
    ],
    employees: [
      { id: '1', name: '销售甲', team: '西安市', departmentId: '101' },
      { id: '2', name: '销售乙', team: '广州市', departmentId: '200' },
    ],
    reconciliation: {
      enterprise: 120,
      sales: 100,
      other: 10,
      otherNet: 8,
      pending: 15,
      pendingNet: 12,
      departed: 3,
      salesPairs: 105,
      otherPairs: 10,
      pendingPairs: 15,
    },
  }
  const filteredDir = {
    ...baseDir,
    total: 18,
    reconciliation: {
      enterprise: 18,
      sales: 18,
      other: 0,
      otherNet: 0,
      pending: 0,
      pendingNet: 0,
      departed: 0,
      salesPairs: 20,
      otherPairs: 0,
      pendingPairs: 0,
    },
  }
  api.post.mockResolvedValueOnce(baseDir).mockResolvedValueOnce(filteredDir)
  try {
    wrapper = show()
    await flushPromises()
    expect(wrapper.text()).toContain('企业累计 · 各来源分别去重')
    expect(wrapper.text()).toContain('跟进成员 / 部门')
    expect(wrapper.find('[aria-label="部门"]').exists()).toBe(true)

    await wrapper.get('input[placeholder="客户昵称"]').setValue('张')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('当前筛选统计 · 各来源分别去重')
    expect(wrapper.text()).toContain('已按筛选联动')
    expect(wrapper.text()).toContain('筛选去重客户')
    expect(wrapper.text()).toContain('企微关系 20 条')
  } finally {
    account.user.roles = []
  }
})

it('离职待分配分配按钮严格受 crm:wecom-customer:transfer 权限控制，有权限时展示原离职员工筛选与分配入口', async () => {
  context.permissions.push('crm:store:library-read', 'crm:store:wecom-notes')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  const unassignedDir = {
    ...page,
    directory: true,
    capabilities: { links: false, employees: true, notes: true, teams: true, transfer: true },
    departments: [{ id: '41', parentId: null, name: '东莞市' }],
    reconciliation: {
      enterprise: 10,
      sales: 5,
      other: 0,
      otherNet: 0,
      pending: 5,
      pendingNet: 5,
      departed: 1,
      salesPairs: 5,
      otherPairs: 0,
      pendingPairs: 5,
    },
    items: [
      {
        ...person,
        relationState: 'UNASSIGNED',
        visibleFollowSummary: [
          {
            mine: false,
            employeeName: '梁慧明',
            team: '东莞市',
            addedAt: 1766448000000,
            state: 'UNASSIGNED',
            handoverUserid: 'LiangHuiMing',
          },
        ],
      },
    ],
  }
  api.post.mockResolvedValue(unassignedDir)
  api.get.mockResolvedValue({
    departedOwners: [
      {
        handoverUserid: 'LiangHuiMing',
        handoverName: '梁慧明',
        departmentId: '41',
        departmentName: '东莞市',
        dimissionTime: 1766448000000,
        totalCount: 5,
        pureCount: 5,
        inProgressCount: 0,
      },
    ],
    takeoverAccounts: [
      {
        employeeId: '1',
        employeeName: '销售甲',
        departmentId: '41',
        departmentName: '东莞市',
        userid: 'SaleA',
        primary: true,
      },
    ],
  })
  try {
    // 1) 无 crm:wecom-customer:transfer 权限：隐藏全部离职分配按钮且不请求 context
    wrapper = show()
    await flushPromises()
    const tab = wrapper.findAll('button[role="tab"]').find((b) => b.text().includes('离职待分配'))!
    await tab.trigger('click')
    await flushPromises()
    expect(wrapper.text()).not.toContain('分配所选客户')
    expect(wrapper.text()).not.toContain('按离职员工分配')
    expect(api.get).not.toHaveBeenCalled()
    wrapper.unmount()

    // 2) 授予 crm:wecom-customer:transfer 权限：展示原离职员工筛选与分配按钮
    context.permissions.push('crm:wecom-customer:transfer')
    wrapper = show()
    await flushPromises()
    const tab2 = wrapper.findAll('button[role="tab"]').find((b) => b.text().includes('离职待分配'))!
    await tab2.trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenCalledWith(
      '/crm/wecom/customers/unassigned/context',
      expect.any(Object),
    )
    expect(wrapper.text()).toContain('分配所选客户')
    expect(wrapper.text()).toContain('按离职员工分配')
    expect(wrapper.text()).toContain('分配记录')
    expect(wrapper.text()).toContain('梁慧明')
    expect(wrapper.text()).toContain('东莞市')
  } finally {
    account.user.roles = []
  }
})

it('批量私发消息与一键拉群按钮严格受独立按钮权限控制，并支持已删除/流失感知展示', async () => {
  context.permissions.push('crm:store:library-read', 'crm:store:wecom-notes')
  account.user.roles = ['SUPPLY_BOOTSTRAP_ADMIN']
  const opsPage = {
    ...page,
    directory: true,
    capabilities: {
      links: false,
      employees: true,
      notes: true,
      teams: true,
      transfer: false,
      broadcast: true,
      group: true,
    },
    reconciliation: {
      enterprise: 10,
      sales: 8,
      other: 0,
      otherNet: 0,
      pending: 2,
      pendingNet: 2,
      departed: 1,
      salesPairs: 8,
      otherPairs: 0,
      pendingPairs: 2,
      lost: 2,
      deleted: 1,
      lostPairs: 2,
    },
    items: [
      {
        ...person,
        relationState: 'CUSTOMER_DELETED',
        visibleFollowSummary: [
          {
            mine: false,
            employeeName: '销售甲',
            team: '广州市',
            addedAt: 1766448000000,
            endedAt: 1766534400000,
            lostAt: 1766534400000,
            lostReason: 'CUSTOMER_DELETED',
            state: 'CUSTOMER_DELETED',
          },
        ],
      },
    ],
  }
  api.post.mockResolvedValue(opsPage)
  try {
    // 1) 未授予 broadcast / group 权限：隐藏批量私发与一键拉群按钮，仍可看到「已删除/流失」感知状态
    wrapper = show()
    await flushPromises()
    expect(wrapper.text()).not.toContain('批量私发消息')
    expect(wrapper.text()).not.toContain('一键拉群')
    expect(wrapper.text()).toContain('已删除/流失')
    expect(wrapper.text()).toContain('已被客户删除')
    expect(wrapper.text()).toContain('已确认被删 1 人')
    wrapper.unmount()

    // 2) 授予 broadcast + group 权限：显示批量私发、群发记录、一键拉群、拉群记录与行内拉群入口
    context.permissions.push('crm:wecom-customer:broadcast', 'crm:wecom-customer:group')
    wrapper = show()
    await flushPromises()
    expect(wrapper.text()).toContain('批量私发消息')
    expect(wrapper.text()).toContain('群发记录')
    expect(wrapper.text()).toContain('一键拉群')
    expect(wrapper.text()).toContain('拉群记录')
    const lostTab = wrapper.findAll('button[role="tab"]').find((b) => b.text().includes('已删除/流失'))!
    await lostTab.trigger('click')
    await flushPromises()
    expect(api.post.mock.calls.at(-1)?.[1].relationState).toBe('LOST')
  } finally {
    account.user.roles = []
  }
})
