import { createPinia } from 'pinia'
import { useAuthStore } from '@/stores/auth'
import { useSupplyAuthorizationStore } from '@/stores/supply-authorization'
import { useNavigationStore } from '@/stores/navigation'
import * as registerApi from '@/api/core/order-register'
import { crmStoreContactsApi } from '@/api/core/crm-store-contacts'
import { crmWecomApi } from '@/api/core/crm-wecom'
import { wecomCustomers } from '@/api/core/wecom-customers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import ElementPlus, { ElMessageBox } from 'element-plus'
import CrmStorePoolView from '@/views/supply-chain/crm/CrmStorePoolView.vue'
import CrmStoreLeadReview from '@/views/supply-chain/crm/CrmStoreLeadReview.vue'
import CrmStoreIntake from '@/views/supply-chain/crm/CrmStoreIntake.vue'
import CrmStoreEditor from '@/views/supply-chain/crm/CrmStoreEditor.vue'
import CrmStoreMap from '@/views/supply-chain/crm/CrmStoreMap.vue'
import CrmStoreLocationPicker from '@/views/supply-chain/crm/CrmStoreLocationPicker.vue'
import {
  crmStoreApi,
  type StoreRow,
  type StoreMapResult,
  type StoreLead,
  type StoreVisit,
} from '@/api/core/crm-store'
import { loadStoreMapSdk, type StoreMapSdk } from '@/utils/crm-store-map'
import { sampleStore, sampleStores, storeContext } from './fixtures/crm-stores'
import { auditActorLabel } from '@/utils/audit-actor'

vi.mock('@/utils/audit-actor', () => ({
  auditActorLabel: vi.fn((value: string) => (value ? '测试姓名' : '未记录')),
}))
vi.mock('@/api/core/crm-source-link', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/core/crm-source-link')>(),
  sourceLinks: { capabilities: vi.fn().mockResolvedValue({ linked: true }) },
}))

vi.mock('@/api/core/crm-store', () => ({
  crmStoreApi: {
    context: vi.fn(),
    coverage: vi.fn(),
    maintenanceContext: vi.fn(),
    intakeContext: vi.fn(),
    leads: vi.fn(),
    reviewHistory: vi.fn(),
    leadEvents: vi.fn().mockResolvedValue([]),
    revokeApproval: vi.fn(),
    deletionImpact: vi.fn(),
    archive: vi.fn(),
    list: vi.fn(),
    map: vi.fn(),
    mapStores: vi.fn(),
    detail: vi.fn(),
    profile: vi.fn(),
    sources: vi.fn(),
    visits: vi.fn(),
    reviewVisit: vi.fn(),
    invalidateVisit: vi.fn(),
    release: vi.fn(),
  },
}))
vi.mock('@/api/core/business-settings', () => ({
  getEffectiveBizDict: vi.fn().mockResolvedValue({ items: [] }),
  resolveBizDict: vi.fn().mockResolvedValue({ items: [] }),
}))
vi.mock('@/utils/crm-store-map', async (original) => ({
  ...(await original<typeof import('@/utils/crm-store-map')>()),
  loadStoreMapSdk: vi.fn(),
}))
const map = {
  add: vi.fn(),
  remove: vi.fn(),
  clearMap: vi.fn(),
  setFitView: vi.fn(),
  setBounds: vi.fn(),
  getZoom: vi.fn().mockReturnValue(4),
  getBounds: vi.fn().mockReturnValue({
    getSouthWest: () => ({ getLng: () => 120, getLat: () => 30 }),
    getNorthEast: () => ({ getLng: () => 121, getLat: () => 31 }),
  }),
  on: vi.fn(),
  off: vi.fn(),
  setZoomAndCenter: vi.fn(),
  destroy: vi.fn(),
}
let markerOptions: Record<string, unknown>[] = []
let districtOptions: { kind: string; options: Record<string, unknown> }[] = []
const sdk: StoreMapSdk = {
  plugin: vi.fn(),
  DistrictLayer: {
    Country: class {
      constructor(options: Record<string, unknown>) {
        districtOptions.push({ kind: 'Country', options })
      }
      setzIndex() {}
    },
    Province: class {
      constructor(options: Record<string, unknown>) {
        districtOptions.push({ kind: 'Province', options })
      }
      setzIndex() {}
    },
  },
  Map: class {
    constructor() {
      return map
    }
  } as unknown as StoreMapSdk['Map'],
  Marker: class {
    constructor(options: Record<string, unknown>) {
      markerOptions.push(options)
    }
    setzIndex() {}
  },
}
function mapResult(rows: StoreRow[], total = rows.length): StoreMapResult {
  const located = rows.filter((row) => row.longitude != null && row.latitude != null)
  return {
    total,
    level: 'STORE',
    located: total - (rows.length - located.length),
    visible: total - (rows.length - located.length),
    bounds: { west: 120, east: 121, south: 30, north: 31 },
    points: located.map((row) => ({
      id: `point:${row.id}`,
      areaCode: null,
      areaLevel: null,
      storeId: row.id,
      name: row.name,
      longitude: row.longitude!,
      latitude: row.latitude!,
      coordinateSystem: row.coordinateSystem!,
      count: 1,
      privateCount: row.poolType === 'PRIVATE' ? 1 : 0,
      cooperatedCount: row.cooperationStatus === 'COOPERATED' ? 1 : 0,
      bounds: {
        west: row.longitude!,
        east: row.longitude!,
        south: row.latitude!,
        north: row.latitude!,
      },
    })),
  }
}
let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.clearAllMocks()
  markerOptions = []
  districtOptions = []
  vi.mocked(loadStoreMapSdk).mockResolvedValue(sdk)
  vi.mocked(crmStoreApi.context).mockResolvedValue(storeContext)
  vi.mocked(crmStoreApi.maintenanceContext).mockResolvedValue(storeContext)
  vi.mocked(crmStoreApi.intakeContext).mockResolvedValue(storeContext)
  vi.mocked(crmStoreApi.leads).mockResolvedValue({ total: 0, items: [], page: 1, size: 20 })
  vi.mocked(crmStoreApi.list).mockResolvedValue({
    total: 84,
    items: sampleStores,
    nextCursor: 'TEST-100',
  })
  vi.mocked(crmStoreApi.detail).mockResolvedValue(sampleStore)
  vi.mocked(crmStoreApi.map).mockResolvedValue(mapResult(sampleStores, 170099))
  map.getZoom.mockReturnValue(4)
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllEnvs()
})
async function mountPage(path = 'public', pinia = createPinia()) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: CrmStorePoolView }],
  })
  await router.push('/supply-chain/crm/stores/' + path)
  await router.isReady()
  wrapper = mount(CrmStorePoolView, {
    attachTo: document.body,
    global: { plugins: [pinia, router, ElementPlus] },
  })
  await flushPromises()
  return wrapper
}
async function display(mode: 'list' | 'map') {
  await wrapper!.get(`input[type="radio"][value="${mode}"]`).setValue(true)
  await flushPromises()
}
describe('门店列表、详情和地图的真实组件交互', () => {
  it('从订单直达非首页同名分店时，列表和抽屉共用门店编号，关闭后可原地重开并返回列表', async () => {
    const { pinia, extra } = integration()
    const id = '8000000000000000001'
    const target = { ...sampleStore, ...extra, id, address: '测试路二号分店' }
    vi.mocked(crmStoreApi.detail).mockResolvedValue(target)
    vi.mocked(crmStoreApi.profile).mockResolvedValue({ ...extra, storeId: id } as Awaited<ReturnType<typeof crmStoreApi.profile>>)
    const page = await mountPage('library?storeId=' + id, pinia)
    expect(crmStoreApi.list).not.toHaveBeenCalled()
    expect(crmStoreApi.detail).toHaveBeenCalledExactlyOnceWith(id, 'ALL', expect.anything())
    expect(crmStoreApi.profile).toHaveBeenCalledTimes(1)
    expect(page.findAll('.store-table .store-name')).toHaveLength(1)
    expect(page.get('.located-record-filter').text()).toContain(target.name)
    expect(page.get('.located-record-filter').attributes('title')).toContain(id)
    expect(page.get('.store-table .located-record-row').text()).toContain(target.address)
    expect(page.get('.store-name').attributes('aria-current')).toBe('true')
    expect(document.querySelector('.detail-heading')?.textContent).toContain(id)
    expect(page.get('.page-position').text()).toContain('已定位 1 家')
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(document.querySelector('.store-detail')).toBeNull()
    expect(page.get('.located-record-row .store-name').text()).toBe(target.name)
    await page.get('.located-record-row .store-name').trigger('click')
    await flushPromises()
    expect(crmStoreApi.detail).toHaveBeenLastCalledWith(id, 'ALL', expect.anything())
    expect(document.querySelector('.detail-heading')?.textContent).toContain(id)
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    await page.get('.return-to-list').trigger('click')
    await flushPromises()
    expect(page.vm.$route.query.storeId).toBeUndefined()
    expect(page.vm.$route.query.detail).toBeUndefined()
    expect(page.find('.located-record-row').exists()).toBe(false)
    expect(page.get('.page-position').text()).toBe('1 / 5')
    expect(crmStoreApi.list).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.store-detail')).toBeNull()
  })

  it('已收起的直达地址重建时只显示一行，主动从其他列表再点同一家重新验证并展开', async () => {
    const target = { ...sampleStore, id: '987', name: '同一门店' }
    vi.mocked(crmStoreApi.detail).mockResolvedValue(target)
    const page = await mountPage('library?storeId=987&detail=closed')
    expect(page.get('.located-record-row .store-name').text()).toBe(target.name)
    expect(page.getComponent({ name: 'ElDrawer' }).props('modelValue')).toBe(false)
    await page.vm.$router.push({ query: { storeId: target.id } })
    await flushPromises()
    expect(page.getComponent({ name: 'ElDrawer' }).props('title')).toBe(target.name)
    expect(page.getComponent({ name: 'ElDrawer' }).props('modelValue')).toBe(true)
    expect(crmStoreApi.detail).toHaveBeenCalledTimes(2)
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(page.vm.$route.query).toEqual({ storeId: target.id, detail: 'closed' })
    expect(crmStoreApi.detail).toHaveBeenCalledTimes(2)
    expect(page.findAll('.located-record-row')).toHaveLength(1)
    expect(crmStoreApi.list).not.toHaveBeenCalled()
  })

  it('普通列表打开和关闭保留所在页，高亮当前门店，点击另一家时切换高亮', async () => {
    const other = { ...sampleStore, id: '52', name: '二号分店' }
    vi.mocked(crmStoreApi.list).mockResolvedValue({ items: [sampleStore, other], total: 84, nextCursor: 'next' })
    const page = await mountPage('library')
    await page.get('.btn-next').trigger('click')
    await flushPromises()
    await page.get('.store-name').trigger('click')
    await flushPromises()
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    expect(page.get('.located-record-row .store-name').text()).toBe(sampleStore.name)
    expect(page.get('.page-position').text()).toBe('2 / 5')
    expect(page.find('.return-to-list').exists()).toBe(false)
    vi.mocked(crmStoreApi.detail).mockResolvedValue(other)
    await page.findAll('.store-name')[1].trigger('click')
    await flushPromises()
    expect(page.findAll('.located-record-row')).toHaveLength(1)
    expect(page.get('.located-record-row .store-name').text()).toBe(other.name)
    expect(crmStoreApi.list).toHaveBeenCalledTimes(2)
  })

  it('直达切换门店时忽略上一家的迟到响应，重新查询带入用户输入并解除定位', async () => {
    let finish!: (store: StoreRow) => void
    vi.mocked(crmStoreApi.detail).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValue({ ...sampleStore, id: '72', name: '第二家门店' })
    const page = await mountPage('library?storeId=71')
    await page.vm.$router.push({ query: { storeId: '72' } })
    await flushPromises()
    finish({ ...sampleStore, id: '71', name: '第一家门店' })
    await flushPromises()
    expect(page.get('.located-record-row .store-name').text()).toBe('第二家门店')
    expect(document.body.textContent).not.toContain('第一家门店')
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    await page.get('input[aria-label="门店名称或地址"]').setValue('新查询')
    await page.get('form[aria-label="查询条件"]').trigger('submit')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '新查询', cursor: undefined }))
    expect(page.vm.$route.query.storeId).toBeUndefined()
    expect(page.find('.located-record-row').exists()).toBe(false)
  })

  it('定位行切到地图只显示目标店，平移不扫全国，返回列表后不重弹详情', async () => {
    const target = { ...sampleStore, id: '9223372036854775807', name: '定位地图店' }
    vi.mocked(crmStoreApi.detail).mockResolvedValue(target)
    const page = await mountPage('library?storeId=' + target.id)
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    await display('map')
    expect(page.get('.map-store-name').text()).toBe(target.name)
    expect(page.get('.map-counts').text()).toContain('1 家')
    expect(crmStoreApi.map).not.toHaveBeenCalled()
    const move = map.on.mock.calls.find(([event]) => event === 'moveend')![1] as () => void
    vi.useFakeTimers()
    move()
    await vi.advanceTimersByTimeAsync(350)
    expect(crmStoreApi.map).not.toHaveBeenCalled()
    vi.useRealTimers()
    await page.get('.map-card-close').trigger('click')
    await page.findAll('button').find(b => b.text() === '回到当前门店')!.trigger('click')
    expect(page.get('.map-store-name').text()).toBe(target.name)
    await display('list')
    expect(page.get('.located-record-row .store-name').text()).toBe(target.name)
    expect(document.querySelector('.store-detail')).toBeNull()
    expect(crmStoreApi.list).not.toHaveBeenCalled()
  })

  it('底图超限时仍有唯一店名和详情，重试恢复同一门店，不查全国地图', async () => {
    const target = { ...sampleStore, id: '124', name: '定位保留店', address: '测试路 12 号' }
    vi.mocked(crmStoreApi.detail).mockResolvedValue(target)
    vi.mocked(loadStoreMapSdk).mockRejectedValueOnce(new Error('高德地图今日调用额度已用完。'))
    const page = await mountPage('library?storeId=' + target.id)
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    await display('map')
    expect(page.get('.map-counts').text()).toContain('1 家')
    expect(page.get('.map-message').text()).toContain('今日调用额度已用完')
    expect(page.get('.map-message').text()).toContain(target.address)
    expect(page.get('.map-fallback-name').text()).toBe(target.name)
    await page.findAll('button').find(b => b.text() === '查看门店详情')!.trigger('click')
    await flushPromises()
    expect(page.getComponent({ name: 'ElDrawer' }).props('title')).toBe(target.name)
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    await page.findAll('button').find(b => b.text() === '重新加载地图')!.trigger('click')
    await flushPromises()
    expect(loadStoreMapSdk).toHaveBeenCalledTimes(2)
    expect(page.find('.map-message').exists()).toBe(false)
    expect(page.get('.map-store-name').text()).toBe(target.name)
    expect(crmStoreApi.map).not.toHaveBeenCalled()
    expect(crmStoreApi.list).not.toHaveBeenCalled()
  })

  it('关闭定位详情后页面离开清空，浏览器恢复时重读权限，只恢复当前行', async () => {
    vi.mocked(crmStoreApi.detail).mockResolvedValue({ ...sampleStore, id: '88' })
    const page = await mountPage('library?storeId=88')
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    window.dispatchEvent(new Event('pagehide'))
    await flushPromises()
    expect(page.text()).not.toContain(sampleStore.name)
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await flushPromises()
    expect(crmStoreApi.context).toHaveBeenCalledTimes(2)
    expect(page.get('.located-record-row .store-name').text()).toBe(sampleStore.name)
    expect(document.querySelector('.store-detail')).toBeNull()
  })

  it('直达错误编号、响应编号不一致或无权读取时均不展示其他门店', async () => {
    const page = await mountPage('library?storeId=bad')
    expect(crmStoreApi.detail).not.toHaveBeenCalled()
    expect(page.text()).toContain('门店编号无效')
    await page.vm.$router.push({ query: { storeId: '9223372036854775808' } })
    await flushPromises()
    expect(page.text()).toContain('门店编号无效')
    expect(crmStoreApi.detail).not.toHaveBeenCalled()
    await page.vm.$router.push({ query: { storeId: '45' } })
    await flushPromises()
    expect(page.text()).toContain('门店已变化')
    vi.mocked(crmStoreApi.detail).mockRejectedValueOnce(new Error('门店超出当前范围'))
    await page.vm.$router.push({ query: { storeId: '46' } })
    await flushPromises()
    expect(page.text()).toContain('门店超出当前范围')
    expect(page.find('.store-name').exists()).toBe(false)
    expect(document.querySelector('.store-detail')).toBeNull()
    expect(crmStoreApi.list).not.toHaveBeenCalled()
  })

  it('定位到私海门店后关闭详情，权限复核失败立即清除定位行', async () => {
    const { pinia } = integration()
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: ['crm:pool:private-read'] })
    vi.mocked(crmStoreApi.detail).mockResolvedValue({ ...sampleStore, id: '71', poolType: 'PRIVATE' })
    const page = await mountPage('mine?team=0&storeId=71', pinia)
    expect(page.get('.located-record-row .store-name').text()).toBe(sampleStore.name)
    page.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    vi.mocked(crmStoreApi.detail).mockRejectedValueOnce({ response: { status: 403 } })
    window.dispatchEvent(new Event('focus'))
    await flushPromises()
    expect(page.find('.store-name').exists()).toBe(false)
    expect(document.body.textContent).not.toContain(sampleStore.name)
    await page.get('.return-to-list').trigger('click')
    await flushPromises()
    expect(page.vm.$route.query).toEqual({ team: '0' })
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'MINE' }))
  })

  it('门店名录按创建时间倒序，换列后从第一页查询并在翻页时保留排序', async () => {
    const page = await mountPage('library')
    const list = vi.mocked(crmStoreApi.list)
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({sortBy:'createdAt',sortDirection:'desc'}))
    const name = page.findAll('th').find(th => th.text().trim() === '门店名称')!
    await name.trigger('click')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({sortBy:'name',sortDirection:'asc',cursor:undefined}))
    await page.get('.btn-next').trigger('click')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({sortBy:'name',sortDirection:'asc',cursor:'TEST-100'}))
    await name.trigger('click')
    await flushPromises()
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({sortBy:'name',sortDirection:'desc',cursor:undefined}))
  })

  it('街道地图批量添加图钉，平移复用未变化标记，只替换变化门店', async () => {
    const layer = { add: vi.fn(), remove: vi.fn(), clear: vi.fn() }
    const labels: { on: ReturnType<typeof vi.fn> }[] = []
    const batchSdk: StoreMapSdk = {
      ...sdk,
      LabelsLayer: class { constructor() { return layer } } as unknown as StoreMapSdk['LabelsLayer'],
      LabelMarker: class {
        on = vi.fn()
        constructor() { labels.push(this) }
      },
    }
    vi.mocked(loadStoreMapSdk).mockResolvedValue(batchSdk)
    const rows = [sampleStore, { ...sampleStore, id: 'second' }]
    vi.mocked(crmStoreApi.map).mockResolvedValue(mapResult(rows))
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    expect(labels).toHaveLength(2)
    expect(layer.add).toHaveBeenCalledTimes(1)
    expect(layer.add.mock.calls[0][0]).toHaveLength(2)
    const move = map.on.mock.calls.find(([event]) => event === 'moveend')![1] as () => void
    vi.useFakeTimers()
    move()
    await vi.advanceTimersByTimeAsync(310)
    await flushPromises()
    expect(labels).toHaveLength(2)
    expect(layer.add).toHaveBeenCalledTimes(1)
    expect(layer.remove).not.toHaveBeenCalled()
    vi.mocked(crmStoreApi.map).mockResolvedValue(mapResult([rows[0], { ...rows[1], poolType: 'PRIVATE' }]))
    move()
    await vi.advanceTimersByTimeAsync(310)
    await flushPromises()
    expect(labels).toHaveLength(3)
    expect(layer.remove).toHaveBeenCalledExactlyOnceWith([labels[1]])
    expect(layer.add).toHaveBeenLastCalledWith([labels[2]])
    expect(map.clearMap).not.toHaveBeenCalled()
  })
  it.each(['public', 'library', 'mine', 'cooperated', 'leads'])(
    '新增入口仅公海和商家库显示：%s',
    async (page) => {
      await mountPage(page)
      const visible = wrapper!.findAll('button').some((button) => button.text() === '新增门店')
      expect(visible).toBe(['public', 'library'].includes(page))
    },
  )
  it('本人私海可维护经营状态，停业时不再提示发起新拜访', async () => {
    const row = {
      ...sampleStore,
      poolType: 'PRIVATE',
      ownerEmployeeId: storeContext.employeeId,
      businessStatus: 'TEMP_CLOSED',
      businessStatusReason: '装修暂停',
    }
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:pool:private-read', 'crm:store:status-write', 'crm:store:visit-write'],
    })
    vi.mocked(crmStoreApi.list).mockResolvedValue({ total: 1, items: [row], nextCursor: null })
    vi.mocked(crmStoreApi.detail).mockResolvedValue(row)
    await mountPage('mine')
    expect(wrapper!.findAll('button').some((button) => button.text() === '经营状态')).toBe(false)
    await wrapper!
      .findAll('button')
      .find((button) => button.text() === row.name)!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('暂停新拜访和开单')
    expect(document.body.textContent).not.toContain('到店拜访请从销售工作台')
    expect(document.body.textContent).toContain('维护经营状态')
  })
  it('无经营状态维护权限的本人私海不展示维护按钮', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:pool:private-read'],
    })
    vi.mocked(crmStoreApi.list).mockResolvedValue({
      total: 1,
      items: [{ ...sampleStore, poolType: 'PRIVATE', ownerEmployeeId: storeContext.employeeId }],
      nextCursor: null,
    })
    await mountPage('mine')
    expect(wrapper!.findAll('button').some((button) => button.text() === '经营状态')).toBe(false)
  })
  it('商家库只读人员可以看详情，不能维护或认领', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:store:library-read', 'crm:pool:claim'],
    })
    await mountPage('library')
    expect(wrapper!.findAll('button').some((b) => b.text() === '维护')).toBe(false)
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === sampleStore.name)!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).not.toContain('维护资料')
    expect(document.body.textContent).not.toContain('认领到私海门店')
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('基本资料')
  })
  it('我的客户只保留跟进和释放，释放要求原因并提示原归属规则冷却', async () => {
    const row = { ...sampleStore, poolType: 'PRIVATE', ownerEmployeeId: storeContext.employeeId }
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:pool:private-read', 'crm:pool:release', 'crm:store:status-write'],
    })
    vi.mocked(crmStoreApi.list).mockResolvedValue({ total: 1, items: [row], nextCursor: null })
    await mountPage('mine')
    const actions = wrapper!
      .find('.row-actions')
      .findAll('button')
      .map((button) => button.text())
    expect(actions).toEqual(['跟进', '释放'])
    const prompt = vi
      .spyOn(ElMessageBox, 'prompt')
      .mockResolvedValue({ value: '门店超出常规服务线路', action: 'confirm' } as Awaited<
        ReturnType<typeof ElMessageBox.prompt>
      >)
    try {
      await wrapper!.find('.row-actions').findAll('button')[1].trigger('click')
      await flushPromises()
      expect(prompt).toHaveBeenCalledWith(
        expect.stringContaining('按认领时规则进入冷却期'),
        '释放到公海',
        expect.objectContaining({
          confirmButtonText: '确认释放',
          inputValidator: expect.any(Function),
        }),
      )
      const options = prompt.mock.calls[0][2] as {
        inputValidator: (value: string) => boolean | string
      }
      expect(options.inputValidator(' ')).not.toBe(true)
      expect(crmStoreApi.release).toHaveBeenCalledWith(row.id, row.revision, '门店超出常规服务线路')
    } finally {
      prompt.mockRestore()
    }
  })
  it('维护直接打开编辑弹窗，保存后回到列表，不隐式弹出详情', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:store:library-read', 'crm:store:manage', 'crm:pool:claim'],
    })
    await mountPage('library')
    expect(
      wrapper!
        .find('.row-actions')
        .findAll('button')
        .map((button) => button.text()),
    ).toEqual(['维护'])
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '维护')!
      .trigger('click')
    await flushPromises()
    expect(wrapper!.findComponent(CrmStoreEditor).exists()).toBe(true)
    expect(wrapper!.findComponent({ name: 'ElDrawer' }).props('modelValue')).toBe(false)
    expect(document.querySelector('.store-editor-dialog')?.textContent).toContain('维护门店资料')
    expect(document.body.textContent).not.toContain('认领到私海门店')
    expect(crmStoreApi.detail).not.toHaveBeenCalled()
    wrapper!.findComponent(CrmStoreEditor).vm.$emit('saved', sampleStore.id)
    await flushPromises()
    expect(wrapper!.findComponent(CrmStoreEditor).exists()).toBe(false)
    expect(wrapper!.findComponent({ name: 'ElDrawer' }).props('modelValue')).toBe(false)
    expect(crmStoreApi.detail).not.toHaveBeenCalled()
    expect(crmStoreApi.list).toHaveBeenCalledTimes(2)
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === sampleStore.name)!
      .trigger('click')
    await flushPromises()
    const detailMaintenance = [...document.querySelectorAll('.el-drawer__footer button')].find(
      (button) => button.textContent?.trim() === '维护资料',
    ) as HTMLButtonElement
    detailMaintenance.click()
    await flushPromises()
    expect(wrapper!.findComponent(CrmStoreEditor).props('store').id).toBe(sampleStore.id)
  })
  it.each(['public', 'cooperated'])('认领只在公海展示：%s', async (path) => {
    await mountPage(path)
    expect(wrapper!.findAll('button').some((b) => b.text() === '认领')).toBe(path === 'public')
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === sampleStore.name)!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent!.includes('认领到私海门店')).toBe(path === 'public')
    expect(document.body.textContent).not.toContain('维护资料')
  })
  it('商家库展示管理范围、档案状态和维护入口，不复制公海认领列表', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:store:manage', 'crm:pool:claim'],
    })
    vi.mocked(crmStoreApi.list).mockResolvedValue({
      total: 1,
      items: [{ ...sampleStore, recordStatus: 'SUSPENDED' }],
      nextCursor: null,
    })
    await mountPage('library')
    expect(crmStoreApi.list).toHaveBeenCalledWith(expect.objectContaining({ view: 'ALL' }))
    expect(wrapper!.text()).not.toContain('公司门店总账')
    await wrapper!.get('button[aria-label="查看页面说明"]').trigger('mouseenter')
    await vi.waitFor(() => expect(document.body.textContent).toContain('公司门店总账'))
    expect(wrapper!.text()).toContain('已停用')
    expect(wrapper!.findAll('button').some((b) => b.text() === '维护')).toBe(true)
    expect(wrapper!.findAll('button').some((b) => b.text() === '认领')).toBe(false)
    const pool = wrapper!
      .findAllComponents({ name: 'ElSelect' })
      .find((c) => c.props('ariaLabel') === '客户池')!
    const status = wrapper!
      .findAllComponents({ name: 'ElSelect' })
      .find((c) => c.props('ariaLabel') === '档案状态')!
    pool.vm.$emit('update:modelValue', 'PRIVATE')
    status.vm.$emit('update:modelValue', 'SUSPENDED')
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '查询')!
      .trigger('click')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'ALL', pool: 'PRIVATE', recordStatus: 'SUSPENDED' }),
    )
  })
  it('商家库分开客户池和负责人，完整展示基础资料，审计姓名在时间前且不暴露账号ID', async () => {
    const actorId = '11111111-1111-4111-8111-111111111111'
    const privateRow = {
      ...sampleStore,
      poolType: 'PRIVATE',
      ownerEmployeeId: 'OTHER',
      ownerName: 'EMP001',
      primaryPoi: 'B0TESTPOI',
      updatedBy: actorId,
      createdBy: actorId,
    }
    vi.mocked(crmStoreApi.list).mockResolvedValue({
      total: 2,
      items: [privateRow, { ...sampleStore, id: 'TEST-PUBLIC' }],
      nextCursor: null,
    })
    vi.mocked(crmStoreApi.detail).mockResolvedValue(privateRow)
    await mountPage('library')
    const headers = wrapper!.findAll('th').map((c) => c.text())
    for (const title of [
      'POI',
      '省份',
      '市',
      '区县',
      '地址',
      '客户池',
      '负责人',
      '修改人',
      '修改时间',
    ])
      expect(headers).toContain(title)
    expect(headers).not.toContain('当前归属')
    expect(headers).not.toContain('修改时间 / 修改人')
    expect(headers.indexOf('修改人')).toBeLessThan(headers.indexOf('修改时间'))
    expect(wrapper!.text()).toContain('私海')
    expect(wrapper!.text()).toContain('未分配')
    expect(wrapper!.text()).toContain('测试姓名')
    expect(wrapper!.text()).not.toContain(actorId)
    expect(vi.mocked(auditActorLabel)).toHaveBeenCalledWith(actorId)
    expect(vi.mocked(auditActorLabel)).toHaveBeenCalledWith('EMP001')
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === sampleStore.name)!
      .trigger('click')
    await flushPromises()
    const detail = document.querySelector('[role="dialog"]')!
    const labels = [...detail.querySelectorAll('.el-descriptions__label')].map((c) =>
      c.textContent?.trim(),
    )
    expect(labels.indexOf('创建人')).toBeLessThan(labels.indexOf('创建时间'))
    expect(labels.indexOf('修改人')).toBeLessThan(labels.indexOf('修改时间'))
    expect(detail.textContent).not.toContain(actorId)
  })
  it('私海默认展示跟进信息，筛选随团队范围传递，暂缓核验不显示到期回收', async () => {
    const row = {
      ...sampleStore,
      poolType: 'PRIVATE',
      phase: 'FOLLOW_UP',
      validVisitCount: 4,
      currentOwnershipId: '10',
      ownerEmployeeId: storeContext.employeeId,
      deadlineAt: '2020-01-01T00:00:00Z',
      holdReason: 'PENDING_REVIEW',
    }
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:pool:private-read', 'crm:pool:team-read', 'crm:pool:release'],
    })
    vi.mocked(crmStoreApi.list).mockResolvedValue({ total: 1, items: [row], nextCursor: null })
    vi.mocked(crmStoreApi.detail).mockResolvedValue(row)
    await mountPage('mine')
    expect(crmStoreApi.list).toHaveBeenCalledTimes(1)
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'TEAM' }))
    expect(wrapper!.findAll('th').map((c) => c.text())).toContain('负责人')
    await wrapper!.get('input[type="radio"][value="false"]').setValue(true)
    await flushPromises()
    expect(crmStoreApi.context).toHaveBeenLastCalledWith('MINE')
    expect(wrapper!.findAll('th').map((c) => c.text())).toContain('最近有效拜访')
    expect(wrapper!.findAll('th').map((c) => c.text())).not.toContain('最近成交')
    expect(wrapper!.findAll('th').map((c) => c.text())).not.toContain('负责人')
    expect(wrapper!.text()).toContain('累计有效')
    expect(wrapper!.text()).toContain('暂缓回收 · 核验中')
    const phase = wrapper!
      .findAllComponents({ name: 'ElSelect' })
      .find((c) => c.props('ariaLabel') === '跟进阶段')!
    phase.vm.$emit('update:modelValue', 'FOLLOW_UP')
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '查询')!
      .trigger('click')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'MINE', phase: 'FOLLOW_UP' }),
    )
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '跟进')!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('完成拜访后延续 7 天跟进期')
    await wrapper!.get('input[type="radio"][value="true"]').setValue(true)
    await flushPromises()
    expect(crmStoreApi.context).toHaveBeenLastCalledWith('TEAM')
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ view: 'TEAM', phase: 'FOLLOW_UP' }),
    )
    expect(wrapper!.get('h1').text()).toBe('私海门店')
    expect(wrapper!.text()).not.toContain('企微私域')
  })
  it('合作客户展示合作事实、价值和活跃度，按归属提供跳转，不直接新增认领或维护', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: [
        'crm:pool:cooperated-read',
        'crm:pool:private-read',
        'crm:pool:public-read',
        'crm:store:library-read',
        'crm:store:manage',
        'crm:pool:claim',
        'crm:lead:create',
      ],
    })
    vi.mocked(crmStoreApi.list).mockResolvedValue({
      total: 3,
      nextCursor: null,
      items: [
        {
          ...sampleStore,
          id: '52001',
          poolType: 'PRIVATE',
          ownerEmployeeId: storeContext.employeeId,
        },
        { ...sampleStore, id: 'public' },
        { ...sampleStore, id: 'closed', businessStatus: 'CLOSED' },
      ],
    })
    await mountPage('cooperated')
    const headers = wrapper!.findAll('th').map((c) => c.text())
    for (const label of [
      '客户价值',
      '交易活跃度',
      '首次合作',
      '最近成交',
      '负责人',
      '客户池',
      '经营状态',
    ])
      expect(headers).toContain(label)
    for (const label of ['POI', '修改时间', '保护期限']) expect(headers).not.toContain(label)
    const actions = wrapper!.findAll('button').map((b) => b.text())
    expect(actions.filter((label) => label === '去跟进')).toHaveLength(1)
    expect(actions.filter((label) => label === '去公海')).toHaveLength(1)
    expect(actions).not.toContain('商家档案')
    for (const label of ['新增门店', '认领', '维护', '经营状态'])
      expect(actions).not.toContain(label)
    expect(wrapper!.text()).toContain('2026-05-01')
    expect(wrapper!.text()).toContain('停止作业')
    vi.mocked(crmStoreApi.detail).mockResolvedValue({
      ...sampleStore, id: '52001', poolType: 'PRIVATE', ownerEmployeeId: storeContext.employeeId,
    })
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '去跟进')!
      .trigger('click')
    await flushPromises()
    expect(crmStoreApi.context).toHaveBeenLastCalledWith('MINE')
    expect(crmStoreApi.detail).toHaveBeenLastCalledWith('52001', 'MINE')
    expect(wrapper!.get('.located-record-row .store-name').text()).toBe(sampleStore.name)
  })
  it('仅合作查询权限不显示超出授权的跳转操作', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:pool:cooperated-read'],
    })
    await mountPage('cooperated')
    expect(wrapper!.findAll('th').map((c) => c.text())).not.toContain('操作')
  })
  it('门店提报按服务端分页和状态查询，点击名称只读查看完整事实，退回可修改重提', async () => {
    const lead: StoreLead = {
      id: 'lead-1',
      name: '待补充台球厅',
      areaCode: '330105',
      address: '湖墅路1号',
      longitude: 120.1,
      latitude: 30.2,
      coordinateSystem: 'GCJ02',
      publicPhone: '057100000000',
      storeTypeCode: 'POI_080113',
      revision: 1,
      status: 'REJECTED',
      submittedAt: '2026-11-01T00:00:00Z',
      submitterUserId: '11111111-1111-4111-8111-111111111111',
      reviewerUserId: null,
      reviewedAt: '2026-11-02T00:00:00Z',
      reviewReason: '请核对门头',
      resultStoreId: null,
    }
    vi.mocked(crmStoreApi.leads).mockResolvedValue({ total: 130, items: [lead], page: 1, size: 20 })
    await mountPage('leads')
    expect(crmStoreApi.leads).toHaveBeenCalledWith({
      review: false,
      page: 1,
      size: 20,
      keyword: undefined,
      status: undefined,
    })
    const headers = wrapper!.findAll('th').map((c) => c.text())
    for (const label of [
      '门店名称',
      '地区 / 地址',
      '来源',
      '审核状态',
      '提交时间',
      '审核时间',
      '审核意见',
      '入库结果',
    ])
      expect(headers).toContain(label)
    expect(wrapper!.text()).not.toContain('最近 100 条')
    expect(wrapper!.get('.store-origin').attributes('title')).toContain('手动新增')
    expect(wrapper!.get('.store-origin').text()).toBe('')
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === lead.name)!
      .trigger('click')
    await flushPromises()
    const detail = wrapper!.findComponent(CrmStoreLeadReview)
    expect(detail.props('readOnly')).toBe(true)
    expect(document.body.textContent).toContain('057100000000')
    expect(document.body.textContent).toContain('请核对门头')
    expect(document.body.textContent).not.toContain('审核通过')
    detail.vm.$emit('close')
    await flushPromises()
    const pagination = wrapper!.findComponent({ name: 'ElPagination' })
    expect(pagination.props('total')).toBe(130)
    pagination.vm.$emit('update:current-page', 2)
    pagination.vm.$emit('current-change', 2)
    await flushPromises()
    expect(crmStoreApi.leads).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, size: 20 }),
    )
    await wrapper!.get('input[aria-label="提报门店名称或地址"]').setValue('台球')
    wrapper!
      .findAllComponents({ name: 'ElSelect' })
      .find((c) => c.props('ariaLabel') === '提报审核状态')!
      .vm.$emit('update:modelValue', 'REJECTED')
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '查询')!
      .trigger('click')
    await flushPromises()
    expect(crmStoreApi.leads).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1, keyword: '台球', status: 'REJECTED' }),
    )
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '修改重提')!
      .trigger('click')
    await flushPromises()
    expect(wrapper!.findComponent(CrmStoreIntake).props('lead')?.id).toBe(lead.id)
  })
  it('审核历史显示原决定并可将当前通过退回待审', async () => {
    const lead: StoreLead = {
      id: '11', name: '联营球馆', address: '运动路1号', areaCode: '330105', coordinateSystem: 'GCJ02',
      longitude: 120, latitude: 30, revision: 2, submittedAt: '2026-12-09T01:00:00Z',
      submitterUserId: '销售甲', status: 'APPROVED', reviewedAt: '2026-12-10T01:00:00Z',
      reviewerUserId: '审核甲', resultStoreId: '42', publicPhone: null, storeTypeCode: null, reviewReason: '同店',
    }
    const entry = { eventId: '100', type: 'APPROVED', actor: '审核甲', time: lead.reviewedAt!, reason: '同店',
      admission: 'LINKED' as const, resultId: '42', currentApproval: true, lead }
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: ['crm:lead:read', 'crm:lead:review', 'crm:lead:revoke'] })
    vi.mocked(crmStoreApi.reviewHistory).mockResolvedValue({ items: [entry], total: 1, submitters: ['销售甲'], reviewers: ['审核甲'] })
    await mountPage('leads')
    await wrapper!.get('input[type="radio"][value="history"]').setValue(true)
    await flushPromises()
    expect(wrapper!.text()).toContain('关联已有门店')
    await wrapper!.get('input[aria-label="门店名称或地址"]').setValue('联营')
    await wrapper!.findAll('button').find(b => b.text() === '查询')!.trigger('click')
    await flushPromises()
    expect(crmStoreApi.reviewHistory).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '联营', page: 1 }))
    vi.spyOn(ElMessageBox, 'prompt').mockResolvedValueOnce({ value: '误选已有门店', action: 'confirm' } as Awaited<ReturnType<typeof ElMessageBox.prompt>>)
    await wrapper!.findAll('button').find(b => b.text() === '撤销通过')!.trigger('click')
    await flushPromises()
    expect(crmStoreApi.revokeApproval).toHaveBeenCalledWith(entry, '误选已有门店')
  })
  it('维护中按权限展示删除并先核对关联业务', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: ['crm:store:library-read','crm:store:manage','crm:store:archive'] })
    vi.mocked(crmStoreApi.deletionImpact).mockResolvedValue({ business: ['客户归属 1 条'] })
    const alert = vi.spyOn(ElMessageBox, 'alert').mockResolvedValueOnce('confirm' as Awaited<ReturnType<typeof ElMessageBox.alert>>)
    await mountPage('library')
    await wrapper!.findAll('button').find(b => b.text() === '维护')!.trigger('click')
    await flushPromises()
    const remove = [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === '删除门店')
    expect(remove).toBeTruthy()
    remove!.click()
    await flushPromises()
    expect(alert).toHaveBeenCalledWith(expect.stringContaining('客户归属 1 条'), '暂不能删除', expect.objectContaining({ confirmButtonText: '知道了' }))
    expect(crmStoreApi.archive).not.toHaveBeenCalled()
  })
  it('提报接口契约不匹配时保留可用空表，不让旧响应破坏页面', async () => {
    vi.mocked(crmStoreApi.leads).mockResolvedValue(
      [] as unknown as Awaited<ReturnType<typeof crmStoreApi.leads>>,
    )
    await mountPage('leads')
    expect(wrapper!.text()).toContain('接口版本不匹配')
    expect(wrapper!.findComponent({ name: 'ElTable' }).props('data')).toEqual([])
    expect(wrapper!.findComponent({ name: 'ElPagination' }).props('total')).toBe(0)
  })
  it('待我审核固定待审范围，审核按钮先打开完整资料和查重表单', async () => {
    const lead: StoreLead = {
      id: 'lead-2',
      name: '待审核台球厅',
      areaCode: '330105',
      address: '湖墅路2号',
      longitude: 120.1,
      latitude: 30.2,
      coordinateSystem: 'GCJ02',
      publicPhone: null,
      storeTypeCode: 'POI_080113',
      revision: 1,
      status: 'PENDING_REVIEW',
      submittedAt: '2026-11-01T00:00:00Z',
      submitterUserId: '11111111-1111-4111-8111-111111111111',
      reviewerUserId: null,
      reviewedAt: null,
      reviewReason: null,
      resultStoreId: null,
    }
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: ['crm:lead:read', 'crm:lead:review'],
    })
    vi.mocked(crmStoreApi.leads).mockResolvedValue({ total: 1, items: [lead], page: 1, size: 20 })
    await mountPage('leads')
    expect(crmStoreApi.leads).toHaveBeenNthCalledWith(1, expect.objectContaining({ review: true }))
    expect((wrapper!.get('input[type="radio"][value="true"]').element as HTMLInputElement).checked).toBe(true)
    await flushPromises()
    expect(crmStoreApi.leads).toHaveBeenLastCalledWith(
      expect.objectContaining({ review: true, page: 1, status: undefined }),
    )
    expect(
      wrapper!
        .findAllComponents({ name: 'ElSelect' })
        .some((c) => c.props('ariaLabel') === '提报审核状态'),
    ).toBe(false)
    await wrapper!
      .findAll('button')
      .find((b) => b.text() === '审核')!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('湖墅路2号')
    expect(document.body.textContent).toContain('测试姓名')
    expect(document.body.textContent).not.toContain('11111111-1111-4111-8111-111111111111')
    expect(wrapper!.findAll('th').map((c) => c.text())).toContain('提报人')
    expect(document.body.textContent).toContain('驳回并退回补充')
    expect(wrapper!.findComponent(CrmStoreLeadReview).props('readOnly')).not.toBe(true)
  })
  it('省级显示名称、数量和层级，单店区域仍按地区下钻', async () => {
    const data = mapResult([sampleStore])
    data.level = 'PROVINCE'
    data.points[0] = {
      ...data.points[0],
      storeId: null,
      name: '浙江省',
      areaCode: '330000',
      areaLevel: 'PROVINCE',
    }
    vi.mocked(crmStoreApi.map).mockResolvedValue(data)
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    const button = (markerOptions[0].content as HTMLElement).querySelector('button')!
    expect(button.className).toContain('is-province')
    expect(button.querySelector('.area-name')?.textContent).toBe('浙江')
    expect(button.querySelector('.area-level')).toBeNull()
    expect(button.querySelector('strong')?.textContent).toBe('1')
    expect(wrapper.text()).toContain('按省汇总')
    expect(wrapper.text()).toContain('区域内完整统计')
    expect(districtOptions[0]).toMatchObject({ kind: 'Country', options: { depth: 1, SOC: 'CHN' } })
    button.click()
    expect(map.setZoomAndCenter.mock.lastCall?.[0]).toBeGreaterThanOrEqual(7)
    expect(map.setZoomAndCenter.mock.lastCall?.[0]).toBeLessThan(10)
    expect(crmStoreApi.mapStores).not.toHaveBeenCalled()
    expect(crmStoreApi.detail).not.toHaveBeenCalled()
  })
  it.each([
    ['PREFECTURE', '杭州市', '330100', 'PREFECTURE', 10, '杭州'],
    ['PREFECTURE', '恩施土家族苗族自治州', '422800', 'PREFECTURE', 10, '恩施土家族苗族自治州'],
    ['COUNTY', '拱墅区', '330105', 'COUNTY', 13, '拱墅区'],
    ['PREFECTURE', '仙桃市', '429004', 'COUNTY', 13, '仙桃'],
    ['COUNTY', '东莞市', '441900', 'PREFECTURE', 13, '东莞市'],
  ] as const)(
    '%s 显示分层样式并处理特殊行政层级 %s',
    async (level, name, code, actualLevel, zoom, displayName) => {
      const data = mapResult([sampleStore], 120)
      data.level = level
      data.points[0] = {
        ...data.points[0],
        count: 120,
        storeId: null,
        name,
        areaCode: code,
        areaLevel: actualLevel,
      }
      vi.mocked(crmStoreApi.map).mockResolvedValue(data)
      wrapper = mount(CrmStoreMap, {
        props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
        global: { plugins: [ElementPlus] },
      })
      await flushPromises()
      const button = (markerOptions[0].content as HTMLElement).querySelector('button')!
      expect(button.className).toContain(`is-${level.toLowerCase()}`)
      expect(button.querySelector('.area-name')?.textContent).toBe(displayName)
      expect(button.getAttribute('aria-label')).toContain(`${name}，120 家门店`)
      expect(button.title).toContain(name)
      expect(button.querySelector('.area-level')).toBeNull()
      expect(districtOptions[0]).toMatchObject({
        kind: level === 'COUNTY' ? 'Province' : 'Country',
        options: { depth: 2 },
      })
      if (level === 'COUNTY')
        expect(districtOptions[0].options.adcode).toEqual([code.slice(0, 2) + '0000'])
      button.click()
      expect(map.setZoomAndCenter.mock.lastCall?.[0]).toBeGreaterThanOrEqual(zoom)
      if (zoom < 13) expect(map.setZoomAndCenter.mock.lastCall?.[0]).toBeLessThan(zoom + 3)
    },
  )
  it('新增门店的地区选择只渲染可视选项，不挂载全国所有区县', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      areas: [
        ...storeContext.areas.slice(0, 2),
        ...Array.from({ length: 250 }, (_, i) => ({
          code: String(330101 + i),
          name: `测试区县${i}`,
          level: 'COUNTY' as const,
          parentCode: '330100',
          regionCode: null,
        })),
      ],
    })
    const page = await mountPage()
    const existingOptions = document.querySelectorAll('[role="option"]').length
    await page
      .findAll('button')
      .find((b) => b.text() === '新增门店')!
      .trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('新增门店')
    expect(document.querySelectorAll('[role="option"]').length - existingOptions).toBeLessThan(40)
  })
  it('旧编码定位后在缓存页签关闭详情，切回仅刷新行，再直达另一家会打开新详情', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: CrmStorePoolView }],
    })
    await router.push('/supply-chain/crm/stores/library')
    const { pinia } = integration()
    const active = ref(true)
    vi.mocked(crmStoreApi.detail).mockImplementation(async id => ({ ...sampleStore, id, name: '分店' + id }))
    wrapper = mount(defineComponent({
      components: { CrmStorePoolView }, setup: () => ({ active }),
      template: '<KeepAlive><CrmStorePoolView v-if="active" /></KeepAlive>',
    }), { attachTo: document.body, global: { plugins: [pinia, router, ElementPlus] } })
    await flushPromises()
    wrapper.getComponent({ name: 'SourceLookup' }).vm.$emit('select', '123')
    await flushPromises()
    expect(wrapper.get('.located-record-row .store-name').text()).toBe('分店123')
    expect(document.querySelector('.store-detail')).not.toBeNull()
    wrapper.getComponent({ name: 'ElDrawer' }).vm.$emit('update:modelValue', false)
    await flushPromises()
    active.value = false
    await flushPromises()
    active.value = true
    await flushPromises()
    expect(wrapper.get('.located-record-row .store-name').text()).toBe('分店123')
    expect(document.querySelector('.store-detail')).toBeNull()
    expect(router.currentRoute.value.query.detail).toBe('closed')
    active.value = false
    await flushPromises()
    await router.push({ query: { storeId: '123' } })
    await flushPromises()
    active.value = true
    await flushPromises()
    expect(wrapper.get('.located-record-row .store-name').text()).toBe('分店123')
    expect(document.querySelector('.store-detail')).not.toBeNull()
    active.value = false
    await flushPromises()
    await router.push({ query: { storeId: '124' } })
    await flushPromises()
    active.value = true
    await flushPromises()
    expect(wrapper.get('.located-record-row .store-name').text()).toBe('分店124')
    expect(document.querySelector('.store-detail')).not.toBeNull()
    expect(crmStoreApi.detail).toHaveBeenCalledTimes(4)
  })

  it('公海页签再次激活时刷新数据和权限，保留筛选且首次进入不重复请求', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:pathMatch(.*)*', component: CrmStorePoolView }],
    })
    await router.push('/supply-chain/crm/stores/public')
    await router.isReady()
    const active = ref(true)
    vi.mocked(crmStoreApi.list).mockResolvedValueOnce({ total: 0, items: [], nextCursor: null })
    wrapper = mount(
      defineComponent({
        components: { CrmStorePoolView },
        setup: () => ({ active }),
        template: '<KeepAlive><CrmStorePoolView v-if="active" /></KeepAlive>',
      }),
      { attachTo: document.body, global: { plugins: [createPinia(), router, ElementPlus] } },
    )
    await flushPromises()
    expect(crmStoreApi.context).toHaveBeenCalledTimes(1)
    expect(crmStoreApi.list).toHaveBeenCalledTimes(1)
    await wrapper.get('input[aria-label="门店名称或地址"]').setValue('台球')
    active.value = false
    await flushPromises()
    // 在另一个页签退回门店后，公海应重新读取服务器的当前归属和本人冷却状态。
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, scopeLabel: '杭州市' })
    vi.mocked(crmStoreApi.list).mockResolvedValue({
      total: 1,
      items: [{ ...sampleStore, claimBlockedReason: '认领冷却中' }],
      nextCursor: null,
    })
    active.value = true
    await flushPromises()
    expect(crmStoreApi.context).toHaveBeenCalledTimes(2)
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '台球' }))
    expect(wrapper.get('.scope-label').text()).toContain('杭州市')
    expect(wrapper.get('.store-table').text()).toContain(sampleStore.name)
    expect(wrapper.get('.claim-action').attributes('aria-label')).toContain('认领冷却中')
    expect(
      (wrapper.get('input[aria-label="门店名称或地址"]').element as HTMLInputElement).value,
    ).toBe('台球')
  })
  it('标准分页按服务端游标前后翻页，重新查询后回到第一页', async () => {
    const page = await mountPage()
    await page.get('.el-pagination .btn-next').trigger('click')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: 'TEST-100', size: 20 }),
    )
    expect(page.get('.page-position').text()).toBe('2 / 5')
    await page.get('.el-pagination .btn-prev').trigger('click')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: undefined }),
    )
    await page.get('.el-pagination .btn-next').trigger('click')
    await flushPromises()
    await page.get('input[aria-label="门店名称或地址"]').setValue('清风')
    await page.get('form[aria-label="查询条件"]').trigger('submit')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: '清风', cursor: undefined }),
    )
    expect(page.get('.page-position').text()).toBe('1 / 5')
  })
  it('空结果保留分页骨架且不能前后翻页', async () => {
    vi.mocked(crmStoreApi.list).mockResolvedValue({ total: 0, items: [], nextCursor: null })
    const page = await mountPage()
    expect(page.get('.el-pagination .btn-prev').attributes('disabled')).toBeDefined()
    expect(page.get('.el-pagination .btn-next').attributes('disabled')).toBeDefined()
    expect(page.get('.page-position').text()).toBe('1 / 1')
  })
  it('默认展示 POI 和独立地理字段，标签不挤占名称，名称打开详情', async () => {
    const page = await mountPage()
    expect(page.findAll('th').map((n) => n.text())).toEqual([
      '门店名称',
      'POI',
      '门店类型',
      '省份',
      '市',
      '区县',
      '地址',
      '门店标签',
      '经营状态',
      '操作',
    ])
    expect(page.findAll('button').some((button) => button.text() === '查看')).toBe(false)
    expect(page.get('.store-tags').text()).toContain('已合作')
    expect(page.get('.store-tags').text()).toContain('价值 A')
    await page.get('.store-name').trigger('click')
    await flushPromises()
    expect(crmStoreApi.detail).toHaveBeenCalledWith(sampleStore.id, 'PUBLIC')
    expect(document.body.querySelector('.el-drawer')).toBeTruthy()
  })
  it('默认列可选择和恢复，POI 保持原始标识，缺少坐标不伪装为地图入口', async () => {
    vi.mocked(crmStoreApi.list).mockResolvedValue({
      total: 2,
      items: [{ ...sampleStore, primaryPoi: 'B0TEST0001' }, sampleStores[3]!],
      nextCursor: null,
    })
    const page = await mountPage()
    expect(page.get('.poi-code').text()).toBe('B0TEST0001')
    expect(page.get('.store-name').text()).toBe(sampleStore.name)
    expect(page.get('.store-address.is-unlocated').element.tagName).toBe('SPAN')
    expect(page.get('.store-address.is-unlocated').text()).toContain('位置待完善')
    const choices = page.findAllComponents({ name: 'ElCheckbox' })
    const poi = choices.find((choice) => choice.props('value') === 'poi')!
    const lastVisit = choices.find((choice) => choice.props('value') === 'lastVisit')!
    await poi.get('input').setValue(false)
    await lastVisit.get('input').setValue(true)
    expect(page.findAll('th').map((n) => n.text())).not.toContain('POI')
    expect(page.findAll('th').map((n) => n.text())).toContain('最近拜访')
    document.body.querySelector<HTMLButtonElement>('.reset-columns')!.click()
    await flushPromises()
    expect(page.findAll('th').map((n) => n.text())).toContain('POI')
    expect(page.findAll('th').map((n) => n.text())).not.toContain('最近拜访')
  })
  it('显示暂缓回收原因及前任复访编号，普通查看者没有核验按钮', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({
      ...storeContext,
      permissions: [...storeContext.permissions, 'crm:store:history-read'],
    })
    vi.mocked(crmStoreApi.detail).mockResolvedValue({
      ...sampleStore,
      holdReason: 'PENDING_REVIEW',
      currentOwnershipId: '300',
    })
    vi.mocked(crmStoreApi.visits).mockResolvedValue([
      {
        id: '50',
        storeId: sampleStore.id,
        ownershipId: '299',
        salespersonId: 'PREVIOUS',
        status: 'EFFECTIVE',
        visitedAt: '2026-10-21T00:00:00Z',
        submittedAt: null,
        qualifiedAt: '2026-10-21T00:00:00Z',
        resultSummary: '已了解采购需求',
        reviewReason: '证据完整',
        revision: 3,
        storeVisitNo: 2,
        employeeVisitNo: 1,
        ownershipVisitNo: 1,
        visitType: 'REVISIT',
      },
    ])
    const page = await mountPage('library')
    await page.get('.store-name').trigger('click')
    await flushPromises()
    expect(document.body.textContent).toContain('拜访待核验，暂缓回收')
    const tab = document.body.querySelector<HTMLElement>('#tab-visits')!
    tab.click()
    await flushPromises()
    expect(crmStoreApi.visits).toHaveBeenCalledWith(sampleStore.id, 'ALL')
    expect(document.body.textContent).toContain('复访 · 第 2 次')
    expect(document.body.textContent).toContain('PREVIOUS')
    expect(document.body.textContent).not.toContain('撤销有效性')
  })
  it('shows a pending acoustic check in the store visit history', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: [...storeContext.permissions, 'crm:store:history-read'] })
    vi.mocked(crmStoreApi.visits).mockResolvedValue([{
      id: '89', storeId: sampleStore.id, ownershipId: '9', salespersonId: '7', status: 'PROCESSING',
      visitedAt: '2026-11-17T00:00:00Z', submittedAt: '2026-11-17T00:15:00Z', qualifiedAt: null,
      resultSummary: null, reviewReason: 'VOICE_ANALYSIS_PENDING', revision: 3,
      storeVisitNo: null, employeeVisitNo: null, ownershipVisitNo: null, visitType: null,
    }])
    const page = await mountPage('library')
    await page.get('.store-name').trigger('click')
    await flushPromises()
    document.body.querySelector<HTMLElement>('#tab-visits')!.click()
    await flushPromises()
    expect(document.body.textContent).toContain('核验中')
    expect(document.body.textContent).toContain('等待完整人声分析')
    expect(document.body.textContent).not.toContain('VOICE_ANALYSIS_PENDING')
  })
  it('有风控权限才能标记有效拜访无效，原因必填且提交期间防止重复', async () => {
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: [...storeContext.permissions, 'crm:store:history-read', 'crm:store:visit-review'] })
    const visit: StoreVisit = { id: '51', storeId: sampleStore.id, ownershipId: '299', salespersonId: 'TEST-1', status: 'EFFECTIVE', visitedAt: '2026-11-17T00:00:00Z', submittedAt: '2026-11-17T00:20:00Z', qualifiedAt: '2026-11-17T00:00:00Z', resultSummary: '正常拜访', reviewReason: 'AUTO_EVIDENCE_COMPLETE', revision: 4, storeVisitNo: 1, employeeVisitNo: 1, ownershipVisitNo: 1, visitType: 'INITIAL' }
    vi.mocked(crmStoreApi.visits).mockResolvedValue([visit])
    const page = await mountPage('library')
    await page.get('.store-name').trigger('click'); await flushPromises()
    document.body.querySelector<HTMLElement>('#tab-visits')!.click(); await flushPromises()
    const trigger = [...document.body.querySelectorAll<HTMLButtonElement>('button')].find(x => x.textContent?.trim() === '标记无效')!
    expect(trigger).toBeTruthy(); expect(document.body.textContent).toContain('客观条件已满足')
    trigger.click(); await flushPromises()
    const confirm = () => document.body.querySelector<HTMLButtonElement>('.el-message-box__btns .el-button--primary')!
    confirm().click(); await flushPromises()
    expect(crmStoreApi.invalidateVisit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('请填写1000字以内的无效原因')
    const textarea = document.body.querySelector<HTMLTextAreaElement>('.el-message-box textarea')!
    textarea.value = '核对现场证据不实'; textarea.dispatchEvent(new Event('input', { bubbles: true })); await flushPromises()
    let finish!: (value: StoreVisit) => void
    vi.mocked(crmStoreApi.invalidateVisit).mockReturnValue(new Promise(resolve => { finish = resolve }))
    confirm().click(); await flushPromises(); confirm().click(); await flushPromises()
    expect(crmStoreApi.invalidateVisit).toHaveBeenCalledExactlyOnceWith(sampleStore.id, visit, '核对现场证据不实')
    vi.mocked(crmStoreApi.visits).mockResolvedValue([{ ...visit, status: 'INVALID', reviewReason: '核对现场证据不实', revision: 5 }])
    finish({ ...visit, status: 'INVALID', revision: 5 }); await flushPromises()
    expect(document.body.textContent).toContain('核对现场证据不实')
    expect([...document.body.querySelectorAll('.el-timeline button')].filter(x => x.textContent?.trim() === '标记无效')).toHaveLength(0)
    expect(crmStoreApi.visits).toHaveBeenCalledTimes(2)
    ElMessageBox.close()
  })
  it('定位在页面内切到地图并聚焦原始自有坐标；切回列表保留筛选和数据', async () => {
    const page = await mountPage()
    await page.get('input[aria-label="门店名称或地址"]').setValue('台球')
    await page.get('button.store-address').trigger('click')
    await flushPromises()
    expect(page.find('.store-map-view').exists()).toBe(true)
    expect(map.setZoomAndCenter).toHaveBeenCalledWith(16, [
      sampleStore.longitude,
      sampleStore.latitude,
    ])
    expect(page.get('.map-store-name').text()).toBe(sampleStore.name)
    const active = new Set(map.add.mock.calls.flatMap(([items]) => items))
    map.remove.mock.calls.flatMap(([items]) => items).forEach(marker => active.delete(marker))
    expect([...active].filter(marker => marker instanceof sdk.Marker)).toHaveLength(3)
    expect(page.text()).toContain('170,099')
    expect(page.find('.el-pagination').exists()).toBe(false)
    expect(page.text()).toContain('1 家位置待完善')
    await display('list')
    expect((page.get('input[aria-label="门店名称或地址"]').element as HTMLInputElement).value).toBe(
      '台球',
    )
    expect(page.find('.store-table').exists()).toBe(true)
    expect(map.destroy).toHaveBeenCalledOnce()
    expect(crmStoreApi.list).toHaveBeenCalledTimes(2)
  })
  it('地图使用独立全量聚合接口，点击图钉选店再点名称打开详情', async () => {
    const page = await mountPage()
    await display('map')
    expect(map.setZoomAndCenter).toHaveBeenCalled()
    expect(crmStoreApi.map).toHaveBeenCalledWith(
      expect.objectContaining({ view: 'PUBLIC', cursor: undefined }),
      expect.any(AbortSignal),
      false,
    )
    ;(markerOptions[0].content as HTMLButtonElement).click()
    await flushPromises()
    await page.get('.map-store-name').trigger('click')
    expect(crmStoreApi.detail).toHaveBeenCalledWith(sampleStore.id, 'PUBLIC')
  })
  it('公海/私海与合作历史独立编码，选中不覆盖状态且名称不注入图标', async () => {
    const variants = [
      { id: 'public-new', poolType: 'PUBLIC', cooperationStatus: 'NEVER' },
      { id: 'private-new', poolType: 'PRIVATE', cooperationStatus: 'NEVER' },
      { id: 'public-cooperated', poolType: 'PUBLIC', cooperationStatus: 'COOPERATED' },
      { id: 'private-cooperated', poolType: 'PRIVATE', cooperationStatus: 'COOPERATED' },
    ]
    vi.mocked(crmStoreApi.map).mockResolvedValue(
      mapResult(variants.map((v) => ({ ...sampleStore, ...v, name: '<img src=x>测试门店' }))),
    )
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    const buttons = markerOptions.map((option) => option.content as HTMLButtonElement)
    expect(buttons.map((button) => button.classList.contains('is-private'))).toEqual([
      false,
      true,
      false,
      true,
    ])
    expect(buttons.map((button) => !!button.querySelector('.marker-cooperated'))).toEqual([
      false,
      false,
      true,
      true,
    ])
    expect(buttons[2].getAttribute('aria-label')).toContain('公海 · 已合作')
    expect(buttons[3].getAttribute('aria-label')).toContain('私海 · 已合作')
    expect(buttons.every((button) => !button.querySelector('img'))).toBe(true)
    expect(buttons.every((button) => button.textContent?.trim() === '')).toBe(true)
    await wrapper.setProps({ focusRow: { ...sampleStore, ...variants[3] } })
    await flushPromises()
    const selected = markerOptions.at(-1)!.content as HTMLButtonElement
    expect(selected.classList.contains('is-private')).toBe(true)
    expect(selected.classList.contains('is-selected')).toBe(true)
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    expect(selected.querySelector('.marker-cooperated')).toBeTruthy()
    expect(wrapper.get('.map-tags').text()).toContain('私海')
    await wrapper.setProps({ focusRow: null })
    await flushPromises()
    expect(wrapper.find('.map-store-card').exists()).toBe(false)
  })
  it('全国数量聚合覆盖全部门店，不依赖列表条数或游标，放大聚合继续查询', async () => {
    const data = mapResult([sampleStore], 170099)
    data.points[0] = {
      ...data.points[0],
      count: 170099,
      storeId: null,
      name: null,
      bounds: { west: 75, east: 135, south: 20, north: 50 },
    }
    vi.mocked(crmStoreApi.map).mockResolvedValue(data)
    const page = await mountPage()
    await page.get('.el-pagination .btn-next').trigger('click')
    await flushPromises()
    await display('map')
    expect(page.find('.el-pagination').exists()).toBe(false)
    expect(page.text()).toContain('170,099')
    const button = markerOptions[0].content as HTMLButtonElement
    expect(button.textContent).toBe('170,099')
    expect(crmStoreApi.map).toHaveBeenLastCalledWith(
      expect.objectContaining({ cursor: undefined }),
      expect.any(AbortSignal),
      false,
    )
    button.click()
    expect(map.setZoomAndCenter).toHaveBeenLastCalledWith(6, [
      sampleStore.longitude,
      sampleStore.latitude,
    ])
  })
  it('门店类型查询在列表和地图一致，未提交的输入不会影响拖动查询', async () => {
    const page = await mountPage()
    await page.findComponent({ name: 'ElCascader' }).vm.$emit('update:modelValue', 'POI_L1_08')
    await page.get('form[aria-label="查询条件"]').trigger('submit')
    await flushPromises()
    expect(crmStoreApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ storeType: 'POI_L1_08' }),
    )
    await display('map')
    expect(crmStoreApi.map).toHaveBeenLastCalledWith(
      expect.objectContaining({ storeType: 'POI_L1_08' }),
      expect.any(AbortSignal),
      false,
    )
    await page.get('input[aria-label="门店名称或地址"]').setValue('未提交')
    vi.useFakeTimers()
    const move = map.on.mock.calls.find(([event]) => event === 'moveend')![1] as () => void
    const zoom = map.on.mock.calls.find(([event]) => event === 'zoomend')![1] as () => void
    const before = vi.mocked(crmStoreApi.map).mock.calls.length
    move()
    zoom()
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    expect(crmStoreApi.map).toHaveBeenCalledTimes(before + 1)
    expect(crmStoreApi.map).toHaveBeenLastCalledWith(
      expect.objectContaining({
        keyword: '',
        storeType: 'POI_L1_08',
        west: 120,
        east: 121,
        south: 30,
        north: 31,
      }),
      expect.any(AbortSignal),
      false,
    )
    vi.useRealTimers()
  })
  it('同一位置多家门店可逐家查看，成员查询仍携带当前视图和分类', async () => {
    const data = mapResult([sampleStore])
    data.total = data.located = data.visible = 2
    data.points[0] = { ...data.points[0], count: 2, storeId: null }
    vi.mocked(crmStoreApi.map).mockResolvedValue(data)
    vi.mocked(crmStoreApi.mapStores).mockResolvedValue({
      total: 2,
      items: sampleStores.slice(0, 2),
      nextCursor: null,
    })
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20, storeType: 'POI_L1_08' }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    ;(markerOptions[0].content as HTMLButtonElement).click()
    await flushPromises()
    expect(crmStoreApi.mapStores).toHaveBeenCalledWith(
      expect.objectContaining({
        view: 'PUBLIC',
        storeType: 'POI_L1_08',
        coordinateSystem: 'GCJ02',
        west: sampleStore.longitude,
      }),
    )
    expect(wrapper.findAll('.cluster-store-row')).toHaveLength(2)
    await wrapper.get('.cluster-store-row').trigger('click')
    await flushPromises()
    expect(wrapper.get('.map-store-name').text()).toBe(sampleStore.name)
  })
  it('晚到的旧筛选结果不会覆盖新筛选，销毁时取消地图请求', async () => {
    let finish!: (data: StoreMapResult) => void
    vi.mocked(crmStoreApi.map).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve
        }),
    )
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    const oldSignal = vi.mocked(crmStoreApi.map).mock.calls[0][1]!
    vi.mocked(crmStoreApi.map).mockResolvedValue(mapResult([sampleStore], 1))
    await wrapper.setProps({ query: { view: 'PUBLIC', size: 20, city: '330100' } })
    await flushPromises()
    finish(mapResult(sampleStores, 170099))
    await flushPromises()
    expect(oldSignal.aborted).toBe(true)
    expect(wrapper.get('.map-counts').text()).toContain('筛选共 1 家')
    expect(wrapper.get('.map-counts').text()).not.toContain('170,099')
    const latestSignal = vi.mocked(crmStoreApi.map).mock.lastCall![1]!
    wrapper.unmount()
    wrapper = undefined
    expect(latestSignal.aborted).toBe(true)
  })
  it('切出地图后，延迟加载的 SDK 不再创建地图或留下标记', async () => {
    let resolve!: (value: StoreMapSdk) => void
    vi.mocked(loadStoreMapSdk).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        }),
    )
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    wrapper.unmount()
    wrapper = undefined
    resolve(sdk)
    await flushPromises()
    expect(map.add).not.toHaveBeenCalled()
  })
  it('底图失败时给出重试，仍可切回列表', async () => {
    vi.mocked(loadStoreMapSdk).mockRejectedValue(new Error('地图加载失败，请重试或切回列表。'))
    const page = await mountPage()
    await display('map')
    expect(page.text()).toContain('地图加载失败')
    expect(page.get('.map-counts').text()).not.toContain('0 家')
    expect(page.find('.map-fallback-name').exists()).toBe(false)
    await display('list')
    expect(page.find('.store-table').exists()).toBe(true)
  })
})
describe('地图全屏', () => {
  let activeElement: Element | null
  const originalFullscreen = Object.getOwnPropertyDescriptor(document, 'fullscreenElement')
  const originalExit = Object.getOwnPropertyDescriptor(document, 'exitFullscreen')
  const exitFullscreen = vi.fn(async () => {
    activeElement = null
    document.dispatchEvent(new Event('fullscreenchange'))
  })
  beforeEach(() => {
    activeElement = null
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => activeElement,
    })
    Object.defineProperty(document, 'exitFullscreen', {
      configurable: true,
      value: exitFullscreen,
    })
  })
  afterEach(() => {
    for (const [key, descriptor] of [
      ['fullscreenElement', originalFullscreen],
      ['exitFullscreen', originalExit],
    ] as const) {
      if (descriptor) Object.defineProperty(document, key, descriptor)
      else Reflect.deleteProperty(document, key)
    }
  })
  async function mountMap() {
    wrapper = mount(CrmStoreMap, {
      attachTo: document.body,
      props: { query: { view: 'PUBLIC', size: 20, city: '330100' }, focusRow: sampleStore },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    const element = wrapper.element as HTMLElement
    element.requestFullscreen = vi.fn(async () => {
      activeElement = element
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    return wrapper
  }
  it('进入全屏保留选中门店和地图，浏览器 Esc 退出后按钮同步恢复', async () => {
    const page = await mountMap()
    const requests = vi.mocked(crmStoreApi.map).mock.calls.length
    await page.get('.map-fullscreen-button').trigger('click')
    await flushPromises()
    expect(activeElement).toBe(page.element)
    expect(page.get('.map-fullscreen-button').text()).toBe('退出全屏')
    expect(page.get('.map-fullscreen-button').attributes('aria-pressed')).toBe('true')
    expect(page.get('.map-store-name').text()).toBe(sampleStore.name)
    expect(map.destroy).not.toHaveBeenCalled()
    expect(crmStoreApi.map).toHaveBeenCalledTimes(requests)
    await exitFullscreen()
    await flushPromises()
    expect(page.get('.map-fullscreen-button').text()).toBe('全屏')
    expect(page.get('.map-fullscreen-button').attributes('aria-pressed')).toBe('false')
  })
  it('全屏中的详情入口先退出全屏，再交给页面打开详情', async () => {
    const page = await mountMap()
    await page.get('.map-fullscreen-button').trigger('click')
    await flushPromises()
    await page.get('.map-store-name').trigger('click')
    await flushPromises()
    expect(exitFullscreen).toHaveBeenCalledOnce()
    expect(activeElement).toBeNull()
    expect(page.emitted('detail')).toEqual([[sampleStore]])
  })
  it('浏览器拒绝全屏时保留普通地图，并显示可恢复的错误提示', async () => {
    const page = await mountMap()
    vi.mocked((page.element as HTMLElement).requestFullscreen).mockRejectedValue(
      new Error('Denied'),
    )
    await page.get('.map-fullscreen-button').trigger('click')
    await flushPromises()
    expect(page.get('.map-fullscreen-button').text()).toBe('全屏')
    expect(page.text()).toContain('无法切换地图全屏')
    expect(page.get('.map-store-name').text()).toBe(sampleStore.name)
  })
})
describe('地图坐标系', () => {
  const gps = { ...sampleStore, id: 'GPS', longitude: 116.397128, latitude: 39.916527, coordinateSystem: 'WGS84' }
  it('选点器按需加载底图，已知经纬度直接居中，清空位置后移除旧标记', async () => {
    const picker = mount(CrmStoreLocationPicker, {
      props: { longitude: gps.longitude, latitude: gps.latitude, coordinateSystem: 'WGS84', areaCode: '110000' },
      global: { plugins: [ElementPlus] },
    })
    try {
      expect(loadStoreMapSdk).not.toHaveBeenCalled()
      await picker.findAll('button')[1].trigger('click')
      await flushPromises()
      expect(markerOptions[0].position).toEqual([116.403372, 39.917931])
      expect(map.setZoomAndCenter).toHaveBeenCalledWith(16, [116.403372, 39.917931])
      expect(picker.emitted('picked')).toBeUndefined()
      await picker.setProps({ longitude: undefined })
      expect(map.clearMap).toHaveBeenCalledTimes(2)
      expect(markerOptions).toHaveLength(1)
      expect(loadStoreMapSdk).toHaveBeenCalledOnce()
    } finally {
      picker.unmount()
    }
  })
  it('不依赖 SDK 转换能力，直接绘制 GCJ02 和本地转换的 GPS，未知坐标系不落点', async () => {
    vi.mocked(crmStoreApi.map).mockResolvedValue(mapResult([
      sampleStore,
      gps,
      sampleStores[3],
      { ...sampleStore, id: 'UNKNOWN', coordinateSystem: null },
    ]))
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: null },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    expect(markerOptions.map(marker => marker.position)).toEqual([
      [120.159, 30.289],
      [116.403372, 39.917931],
    ])
    expect(gps.longitude).toBe(116.397128)
  })
  it('定位到 GPS 门店时焦点与外链使用相同的本地转换坐标，仅绘制一次图钉', async () => {
    vi.mocked(crmStoreApi.map).mockResolvedValue(mapResult([gps]))
    wrapper = mount(CrmStoreMap, {
      props: { query: { view: 'PUBLIC', size: 20 }, focusRow: gps },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    expect(markerOptions.map(marker => marker.position)).toEqual([[116.403372, 39.917931]])
    expect(map.setZoomAndCenter).toHaveBeenCalledWith(16, [116.403372, 39.917931])
    const link = new URL(wrapper.get('a[href*="uri.amap.com"]').attributes('href')!)
    expect(link.searchParams.get('position')).toBe('116.403372,39.917931')
  })
})

it('仅团队没有私海入口时拒绝直达，不回落本人', async () => {
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: ['crm:pool:team-read'] })
  await mountPage('mine?team=1&storeId=42')
  expect(crmStoreApi.context).toHaveBeenCalledWith('TEAM')
  expect(crmStoreApi.list).not.toHaveBeenCalled()
  expect(crmStoreApi.detail).not.toHaveBeenCalled()
})

it('双权直达按团队重读门店，不能打开本人企微池', async () => {
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions: ['crm:pool:team-read', 'crm:pool:private-read'] })
  vi.mocked(crmStoreApi.detail).mockResolvedValue(sampleStore)
  const page = await mountPage('mine?team=1&storeId=42')
  expect(crmStoreApi.detail).toHaveBeenCalledWith('42', 'TEAM')
  expect(page.text()).not.toContain('企微私域')
})

it('新页预检失败不回落或并列展示旧私域弹窗', async () => {
  vi.stubEnv('VITE_CRM_WECOM_CUSTOMER_JUMP', 'true')
  const pinia = createPinia()
  const permissions = ['crm:pool:private-read', 'crm:wecom-customer:read', 'crm:store:wecom-status', 'crm:store:wecom-identity']
  const access = useSupplyAuthorizationStore(pinia)
  const auth = useAuthStore(pinia)
  const menu = useNavigationStore(pinia)
  access.$patch({ context: { mode: 'ACTIVE', version: 1, permissions } })
  auth.user = { id: 'operator', tenantId: 'sample', permissions } as NonNullable<typeof auth.user>
  menu.navigationByApplication.SUPPLY_CHAIN = [{
    id: 'sample', parentId: null, code: 'SUPPLY_CHAIN.PAGE.CRM_WECOM_CUSTOMERS', type: 'PAGE', visible: true,
    displayName: '企微客户', permissionCode: 'crm:wecom-customer:read', routeKey: 'supply.crm.people.wecom',
    routePath: '/supply-chain/crm/people/wecom', children: [], keepAlive: false, sortOrder: 0, iconKey: null,
  }]
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions })
  const probe = vi.spyOn(wecomCustomers, 'search').mockRejectedValue(new Error('disabled'))
  try {
    const page = await mountPage('mine', pinia)
    await page.findAll('button').find(b => b.text() === '企微客户')!.trigger('click')
    await flushPromises()
    expect(probe).toHaveBeenCalledWith({ view: 'MINE' }, 1, 1, expect.any(AbortSignal))
    expect(page.text()).not.toContain('企微私域')
    expect(document.querySelector('.wecom-overview')).toBeNull()
    access.$patch({ context: { version: 2, permissions: [] } })
    await flushPromises()
    expect(page.text()).toContain('授权已变化')
    expect(page.text()).not.toContain(sampleStore.name)
  } finally {
    probe.mockRestore()
    vi.unstubAllEnvs()
  }
})

function integration() {
  vi.stubEnv('VITE_CRM_STORE_DETAIL_ENABLED','true')
  vi.stubEnv('VITE_CRM_STORE_SOURCES_ENABLED','true')
  const pinia = createPinia()
  const permissions = ['crm:store:library-read','crm:store:manage','crm:store:history-read','crm:store:source-read']
  const auth = useAuthStore(pinia)
  auth.user = { id: 'operator', tenantId: 'sample', permissions } as NonNullable<typeof auth.user>
  useSupplyAuthorizationStore(pinia).$patch({ context: { mode:'ACTIVE', version:1, permissions } })
  const stamp = { policyVersion:1, masterRevision:'2', summaryRevision:'3', currentOwnershipId:null, ownershipRevision:null }
  const extra = { ...stamp, storeId:sampleStore.id, view:'ALL' as const, adminAreaVersion:'区划样本版本', asOf:'2026-01-01T00:00:00Z' }
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions })
  vi.mocked(crmStoreApi.detail).mockResolvedValue({ ...sampleStore,...stamp })
  vi.mocked(crmStoreApi.profile).mockResolvedValue(extra as Awaited<ReturnType<typeof crmStoreApi.profile>>)
  vi.mocked(crmStoreApi.sources).mockResolvedValue({ storeId:sampleStore.id, status:'NOT_CONNECTED' })
  return { pinia, extra }
}
it.each([true, false])('合作门店按权限独立展示订单和订货宝来源，撤权清空详情，来源权限为 %s', async (withSource) => {
  const { pinia, extra } = integration()
  const access = useSupplyAuthorizationStore(pinia)
  const auth = useAuthStore(pinia)
  const permissions = ['crm:pool:cooperated-read','crm:store:library-read','order:register-orders:read']
  if (withSource) permissions.push('crm:store:source-read')
  access.$patch({ context: { mode: 'ACTIVE', version: 1, permissions } })
  auth.user = { id: 'operator', tenantId: 'sample', permissions } as NonNullable<typeof auth.user>
  useNavigationStore(pinia).navigationByApplication.SUPPLY_CHAIN = [{
    id: 'orders', parentId: null, code: 'SUPPLY_CHAIN.PAGE.ORDERS', type: 'PAGE', visible: true,
    displayName: '销售订单', permissionCode: 'order:register-orders:read', routeKey: 'supply.order.sales-orders',
    routePath: '/supply-chain/order/sales-orders', children: [], keepAlive: false, sortOrder: 0, iconKey: null,
  }]
  const customer = '9007199254740993123'
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, permissions })
  vi.mocked(crmStoreApi.profile).mockResolvedValue({ ...extra, view: 'COOPERATED' } as Awaited<ReturnType<typeof crmStoreApi.profile>>)
  vi.mocked(crmStoreApi.sources).mockResolvedValue({ storeId: sampleStore.id, status: 'CONNECTED', items: [{
    sourceName: '订货宝', sourceCode: '001', customerCode: 'CUS01', sourceObjectId: customer, branch: '测试',
    fromMs: 1, untilMs: 2, historicalCodes: [], syncedAt: null, status: 'ACTIVE',
  }] })
  const list = vi.spyOn(registerApi, 'getOrderRegisterOrders').mockResolvedValue(
    { items: [], stores: {}, total: 0 } as unknown as registerApi.OrderRegisterOrderPage,
  )
  try {
    const page = await mountPage('cooperated', pinia)
    await page.get('.store-name').trigger('click')
    await flushPromises()
    expect(document.body.textContent?.includes(customer)).toBe(withSource)
    expect(document.querySelector('#tab-sources')?.textContent).toBe(withSource ? '订货宝同步' : undefined)
    if (withSource) expect(crmStoreApi.sources).toHaveBeenCalledWith(sampleStore.id, expect.any(AbortSignal), 'COOPERATED')
    else expect(crmStoreApi.sources).not.toHaveBeenCalled()
    expect(list).not.toHaveBeenCalled()
    document.querySelector<HTMLElement>('#tab-orders')!.click()
    await flushPromises()
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ storeId: sampleStore.id }), expect.anything())
    access.$patch({ context: { version: 2, permissions: [] } })
    await flushPromises()
    expect(document.querySelector('#tab-orders')).toBeNull()
    expect(document.body.textContent).not.toContain(customer)
  } finally { list.mockRestore() }
})
it('四区仅合并同版本资料，第一次冲突整店重读，超过 30 秒仍可按权限加载经营记录', async () => {
  vi.useFakeTimers()
  const { pinia,extra } = integration()
  vi.mocked(crmStoreApi.profile).mockResolvedValueOnce({ ...extra, summaryRevision:'1' } as Awaited<ReturnType<typeof crmStoreApi.profile>>)
  vi.mocked(crmStoreApi.visits).mockResolvedValue([])
  const page=await mountPage('library',pinia)
  await page.get('.store-name').trigger('click')
  await flushPromises()
  expect(crmStoreApi.detail).toHaveBeenCalledTimes(2)
  expect(document.body.textContent).toContain('区划样本版本')
  expect(document.body.textContent).toContain('来源信息')
  expect(crmStoreApi.visits).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(31000)
  document.querySelector<HTMLElement>('#tab-history')!.click()
  await flushPromises()
  expect(crmStoreApi.visits).toHaveBeenCalledTimes(1)
  expect(document.body.textContent).toContain('区划样本版本')
})
it('无员工管理员填写联系人，超过一分钟、切窗和等效刷新保留草稿，撤权立即清除', async () => {
  vi.useFakeTimers()
  const { pinia } = integration()
  const access = useSupplyAuthorizationStore(pinia)
  const list = vi.spyOn(crmStoreContactsApi, 'list').mockResolvedValue([])
  const summary = vi.spyOn(crmWecomApi, 'storeSummary').mockResolvedValue({
    contacts: 0, phoneContacts: 0, wecomContacts: null, dataStatus: 'NOT_CONNECTED',
  })
  try {
    vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, employeeId: null, permissions: access.context!.permissions })
    const page = await mountPage('library', pinia)
    await page.get('.store-name').trigger('click')
    await flushPromises()
    document.querySelector<HTMLElement>('#tab-contacts')!.click()
    await flushPromises()
    Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === '新增联系人')!.click()
    await flushPromises()
    const draft = () => document.querySelector<HTMLInputElement>('input[aria-label="姓名或称呼"]')
    draft()!.value = '测试联系人'
    draft()!.dispatchEvent(new Event('input'))
    window.dispatchEvent(new Event('blur'))
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('focus'))
    access.$patch({ context: { permissions: [...access.context!.permissions].reverse() } })
    await vi.advanceTimersByTimeAsync(61000)
    expect(draft()?.value).toBe('测试联系人')
    expect(list).toHaveBeenCalledTimes(1)
    access.$patch({ context: { permissions: [] } })
    await flushPromises()
    expect(draft()).toBeNull()
    expect(document.querySelector('.store-detail')).toBeNull()
  } finally {
    list.mockRestore()
    summary.mockRestore()
  }
})
it('门店复核发现当前门店已不在授权范围时关闭详情', async () => {
  const { pinia } = integration()
  const page = await mountPage('library', pinia)
  await page.get('.store-name').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('区划样本版本')
  vi.mocked(crmStoreApi.detail).mockRejectedValueOnce({ response: { status: 403 } })
  window.dispatchEvent(new Event('focus'))
  await flushPromises()
  expect(document.querySelector('.store-detail')).toBeNull()
})
it('普通角色保持前台时定期复核归属，关闭后不再发请求', async () => {
  vi.useFakeTimers()
  const { pinia } = integration()
  const page = await mountPage('library', pinia)
  await page.get('.store-name').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('区划样本版本')
  vi.mocked(crmStoreApi.detail).mockResolvedValueOnce({ ...sampleStore, policyVersion: 1, currentOwnershipId: 'changed' })
  await vi.advanceTimersByTimeAsync(31000)
  expect(document.querySelector('.store-detail')).toBeNull()
  await vi.advanceTimersByTimeAsync(60000)
  expect(crmStoreApi.detail).toHaveBeenCalledTimes(2)
})
it('切店和权限变更终止在途资料，不展示迟到结果', async () => {
  const { pinia,extra } = integration()
  let done!: (value: Awaited<ReturnType<typeof crmStoreApi.profile>>) => void
  vi.mocked(crmStoreApi.profile).mockImplementationOnce(() => new Promise(resolve => { done=resolve }))
  const page=await mountPage('library',pinia)
  await page.get('.store-name').trigger('click')
  await flushPromises()
  const signal = vi.mocked(crmStoreApi.profile).mock.calls[0][2]
  useSupplyAuthorizationStore(pinia).$patch({ context: {version:2, permissions:[]} })
  expect(signal.aborted).toBe(true)
  done(extra as Awaited<ReturnType<typeof crmStoreApi.profile>>)
  await flushPromises()
  expect(document.body.textContent).not.toContain('区划样本版本')
  expect(crmStoreApi.sources).not.toHaveBeenCalled()
})
it('公海兼容旧服务时也不显示销售身份、核验或附件', async () => {
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext,permissions:['crm:store:manage','crm:store:history-read','crm:store:visit-review'] })
  vi.mocked(crmStoreApi.visits).mockResolvedValue([{status:'EFFECTIVE',visitedAt:'2026-01-01',salespersonId:'PRIVATE',resultSummary:'PRIVATE',captureRef:'PRIVATE'} as StoreVisit])
  const page=await mountPage()
  await page.get('.store-name').trigger('click')
  await flushPromises()
  document.querySelector<HTMLElement>('#tab-visits')!.click()
  await flushPromises()
  expect(document.querySelector('#tab-contacts')).toBeNull()
  expect(document.body.textContent).not.toContain('PRIVATE')
  expect(document.body.textContent).not.toContain('标记无效')
})

it('无员工管理员的覆盖页保留等效刷新结果，来源待核验不显示零比例，真实撤权立即撤下', async () => {
  const pinia = createPinia()
  const access = useSupplyAuthorizationStore(pinia)
  const auth = useAuthStore(pinia)
  const permissions = ['crm:coverage:read', 'crm:store:library-read']
  access.$patch({ context: { mode: 'ACTIVE', version: 5, permissions } })
  auth.user = { id: 'operator', tenantId: 'sample', permissions } as NonNullable<typeof auth.user>
  vi.mocked(crmStoreApi.context).mockResolvedValue({ ...storeContext, employeeId: null, permissions })
  const unknown = { status: 'NOT_CONNECTED' as const, knownTotal: 0, knownPositive: 0, unknownCount: 10, asOf: null }
  vi.mocked(crmStoreApi.coverage).mockResolvedValue({
    total: 10, publicCount: 4, privateCount: 6, visitedCount: 0, connectedCount: 0, cooperatedCount: 0,
    tierA: 0, tierB: 0, tierC: 0, unratedCount: 10, unknownVisitCount: 10, unknownWecomCount: 10,
    unknownCooperationCount: 8, visit: unknown, wecom: unknown,
    cooperation: { ...unknown, status: 'PARTIAL', knownTotal: 2, unknownCount: 8 },
  })
  const page = await mountPage('analysis', pinia)
  expect(page.text()).toContain('未接入')
  expect(page.text()).toContain('待核验（已知 0 / 2）')
  expect(page.text()).not.toContain('0.0%')
  auth.user = { ...auth.user, permissions: [...permissions].reverse() }
  access.$patch({ context: { permissions: [...permissions, ...permissions].reverse() } })
  await flushPromises()
  expect(page.text()).not.toContain('授权已变化')
  expect(page.text()).toContain('待核验（已知 0 / 2）')
  access.$patch({ context: { permissions: [] } })
  await flushPromises()
  expect(page.text()).toContain('授权已变化')
  expect(page.text()).not.toContain('已知 0 / 2')
})
