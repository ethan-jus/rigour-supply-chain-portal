import { createPinia } from 'pinia'
import { reactive } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { sourceLinks } from '@/api/core/crm-source-link'
import { mount, flushPromises } from '@vue/test-utils'
import { beforeEach, expect, it, vi } from 'vitest'
import ElementPlus from 'element-plus'
import FeedbackHost from '@/components/FeedbackHost.vue'
import { clearNotices } from '@/utils/feedback-state'
beforeEach(() => {
  const host = mount(FeedbackHost)
  return () => { host.unmount(); clearNotices() }
})
import View from '@/views/supply-chain/crm/CrmCustomerManagementView.vue'
const mocks = vi.hoisted(() => ({
  route: { query: {} as Record<string, string> },
  list: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}))
vi.mock('vue-router', () => ({
  useRoute: () => mocks.route,
  useRouter: () => ({ push: vi.fn(), replace: async ({ query }: typeof mocks.route) => { mocks.route.query = query } }),
}))
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: () => true }),
}))
vi.mock('@/api/core/crm', () => ({
  getInternalCrmCustomers: mocks.list,
  getInternalCrmCustomerCreators: async () => ['原始创建人'],
  getInternalCrmCustomer: mocks.detail,
  getCrmCustomerTypes: async () => ({ items: [] }),
  getAllCrmCustomerAreas: async () => [],
  createInternalCrmCustomer: mocks.create,
  updateInternalCrmCustomer: mocks.update,
  deleteInternalCrmCustomer: mocks.remove,
}))
vi.mock('@/api/core/customer-responsibility', () => ({ responsibilityEmployees: async () => [] }))
vi.mock('@/utils/business-dictionary', () => ({
  businessDictionaryOptions: () => [],
  businessDictionaryLabel: (_m: string, _d: string, code: string) => code,
  loadBusinessDictionaries: async () => {},
}))
const row = {
  id: 1,
  customerName: '验证门店',
  loginAccount: 'store-account',
  statusCode: 'ACTIVE',
  revision: 0,
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.route = reactive({ query: { customerCode: '34385' } })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  mocks.list.mockResolvedValue({ total: 1, items: [row] })
  mocks.detail.mockResolvedValue(row)
})
function mountView(pinia = createPinia()) {
  return mount(View, {
    attachTo: document.body,
    global: {
      plugins: [pinia, ElementPlus],
      stubs: {
        RouterLink: { props: ['to'], template: '<a :data-store="to.query.storeId"><slot /></a>' },
        DhbPageSyncButton: { template: '<button>同步客户</button>' },
        CustomerResponsibilityDrawer: true,
        CustomerShippingAddresses: true,
      },
    },
  })
}
it('展开日期条件后与模糊账号一起查询，重置清除全部条件并忽略旧编码参数', async () => {
  const w = mountView()
  await flushPromises()
  expect(mocks.list.mock.lastCall?.[0]).not.toHaveProperty('customerCode')
  expect(w.find('#customer-extra-filters').isVisible()).toBe(false)
  const button = (text: string) => w.findAll('button').find((b) => b.text() === text)!
  await button('展开').trigger('click')
  expect(w.find('#customer-extra-filters').isVisible()).toBe(true)
  await w.get('input[placeholder="客户名称"]').setValue('验证')
  await w.get('input[placeholder="客户账号"]').setValue('account')
  w.findComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', [
    '2026-09-04',
    '2026-09-15',
  ])
  await button('查询').trigger('click')
  await flushPromises()
  expect(mocks.list).toHaveBeenLastCalledWith(
    expect.objectContaining({
      customerName: '验证',
      loginAccount: 'account',
      createdFrom: '2026-09-04',
      createdTo: '2026-09-15',
      begin: 0,
      sortBy: 'businessCreatedAt',
      sortDirection: 'desc',
    }),
  )
  await button('收起').trigger('click')
  expect(w.find('#customer-extra-filters').isVisible()).toBe(false)
  await button('重置').trigger('click')
  await flushPromises()
  expect(mocks.list).toHaveBeenLastCalledWith(
    expect.objectContaining({
      customerName: undefined,
      loginAccount: undefined,
      createdFrom: undefined,
      createdTo: undefined,
    }),
  )
  w.unmount()
})
it('从 BI 直达时只读该订货客户，关闭详情保留定位，返回列表恢复分页查询', async () => {
  mocks.route.query = { customerId: '8100000000000000003' }
  const target = { ...row, id: mocks.route.query.customerId, customerName: '分店原始订货档' }
  mocks.detail.mockResolvedValue(target)
  const w = mountView()
  await flushPromises()
  expect(mocks.list).not.toHaveBeenCalled()
  expect(mocks.detail).toHaveBeenCalledExactlyOnceWith(target.id)
  expect(w.get('.located-record-filter').text()).toContain(target.customerName)
  expect(w.get('.located-record-row').text()).toContain(target.customerName)
  expect(w.get('.detail-shell h2').text()).toBe(target.customerName)
  await w.get('[aria-label="关闭客户详情"]').trigger('click')
  await flushPromises()
  expect(w.get('.located-record-row').text()).toContain(target.customerName)
  await w.get('.return-to-list').trigger('click')
  await flushPromises()
  expect(mocks.route.query.customerId).toBeUndefined()
  expect(mocks.list).toHaveBeenCalledTimes(1)
  expect(w.find('.located-record-row').exists()).toBe(false)
  expect(w.get('.customer-name-link').text()).toBe(row.customerName)
  w.unmount()
})

it('慢列表与慢详情均不能覆盖新直达的客户', async () => {
  let finishList!: (data: unknown) => void
  let finishDetail!: (data: unknown) => void
  mocks.list.mockImplementationOnce(() => new Promise(resolve => { finishList = resolve }))
  mocks.detail.mockImplementationOnce(() => new Promise(resolve => { finishDetail = resolve }))
  const w = mountView()
  await flushPromises()
  mocks.route.query = { customerId: '51' }
  await flushPromises()
  mocks.detail.mockResolvedValue({ ...row, id: '52', customerName: '最后一站' })
  mocks.route.query = { customerId: '52' }
  await flushPromises()
  finishList({ items: [row], total: 1 })
  finishDetail({ ...row, id: '51', customerName: '上一站' })
  await flushPromises()
  expect(w.get('.located-record-row').text()).toContain('最后一站')
  expect(w.get('.detail-shell h2').text()).toBe('最后一站')
  expect(w.text()).not.toContain('上一站')
  w.unmount()
})

it('通过高亮客户名称打开详情，操作区不再重复提供详情按钮', async () => {
  const w = mountView()
  await flushPromises()
  expect(w.findAll('button').filter((b) => b.text() === '详情')).toHaveLength(0)
  await w.get('.customer-name-link').trigger('click')
  await flushPromises()
  expect(mocks.detail).toHaveBeenCalledWith(1)
  expect(w.text()).toContain('客户详情')
  w.unmount()
})

it('复制客户名称只写入剪贴板，不打开详情', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const w = mountView()
  await flushPromises()
  await w.get('[aria-label="复制客户名称"]').trigger('click')
  await flushPromises()
  expect(writeText).toHaveBeenCalledWith('验证门店')
  expect(mocks.detail).not.toHaveBeenCalled()
  w.unmount()
})

it('客户账号、关联状态和树形地区独立筛选，同步时间排序交给后端', async () => {
  const w = mountView()
  await flushPromises()
  await w.get('input[placeholder="客户账号"]').setValue('343')
  w.findAllComponents({ name: 'ElSelect' })
    .find((c) => c.props('placeholder') === '订货宝关联状态')!
    .vm.$emit('update:modelValue', 'UNLINKED')
  const region = w.findComponent({ name: 'ElTreeSelect' })
  expect(region.props('checkStrictly')).toBe(true)
  region.vm.$emit('update:modelValue', 'ZJ')
  await w
    .findAll('button')
    .find((b) => b.text() === '查询')!
    .trigger('click')
  await flushPromises()
  expect(mocks.list).toHaveBeenLastCalledWith(
    expect.objectContaining({
      loginAccount: '343',
      dhbLinkStatus: 'UNLINKED',
      regionCode: 'ZJ',
    }),
  )
  w.findComponent({ name: 'ElTable' }).vm.$emit('sort-change', {
    prop: 'syncedAt',
    order: 'ascending',
  })
  await flushPromises()
  expect(mocks.list).toHaveBeenLastCalledWith(
    expect.objectContaining({ sortBy: 'syncedAt', sortDirection: 'asc', begin: 0 }),
  )
  await w
    .findAll('button')
    .find((b) => b.text() === '重置')!
    .trigger('click')
  await flushPromises()
  expect(mocks.list).toHaveBeenLastCalledWith(
    expect.objectContaining({
      loginAccount: undefined,
      dhbLinkStatus: undefined,
      regionCode: undefined,
    }),
  )
  w.unmount()
})

it.each(['新增', '编辑'])('%s 的必填项缺失时不发送保存请求，新增默认启用', async (action) => {
  const w = mountView()
  await flushPromises()
  await w
    .findAll('button')
    .find((b) => b.text() === action)!
    .trigger('click')
  await flushPromises()
  const editor = w.findAllComponents({ name: 'ElForm' }).find((c) => c.props('rules'))!
  expect(Object.keys(editor.props('rules'))).toEqual(
    expect.arrayContaining([
      'customerName',
      'loginAccount',
      'customerTypeCode',
      'statusCode',
      'regionCode',
      'ownerEmployeeCode',
    ]),
  )
  if (action === '新增') expect(editor.props('model').statusCode).toBe('ACTIVE')
  const dialog = w
    .findAllComponents({ name: 'ElDialog' })
    .find((component) => component.props('title') === (action === '编辑' ? '编辑客户' : '新增客户'))!
  await dialog
    .findAll('button')
    .find((b) => b.text() === '保存')!
    .trigger('click')
  await flushPromises()
  expect(mocks.create).not.toHaveBeenCalled()
  expect(mocks.update).not.toHaveBeenCalled()
  await vi.waitFor(() => expect(document.body.textContent).toContain(
    action === '新增' ? '请输入客户名称' : '请选择客户类型',
  ))
  w.unmount()
})

it('客户列表和详情展示账号及关联状态，不展示来源编码', async () => {
  const linked = { ...row, loginAccount: '15232814753', dhbLinked: true }
  mocks.list.mockResolvedValue({ total: 1, items: [linked] })
  mocks.detail.mockResolvedValue(linked)
  const w = mountView()
  await flushPromises()
  expect(w.text()).toContain('15232814753')
  expect(w.text()).toContain('已关联')
  expect(w.text()).not.toContain('订货宝客户编码')
  await w.get('.customer-name-link').trigger('click')
  await flushPromises()
  expect(w.findComponent({ name: 'ElDrawer' }).text()).toContain('15232814753')
  expect(w.findComponent({ name: 'ElDrawer' }).text()).not.toContain('订货宝客户编码')
  w.unmount()
})
it('删除确认显示客户名称，取消不会删除客户', async () => {
  const w = mountView()
  await flushPromises()
  await w.findAll('button').find((b) => b.text() === '删除')!.trigger('click')
  await flushPromises()
  const dialog = document.body.querySelector('.el-message-box')!
  expect(dialog.textContent).toContain('确定删除客户“验证门店”吗？')
  const cancel = [...dialog.querySelectorAll('button')].find((b) => b.textContent?.trim() === '取消')!
  cancel.click()
  await flushPromises()
  expect(mocks.remove).not.toHaveBeenCalled()
  w.unmount()
})

it('旧档只对已核准本店显示只读跳转，权限变化立即清除', async () => {
  vi.stubEnv('VITE_CRM_STORE_DETAIL_ENABLED','true')
  vi.stubEnv('VITE_CRM_STORE_SOURCES_ENABLED','true')
  const pinia = createPinia()
  const permissions = ['crm:store:source-read', 'crm:store:library-read', 'crm:customer:read']
  const auth = useAuthStore(pinia)
  auth.user = { id: 'admin', tenantId: 'sample', permissions } as NonNullable<typeof auth.user>
  useSupplyAuthorizationStore(pinia).$patch({ context: { mode: 'ACTIVE', version: 1, permissions } })
  const capabilities = vi.spyOn(sourceLinks, 'capabilities').mockResolvedValue({ enabled: true, generate: false })
  const lookup = vi.spyOn(sourceLinks, 'lookup').mockResolvedValue([
    { customerId: '1', storeId: '999', name: '测试门店', address: '测试街道' },
  ])
  mocks.list.mockResolvedValue({ total: 2, items: [row, { ...row, id: 2, customerName: '未核样本' }] })
  const page = mountView(pinia)
  try {
    await flushPromises()
    expect(lookup).toHaveBeenCalledWith({ customerIds: ['1', '2'] })
    expect(page.findAll('.unified-links')).toHaveLength(1)
    expect(page.findAll('[data-store="999"]')).toHaveLength(1)
    expect(page.get('[data-store="999"]').text()).toBe('测试门店')
    expect(page.get('.unified-links').text()).toBe('已归店门店 999')
    expect(page.text()).toContain('原档详情')
    auth.user = null
    await flushPromises()
    expect(page.find('[data-store="999"]').exists()).toBe(false)
    expect(page.text()).not.toContain('门店 999')
    expect(page.text()).not.toContain('原档详情')
  } finally {
    page.unmount()
    lookup.mockRestore()
    capabilities.mockRestore()
    vi.unstubAllEnvs()
  }
})
