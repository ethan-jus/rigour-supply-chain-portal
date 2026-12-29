import { stageIdentity } from '@/views/supply-chain/crm/store-detail'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { h, KeepAlive, reactive, ref } from 'vue'
import ElementPlus from 'element-plus'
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
  await wecomCustomers.search({ view: 'MINE', keyword: '合成姓名不记录' }, 20, undefined, signal)
  expect(api.post).toHaveBeenCalledWith(
    '/crm/wecom/customers/query',
    expect.objectContaining({ keyword: '合成姓名不记录' }),
    expect.objectContaining({ cacheBypass: true, signal }),
  )
  await wecomCustomers.detail(person.identityId, 'MINE', undefined, signal)
  expect(api.get.mock.calls[0][0]).toBe('/crm/wecom/customers/9180234456789012346')
  expect(() => wecomCustomers.detail('1/2', 'MINE', undefined, signal)).toThrow()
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
