import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { crmWecomApi } from '@/api/core/crm-wecom'
import CrmStoreContacts from '@/views/supply-chain/crm/CrmStoreContacts.vue'
import { crmStoreContactsApi as api, type StoreContact } from '@/api/core/crm-store-contacts'

vi.mock('@/api/core/business-settings', () => ({
  getEffectiveBizDict: async () => ({items: [
    {dictionaryItemCode:'OWNER', dictionaryItemName:'老板'},
    {dictionaryItemCode:'MANAGER', dictionaryItemName:'店长'},
  ]}),
}))
vi.mock('@/api/core/crm-store-contacts', () => ({
  crmStoreContactsApi: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    addMethod: vi.fn(),
    verify: vi.fn(),
    link: vi.fn(),
    changes: vi.fn(),
  },
}))
vi.mock('@/api/core/crm-wecom', () => ({ crmWecomApi: { storeSummary: vi.fn() } }))
vi.mock('@/api/core/crm-store', () => ({ crmStoreApi: { list: vi.fn() } }))
vi.mock('@/utils/audit-actor', () => ({ auditActorLabel: (id: string) => `操作人 ${id}` }))
const person: StoreContact = {
  id: '10',
  name: '王店长',
  role: '店长',
  primary: true,
  status: 'ACTIVE',
  revision: 1,
  personRevision: 1,
  wecomRelations: [],
  methods: [
    {
      id: '20',
      type: 'PHONE',
      value: '13800000001',
      status: 'PENDING',
      revision: 1,
      verificationMethod: null,
      verifiedAt: null,
      verifiedBy: null,
    },
  ],
}
let page: VueWrapper
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(crmWecomApi.storeSummary).mockResolvedValue({ contacts: 1, phoneContacts: 1, wecomContacts: null, dataStatus: 'NOT_CONNECTED' })
  vi.mocked(api.list).mockResolvedValue([person])
})
afterEach(() => {
  vi.unstubAllGlobals()
  page?.unmount()
  document.body.innerHTML = ''
})
async function setup(editable = true, multiRole = false) {
  page = mount(CrmStoreContacts, {
    props: { storeId: '100', view: 'ALL', editable, multiRole },
    attachTo: document.body,
    global: { plugins: [ElementPlus], stubs: { teleport: true, transition: false } },
  })
  await flushPromises()
}
const button = (label: string) => page.findAll('button').find((b) => b.text() === label)!
it('团队只读联系人不会出现维护操作，查询使用对应权限视图', async () => {
  await setup(false)
  await page.setProps({ view: 'TEAM' })
  await flushPromises()
  expect(api.list).toHaveBeenLastCalledWith('100', 'TEAM', expect.any(AbortSignal))
  expect(page.text()).toContain('待核实')
  expect(button('新增联系人')).toBeUndefined()
  expect(button('编辑关系')).toBeUndefined()
})
it('没有电话也能新建；网络失败重试保留同一请求', async () => {
  await setup(true, true)
  await button('新增联系人').trigger('click')
  await flushPromises()
  await page.find('input[aria-label="姓名或称呼"]').setValue('前台小李')
  await button('老板').trigger('click')
  await page.find('input[aria-label="本店角色"]').setValue('前台')
  await flushPromises()
  vi.mocked(api.create).mockRejectedValueOnce(new Error('网络中断')).mockResolvedValue(person)
  await button('保存').trigger('click')
  await flushPromises()
  await button('保存').trigger('click')
  await flushPromises()
  const calls = vi.mocked(api.create).mock.calls
  expect(calls[0][2]).toEqual(calls[1][2])
  expect(calls[0][2]).toMatchObject({
    phone: null, role: '老板', roles: [{code:'D_OWNER', name:'老板'}, {name:'前台'}],
  })
  expect(calls[0].slice(0, 2)).toEqual(['100', 'ALL'])
})
it('关系失效仍保留电话和历史，并禁止继续核验或补电话', async () => {
  vi.mocked(api.list).mockResolvedValue([{ ...person, status: 'LEFT', primary: false }])
  await setup()
  expect(page.text()).toContain('离职 / 关系失效')
  expect(page.text()).toContain('13800000001')
  expect(button('补联系方式')).toBeUndefined()
  expect(button('核验 / 标记失效')).toBeUndefined()
  expect(button('变更记录')).toBeDefined()
})
it('切换门店后拒绝迟到的旧联系人响应', async () => {
  let finish!: (value: StoreContact[]) => void
  vi.mocked(api.list).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  await setup()
  vi.mocked(api.list).mockResolvedValue([])
  await page.setProps({ storeId: '200' })
  await flushPromises()
  finish([person])
  await flushPromises()
  expect(page.text()).not.toContain('王店长')
  expect(page.text()).toContain('尚未登记联系人')
})

it('无电话的企微联系人显示官方标识但不渲染电话占位行，重复销售关系只计一人', async () => {
  const relation = { employeeId: '2', employeeName: '张三', status: 'ACTIVE', addedAt: '2026-11-17T08:00:00Z' }
  vi.mocked(api.list).mockResolvedValue([{ ...person, methods: [], wecomRelations: [relation, { ...relation, employeeId: '3', employeeName: '李四' }] }])
  vi.mocked(crmWecomApi.storeSummary).mockResolvedValue({ contacts: 1, phoneContacts: 0, wecomContacts: 1, dataStatus: 'PARTIAL' })
  await setup()
  expect(page.text()).not.toContain('未留电话')
  expect(page.find('img.wecom-logo').exists()).toBe(true)
  expect(page.find('.contact-filters').text()).toContain('企微 1')
  expect(page.find('.contact-filters').text()).toContain('有电话 0')
  expect(page.find('.contact').text()).toContain('状态待更新')
  expect(page.find('.contact').text()).not.toContain('张三')
  expect(page.find('.contact').text()).not.toContain('李四')
})

it('多角色在单行展示，变更顺序同时调整兼容首项并保留停用编码', async () => {
  const roles = [{code:'D_MANAGER',name:'店长'},{code:'D_ARCHIVED',name:'历史职务'}]
  vi.mocked(api.list).mockResolvedValue([{...person, roles}])
  await setup(true, true)
  expect(page.findAll('.contact')).toHaveLength(1)
  expect(page.find('.contact').text()).toContain('历史职务')
  await button('编辑关系').trigger('click')
  await flushPromises()
  await button('店长').trigger('click')
  await button('店长').trigger('click')
  await page.get('textarea').setValue('现场核实')
  await button('保存').trigger('click')
  await flushPromises()
  expect(api.update).toHaveBeenCalledWith('100','ALL','10',expect.objectContaining({
    role:'历史职务',roles:[roles[1],roles[0]],revision:1,personRevision:1,
  }))
})

it('邮箱按文本呈现，非电话不提供拨通，未知类型只读', async () => {
  const mail = { ...person.methods[0], type: 'EMAIL' as const, value: 'Test+1@sub.example.com' }
  vi.mocked(api.list).mockResolvedValue([{ ...person, methods: [mail, { ...mail, id: '99', type: 'FUTURE' as 'EMAIL' }] }])
  await setup()
  expect(page.text()).toContain('邮箱 Test+1@sub.example.com')
  expect(page.text()).toContain('其他联系方式')
  expect(page.findAll('.contact-channel button')).toHaveLength(1)
  expect(button('核验 / 标记失效')).toBeUndefined()
  await button('标记失效').trigger('click')
  await flushPromises()
  expect(page.text()).not.toContain('已拨通')
  expect(page.text()).not.toContain('已确认可用')
})
it('新建校验单地址并支持只留邮箱', async () => {
  await setup()
  await button('新增联系人').trigger('click')
  await flushPromises()
  await page.find('input[aria-label="姓名或称呼"]').setValue('小李')
  await button('老板').trigger('click')
  const email = page.find('input[aria-label="邮箱"]')
  await email.setValue('a@x.com,b@x.com')
  await button('保存').trigger('click')
  expect(api.create).not.toHaveBeenCalled()
  await email.setValue(' Li+1@sub.example.com ')
  await button('保存').trigger('click')
  await flushPromises()
  expect(vi.mocked(api.create).mock.calls[0][2]).toMatchObject({ phone: null, email: 'Li+1@sub.example.com', role: '老板', roles: [{ code: 'D_OWNER', name: '老板' }] })
})

it('局域网 HTTP 下默认单选替换旧角色，同时保留字典编码和首项', async () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
  await setup()
  await button('编辑关系').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('当前仅支持单选')
  await button('老板').trigger('click')
  await page.get('textarea').setValue('现场核实')
  await button('保存').trigger('click')
  await flushPromises()
  expect(api.update).toHaveBeenCalledWith('100', 'ALL', '10', expect.objectContaining({
    requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    role: '老板', roles: [{ code: 'D_OWNER', name: '老板' }],
  }))
})

it('未开多选时保护已有兼任角色', async () => {
  const roles = [{ code: 'D_MANAGER', name: '店长' }, { code: 'D_OWNER', name: '老板' }]
  vi.mocked(api.list).mockResolvedValue([{ ...person, roles }])
  await setup()
  await button('编辑关系').trigger('click')
  await flushPromises()
  expect(button('老板').attributes('disabled')).toBeDefined()
  await page.get('textarea').setValue('保留角色')
  await button('保存').trigger('click')
  await flushPromises()
  expect(api.update).toHaveBeenCalledWith('100', 'ALL', '10', expect.objectContaining({ role: '店长', roles }))
})
