import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import ElementPlus, { ElPagination, ElSelect } from 'element-plus'
import { createPinia } from 'pinia'
import Directory from '@/views/supply-chain/crm/PersonDirectoryView.vue'
import { directoryApi } from '@/api/core/person-directory'
import { setContactJump } from '@/views/supply-chain/crm/contact-jump'
import { constantRoutes } from '@/router/routes'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), push: vi.fn() }))
const account = reactive({ user: { id: '100', tenantId: 'tenant', roles: [] as string[] } })
const context = reactive({
  mode: 'ACTIVE',
  version: 1,
  permissions: ['crm:person:read', 'crm:pool:private-read'],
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
  useRouter: () => ({ push: api.push }),
}))

const shop = {
  storeId: '9180234456789012345',
  storeName: '测试西安店',
  roles: ['店长', '采购'],
  primary: true,
  ownerDisplayName: '示例业务员',
  changes: [],
  wecomState: 'SELF',
}
const person = {
  contactId: '9180234456789012346',
  name: '示例联系人',
  contactUpdatedAt: '2026-12-23T00:00:00Z',
  stores: [shop],
  channels: ['WECOM'],
  methods: [],
  phoneState: 'NONE',
  wecomState: 'SELF',
  visibleStoreCount: 1,
}
const page = {
  items: [person],
  total: 1,
  asOf: 1000,
  expiresAt: 61000,
  unit: 'PERSON',
  capabilities: { wecom: true, email: false },
  cities: [],
  owners: [],
  dataStatus: 'READY',
}
const show = () => mount(Directory, { global: { plugins: [createPinia(), ElementPlus] } })
let wrapper: ReturnType<typeof show>
beforeEach(() => {
  vi.resetAllMocks()
  account.user = { ...account.user }
  api.post.mockResolvedValue(page)
  api.get.mockResolvedValue(page)
  context.permissions = ['crm:person:read', 'crm:pool:private-read']
})
afterEach(() => {
  wrapper?.unmount()
  vi.useRealTimers()
})
it('registers an independent guarded route', () => {
  const route = constantRoutes
    .find((r) => r.path === '/supply-chain')
    ?.children?.find((r) => r.path === 'crm/people/directory')
  expect(route?.meta).toMatchObject({
    permission: 'crm:person:read',
    routeKey: 'supply.crm.people.directory',
  })
})
it('keeps the keyword out of URLs and uses exact decimal keys', async () => {
  const signal = new AbortController().signal
  await directoryApi.search({ view: 'MINE', keyword: '合成姓名不记录' }, 20, 3, signal)
  expect(api.post).toHaveBeenCalledWith(
    '/crm/people/query',
    { view: 'MINE', keyword: '合成姓名不记录', size: 20, page: 3 },
    expect.objectContaining({ cacheBypass: true, signal }),
  )
  await directoryApi.detail(person.contactId, 'MINE', 'detail-token', signal)
  expect(api.get.mock.calls[0][0]).toBe('/crm/people/9180234456789012346')
  expect(api.get.mock.calls[0][1].params).toEqual({ view: 'MINE', cursor: 'detail-token' })
  expect(() => directoryApi.detail('1/2', 'MINE', undefined, signal)).toThrow()
})
it('联系人可从首页直达第 298 页，切换每页条数后保留筛选并回到首页', async () => {
  api.post.mockResolvedValue({ ...page, total: 5943 })
  wrapper = show()
  await flushPromises()
  await wrapper.get('input[placeholder="称呼或门店名"]').setValue('西安')
  await wrapper.get('form').trigger('submit')
  await flushPromises()
  expect(wrapper.getComponent(ElPagination).props('pageSizes')).toEqual([20, 50, 100, 200])
  expect(wrapper.findAll('.compact-pagination__pages button').map((b) => b.text())).toEqual([
    '1', '2', '3', '298',
  ])
  api.post.mockClear()
  await wrapper.get('[aria-label="第 298 页"]').trigger('click')
  await flushPromises()
  expect(wrapper.get('.compact-pagination [aria-current="page"]').text()).toBe('298')
  expect(wrapper.get('.compact-pagination .btn-next').attributes('disabled')).toBeDefined()
  await wrapper.get('input[placeholder="称呼或门店名"]').setValue('未提交的新条件')
  wrapper.getComponent(ElPagination).getComponent(ElSelect).vm.$emit('change', 200)
  await flushPromises()
  expect(api.post.mock.calls.map(([, query]) => query)).toEqual([
    { view: 'MINE', keyword: '西安', page: 298, size: 20 },
    { view: 'MINE', keyword: '西安', page: 1, size: 200 },
  ])
  expect(wrapper.get('.compact-pagination [aria-current="page"]').text()).toBe('1')
  expect(wrapper.get('.compact-pagination__pages button:last-child').text()).toBe('30')
})
it('联系人总数减少导致目标页越界时，重新请求当前末页', async () => {
  api.post.mockResolvedValueOnce({ ...page, total: 5943 })
    .mockResolvedValueOnce({ ...page, items: [], total: 41 })
    .mockResolvedValueOnce({ ...page, total: 41 })
  wrapper = show()
  await flushPromises()
  await wrapper.get('[aria-label="第 298 页"]').trigger('click')
  await flushPromises()
  expect(api.post.mock.calls.map(([, query]) => query.page)).toEqual([1, 298, 3])
  expect(wrapper.get('.compact-pagination [aria-current="page"]').text()).toBe('3')
  expect(wrapper.text()).toContain(person.name)
})
it('从门店跳到联系人只定位该人，关详情后仍可点开，截止时连同列表定位一起清除', async () => {
  vi.useFakeTimers()
  setContactJump(account.user, person.contactId, 'MINE', context.version, Date.now() + 12000)
  wrapper = show()
  await flushPromises()
  expect(api.post).not.toHaveBeenCalled()
  expect(wrapper.get('.located-record-row').text()).toContain(person.name)
  expect(wrapper.get('.located-record-row').text()).toContain(shop.storeName)
  wrapper.getComponent({ name: 'ElDrawer' }).vm.$emit('close')
  await flushPromises()
  expect(wrapper.find('.crm-drawer__shell').exists()).toBe(false)
  await vi.advanceTimersByTimeAsync(8000)
  await wrapper.get('.located-record-row .person-cell__name').trigger('click')
  await flushPromises()
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(wrapper.find('.crm-drawer__shell').exists()).toBe(true)
  await vi.advanceTimersByTimeAsync(4001)
  expect(wrapper.text()).not.toContain(person.name)
  expect(wrapper.text()).toContain('来源授权已到期')
  expect(api.post).not.toHaveBeenCalled()
})

it('allows people without phones and opens a fresh detail response', async () => {
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('无号码')
  expect(wrapper.text()).toContain('店长、采购')
  expect(wrapper.text()).toContain('本人已加')
  await wrapper
    .findAll('button')
    .find((b) => b.text() === '详情')!
    .trigger('click')
  await flushPromises()
  expect(api.get.mock.calls[0][0]).toContain(person.contactId)
  expect(wrapper.text()).toContain('联系人详情')
  context.version++
  await flushPromises()
  expect(wrapper.text()).not.toContain(person.name)
})
it('does not query when only the legacy permission is present', async () => {
  context.permissions = ['crm:customer:read', 'crm:pool:private-read']
  wrapper = show()
  await flushPromises()
  expect(api.post).not.toHaveBeenCalled()
  expect(wrapper.text()).toContain('暂无可查看的客户范围')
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
  expect(wrapper.text()).not.toContain(person.name)
  expect(api.post.mock.calls[0][2].signal.aborted).toBe(true)
})
it('clears expired results and does not treat expiry as an empty city', async () => {
  api.post.mockResolvedValue({ ...page, expiresAt: page.asOf })
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('重新查询')
  expect(wrapper.text()).not.toContain(person.name)
})
it('distinguishes normal empty results from rejected access', async () => {
  api.post.mockResolvedValue({ ...page, items: [], total: 0, dataStatus: 'NOT_CONNECTED' })
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('尚未关联企微客户')
  expect(wrapper.text()).not.toContain('企微尚未接入')
  expect(wrapper.text()).toContain('暂无符合条件的联系人')
  api.post.mockRejectedValueOnce({ response: { status: 403 } })
  await wrapper.find('form').trigger('submit')
  await flushPromises()
  expect(wrapper.text()).toContain('核对授权')
})

it.each([false, true])('团队门店跳转同时需要私海页权 %s', async privateRead => {
  context.permissions = ['crm:person:read', 'crm:pool:team-read']
  if (privateRead) context.permissions.push('crm:pool:private-read')
  wrapper = show()
  await flushPromises()
  if (privateRead) {
    await wrapper.findAll('button[role="tab"]').find((b) => b.text() === '团队门店')!.trigger('click')
    await flushPromises()
  }
  await wrapper.findAll('button').find(b => b.text() === '详情')!.trigger('click')
  await flushPromises()
  const jump = wrapper.findAll('button').find(b => b.text() === shop.storeName)
  expect(!!jump).toBe(privateRead)
  if (jump) {
    await jump.trigger('click')
    expect(api.push).toHaveBeenCalledWith({path:'/supply-chain/crm/stores/mine',query:{storeId:shop.storeId,team:'1'}})
  }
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
    api.post.mockResolvedValueOnce({ ...page, items: [{ ...person, stores: [{ ...shop, ownershipState: state, ownerDisplayName: undefined }] }] })
    wrapper = show()
    await flushPromises()
    expect(wrapper.text()).toContain(label)
    const jump = wrapper.findAll('button').find(b => b.text() === shop.storeName)
    expect(jump).toBeDefined()
    await jump!.trigger('click')
    expect(api.push).toHaveBeenCalledWith({ path: '/supply-chain/crm/stores/library', query: { storeId: shop.storeId } })
  } finally {
    account.user.roles = []
  }
})

it('失焦不打断阅读，满一分钟之前自动复核列表和当前联系人', async () => {
  vi.useFakeTimers()
  wrapper = show()
  await flushPromises()
  await wrapper.findAll('button').find(b => b.text() === '详情')!.trigger('click')
  await flushPromises()
  window.dispatchEvent(new Event('blur'))
  await vi.advanceTimersByTimeAsync(61000)
  expect(api.post).toHaveBeenCalledTimes(2)
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(wrapper.text()).toContain(person.name)
  expect(wrapper.text()).toContain('联系人详情')
  expect(wrapper.text()).not.toContain('结果已清空')
  api.post.mockRejectedValueOnce({ response: { status: 403 } })
  await vi.advanceTimersByTimeAsync(55000)
  expect(wrapper.text()).not.toContain(person.name)
  expect(wrapper.text()).toContain('核对授权')
})

it('后台不轮询，过期不展示旧结果，回来自动用原查询刷新', async () => {
  vi.useFakeTimers()
  wrapper = show()
  await flushPromises()
  const hidden = vi.spyOn(document, 'hidden', 'get')
  try {
    hidden.mockReturnValue(true)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(61000)
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(wrapper.text()).not.toContain(person.name)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    await flushPromises()
    expect(api.post).toHaveBeenCalledTimes(2)
    expect(api.post.mock.calls[1][1]).toEqual(api.post.mock.calls[0][1])
    expect(wrapper.text()).toContain(person.name)
  } finally { hidden.mockRestore() }
})

it('续查尚未返回时遵守硬期限，换账号后迟到结果不会重新出现', async () => {
  vi.useFakeTimers()
  wrapper = show()
  await flushPromises()
  let resolve!: (value: typeof page) => void
  api.post.mockReturnValueOnce(new Promise(r => { resolve = r }))
  await vi.advanceTimersByTimeAsync(56000)
  expect(wrapper.text()).toContain(person.name)
  await vi.advanceTimersByTimeAsync(5000)
  expect(wrapper.text()).not.toContain(person.name)
  context.version++
  resolve(page)
  await flushPromises()
  expect(api.post.mock.calls[1][2].signal.aborted).toBe(true)
  expect(wrapper.text()).not.toContain(person.name)
})

it('展示多维KPI概览、城市与合作拜访维度，支持KPI快捷筛选与收起', async () => {
  api.post.mockResolvedValue({
    ...page,
    roles: ['店长', '采购', '老板'],
    stats: {
      totalPeople: 12,
      withPhone: 9,
      wecomConnected: 6,
      visibleStores: 15,
      cooperatedPeople: 5,
      multiStorePeople: 3,
      primaryPeople: 8,
    },
    items: [
      {
        ...person,
        stores: [
          {
            ...shop,
            city: '西安市',
            cooperationStatus: 'COOPERATED',
            lastVisitAt: '2026-12-20T04:30:00Z',
          },
        ],
      },
    ],
  })
  wrapper = show()
  await flushPromises()
  expect(wrapper.text()).toContain('西安市')
  expect(wrapper.text()).toContain('已合作')
  expect(wrapper.text()).toContain('拜访 2026-12-20')
  expect(wrapper.text()).toContain('主联系人 8 · 多店 3')
  const phoneKpi = wrapper.findAll('.crm-kpi__cell').find((b) => b.text().includes('可电话联系'))!
  await phoneKpi.trigger('click')
  await flushPromises()
  expect(api.post.mock.calls.at(-1)?.[1].channel).toBe('PHONE')
  const coopKpi = wrapper.findAll('.crm-kpi__cell').find((b) => b.text().includes('合作门店联系人'))!
  await coopKpi.trigger('click')
  await flushPromises()
  expect(api.post.mock.calls.at(-1)?.[1].cooperationStatus).toBe('COOPERATED')
  await wrapper.find('.crm-kpi__toggle').trigger('click')
  expect(wrapper.text()).toContain('展开统计')
})
