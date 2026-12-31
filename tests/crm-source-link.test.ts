import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DOMWrapper, mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import Preview from '@/views/supply-chain/crm/StoreMatchPreview.vue'
import Lookup from '@/views/supply-chain/crm/SourceLookup.vue'
import Sources from '@/views/supply-chain/crm/StoreSourceList.vue'
import Rehearsal from '@/views/supply-chain/crm/StoreRehearsal.vue'
import type { StoreOrder, StoreRehearsal, StoreSource } from '@/api/core/crm-source-link'
import { ElSelect } from 'element-plus'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), denied: new Set<string>() }))
vi.mock('@/api/core/client', () => ({ apiClient: api }))
vi.mock('@/utils/feedback', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ user: { id: 'u', tenantId: 't' }, hasPermission: (p: string) => !api.denied.has(p) }),
}))
const source = {
  customerId: '74', customerCode: 'CURRENT', sourceCode: 'DHB17', branch: '', linkId: null,
  revision: 0, linkedStoreId: null, writable: true, approvableStores: ['6'], customerName: '旧档测试馆',
  fromMs: 100, untilMs: 8000,
}
const row = {
  id: 'item1', state: 'RECOMMEND', reason: 'MULTIPLE_SIGNALS', version: 'a'.repeat(64), orders: 2,
  fromMs: 100, untilMs: 8000, candidates: [{ storeId: '6', name: '测试馆', address: '测试街 1 号', reasons: ['ADDRESS'] }],
}
const order: StoreOrder = {
  number: 'X01', customerId: '74', historicalCode: 'OLD', currentCode: 'CURRENT', at: 100, bucket: 'SUBMITTED',
  mapping: 'PENDING', storeId: null, changedCode: true, multipleSources: false, payable: 200, paid: 150, unpaid: 50,
  department: 'PUBLISHED_CITY', biBasis: 'REVIEW', discrepancy: false, paidDelta: 0, unpaidDelta: 0, shipments: 1, refunds: 0,
  refunded: 0, funds: null, payments: [{ number: 'R17', status: 'CHECKED', amount: 150, hasDepartment: true,
    biBasis: 'REVIEW', discrepancy: false }],
}
const report: StoreRehearsal = {
  buckets: { SUBMITTED: 1, COMPLETED: 1, CANCELLED: 0, DRAFT: 0, DELETED: 0, SOFT_DELETED: 0 },
  ledgerOrders: { PUBLISHED_CITY: { count: 1, amount: 200 }, REGISTER: { count: 1, amount: 200 } },
  biOrders: { REVIEW: { count: 2, amount: 400 } }, ledgerPayments: { PAYMENT: { count: 2, amount: 300 } },
  biPayments: { REVIEW: { count: 2, amount: 300 } }, payable: 400, paid: 300, unpaid: 100, unallocatedFunds: null,
  draftPayments: 0, discrepancies: 0, orders: [order, { ...order, number: 'X02', customerId: '75', historicalCode: 'CURRENT',
    bucket: 'COMPLETED', changedCode: false, multipleSources: true, mapping: 'SPLIT' }],
}
const global = () => ({ plugins: [createPinia(), ElementPlus], stubs: { ReviewCards: true } })
const show = (code = '610100') => mount(Preview, {
  props: { areas: [{ code, name: '城市', parentCode: null, regionCode: null, level: 'PREFECTURE' as const }],
    employeeBound: false, pilot: { enabled: true, generate: true } }, global: global(),
})
const root = '/crm/matches/source-links'
const button = (v: VueWrapper | DOMWrapper<HTMLElement>, name: string) => v.findAll('button').find(b => b.text() === name)!
const batch = { status: 'READY', watermark: '1', total: 1, rule: 'test', items: [row] }
beforeEach(() => {
  api.get.mockReset().mockImplementation(async path => path.endsWith('/rehearsal') ? report : batch)
  api.post.mockReset().mockResolvedValue({ item1: source })
  api.denied = new Set(['crm:match:case-read'])
})
afterEach(() => { document.body.innerHTML = '' })

it.each([false, true])('无员工管理员核准或撤回必须携带试算版本、关联版本和人工依据，撤回=%s', async revoke => {
  const state = revoke ? { ...source, linkId: 'approved', linkedStoreId: '6', revision: 1 } : source
  api.post.mockResolvedValueOnce({ item1: state }).mockResolvedValueOnce(true)
  const view = show()
  await flushPromises()
  expect(view.text()).toContain('CURRENT / DHB17')
  expect(view.text()).toContain('回款 1 笔 / 150.00 元')
  expect(view.text()).toContain('生成西安试算')
  await button(view, revoke ? '撤回绑定' : '核准绑定').trigger('click')
  await flushPromises()
  const dialog = new DOMWrapper(document.body)
  const submit = button(dialog, revoke ? '确认撤回' : '确认核准')
  expect(submit.attributes('disabled')).toBeDefined()
  await dialog.get('textarea').setValue(' 门牌已复核 ')
  await submit.trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(root + (revoke ? '/revoke' : '/approve'),
    { sourceId: row.id, version: row.version, storeId: '6', linkId: state.linkId, revision: state.revision,
      reason: '门牌已复核' }, expect.any(Object))
  expect(api.get.mock.calls.filter(([path]) => path.endsWith('/candidates'))).toHaveLength(2)
  view.unmount()
})

it('只读权限不开放核准，受限行不请求来源，外城和来源未授权时不请求西安交易', async () => {
  api.denied.add('crm:match:correct')
  let view = show()
  await flushPromises()
  expect(view.text()).toContain('DHB17')
  expect(view.text()).not.toMatch(/核准绑定|撤回绑定|生成西安试算/)
  view.unmount()
  api.post.mockClear()
  api.get.mockResolvedValueOnce({ ...batch, items: [{ ...row, reason: 'RESTRICTED', version: null, candidates: [] }] })
  view = show()
  await flushPromises()
  expect(view.text()).not.toContain('DHB17')
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
  api.get.mockClear()
  view = show('330100')
  await flushPromises()
  expect(api.get).toHaveBeenCalledTimes(1)
  expect(view.text()).not.toContain('交易预演')
  view.unmount()
  api.denied.add('crm:store:source-read')
  view = show()
  await flushPromises()
  expect(api.get).toHaveBeenCalledTimes(2)
  expect(api.post).not.toHaveBeenCalled()
  view.unmount()
})

it('交易预演保留双侧依据并能独立筛选多来源和历史编码变化', async () => {
  const view = mount(Rehearsal, { props: { report }, global: global() })
  await flushPromises()
  expect(view.text()).toContain('原城市归属')
  expect(view.text()).toContain('回款责任部门')
  expect(view.text()).toContain('BI 回款')
  const choice = view.findAllComponents(ElSelect)[2]!
  choice.vm.$emit('update:modelValue', '多来源主体')
  await flushPromises()
  expect(view.text()).toContain('X02')
  expect(view.text()).not.toContain('X01')
  choice.vm.$emit('update:modelValue', '历史编码变化')
  await flushPromises()
  expect(view.text()).toContain('X01')
  expect(view.text()).not.toContain('X02')
  view.unmount()
})

it('来源区分未接入、确无映射和已核准的多编号，展示历史编码', async () => {
  const view = mount(Sources, { props: { data: { storeId: '6', status: 'NOT_CONNECTED' } }, global: global() })
  expect(view.text()).toContain('来源待接入')
  await view.setProps({ data: { storeId: '6', status: 'CONFIRMED_EMPTY', items: [] } })
  expect(view.text()).toContain('暂无已核准')
  const entry: StoreSource = { ...source, sourceObjectId: '001731', sourceName: '订货宝', status: 'ACTIVE', historicalCodes: ['OLD'],
    fromMs: 100, untilMs: 253402300799999, syncedAt: 200 }
  await view.setProps({ data: { storeId: '6', status: 'CONNECTED', items: [entry, { ...entry, sourceObjectId: '002819', sourceCode: 'DHB18' }] } })
  expect(view.text()).toMatch(/订货宝客户 ID.*001731.*已关联.*DHB17.*OLD.*002819.*DHB18/)
  expect(view.text()).not.toContain('撤回')
  view.unmount()
})

it('原系统历史编码和订货宝编号精确检索，多门店不自动选择', async () => {
  const view = mount(Lookup, { global: { ...global(), stubs: { teleport: true } } })
  api.post.mockResolvedValueOnce([{ storeId: '6', name: '甲' }, { storeId: '8', name: '乙' }])
    .mockResolvedValueOnce([{ storeId: '8', name: '乙' }])
  await button(view,'按旧编码查店').trigger('click')
  await flushPromises()
  await view.get('input[type="text"]').setValue('OLD')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(root + '/lookup', { customerCode: 'OLD' }, expect.any(Object))
  expect(view.emitted('select')).toBeUndefined()
  expect(view.text()).toContain('请按地址选择')
  await view.findAll('input[type="radio"]')[1]!.setValue()
  await view.get('input[type="text"]').setValue('DHB17')
  await view.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(root + '/lookup', { sourceCode: 'DHB17' }, expect.any(Object))
  expect(view.emitted('select')).toEqual([['8']])
  view.unmount()
})
