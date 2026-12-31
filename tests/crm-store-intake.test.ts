import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElCascader, ElSelectV2, ElSelect } from 'element-plus'
import CrmStoreIntake from '@/views/supply-chain/crm/CrmStoreIntake.vue'
import CrmStoreLocationPicker from '@/views/supply-chain/crm/CrmStoreLocationPicker.vue'
import CrmStoreStatusEditor from '@/views/supply-chain/crm/CrmStoreStatusEditor.vue'
import CrmStoreLeadReview from '@/views/supply-chain/crm/CrmStoreLeadReview.vue'
import { crmStoreApi, type StoreLead, type StorePoi } from '@/api/core/crm-store'
import type { DictItemView } from '@/api/core/business-settings'
import { ApiError } from '@/api/core/error'
import { sampleStore, storeContext } from './fixtures/crm-stores'

vi.mock('@/api/core/crm-store', () => ({
  crmStoreApi: {
    intakeContext: vi.fn(),
    intakeLookup: vi.fn(),
    intakeCandidates: vi.fn(),
    similarStores: vi.fn(),
    similarMap: vi.fn(),
    admit: vi.fn(),
    admitMap: vi.fn(),
    submit: vi.fn(),
    resubmit: vi.fn(),
    businessStatus: vi.fn(),
    storefrontPhoto: vi.fn(),
    requestStorefrontReview: vi.fn(),
    reviewLookup: vi.fn(),
    review: vi.fn(),
  },
}))
const item = (code: string, name: string, dict = 'CRM_STORE_BUSINESS_STATUS'): DictItemView => ({
  id: code,
  dictionaryCode: dict,
  dictionaryItemCode: code,
  dictionaryItemName: name,
  dictionaryItemLevel: 1,
  parentDictionaryItemCode: null,
  remark: null,
  ordinal: 1,
  revision: 1,
  enabled: true,
})
const statuses = [
  item('UNKNOWN', '待核实'),
  item('OPEN', '营业中'),
  item('TEMP_CLOSED', '暂停营业（自定义名称）'),
  item('CLOSED', '已停业'),
]
const storeTypes = [item('POI_080113', '台球厅', 'CRM_STORE_TYPE')]
const poi: StorePoi = {
  id: 'B001',
  name: '核实台球厅',
  address: '湖墅南路1号',
  areaCode: '330105',
  longitude: 120.16,
  latitude: 30.28,
  publicPhone: null,
  typeCode: '080113',
}
const lead: StoreLead = {
  id: '88',
  name: '提报球馆',
  address: '提报地址',
  areaCode: '330105',
  longitude: 120.15,
  latitude: 30.25,
  status: 'REJECTED',
  submittedAt: '2026-11-04T00:00:00Z',
  submitterUserId: 'SYSTEM',
  reviewerUserId: null,
  reviewedAt: null,
  reviewReason: '补充资料',
  resultStoreId: null,
  publicPhone: null,
  storeTypeCode: 'POI_080113',
  coordinateSystem: 'GCJ02',
  revision: 2,
}
let wrapper: VueWrapper
async function button(text: string) {
  const node = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)
  expect(node).toBeTruthy()
  node!.click()
  await flushPromises()
}
async function input(label: string, value: string) {
  const node = document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement
  expect(node).toBeTruthy()
  node.value = value
  node.dispatchEvent(new Event('input', { bubbles: true }))
  await flushPromises()
}
async function attachPhoto() {
  const input = document.querySelector('[aria-label="选择门头照片"]') as HTMLInputElement
  const photo = new File(['test'], 'sign.jpg', {type: 'image/jpeg'})
  Object.defineProperty(input, 'files', {value: [photo], configurable: true})
  input.dispatchEvent(new Event('change', {bubbles: true}))
  await flushPromises()
  return photo
}
async function intake(existingLead?: StoreLead) {
  wrapper = mount(CrmStoreIntake, {
    attachTo: document.body,
    props: { storeTypes, statuses, lead: existingLead },
    global: { plugins: [ElementPlus] },
  })
  await flushPromises()
}
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(crmStoreApi.intakeContext).mockResolvedValue(storeContext)
  vi.mocked(crmStoreApi.intakeLookup).mockResolvedValue([])
  vi.mocked(crmStoreApi.intakeCandidates).mockResolvedValue([poi])
  vi.mocked(crmStoreApi.admit).mockResolvedValue({ storeId: '99', name: poi.name })
  vi.mocked(crmStoreApi.submit).mockResolvedValue({ ...lead, status: 'PENDING_REVIEW' })
  vi.mocked(crmStoreApi.resubmit).mockResolvedValue({
    ...lead,
    status: 'PENDING_REVIEW',
    revision: 3,
  })
  vi.mocked(crmStoreApi.businessStatus).mockResolvedValue(undefined)
  vi.mocked(crmStoreApi.reviewLookup).mockResolvedValue([sampleStore])
  vi.mocked(crmStoreApi.review).mockResolvedValue({ ...lead, status: 'APPROVED' })
})
afterEach(() => {
  wrapper?.unmount()
  document.body.innerHTML = ''
})

function quota(reason = 'AMAP_DAILY_LIMIT') {
  return new ApiError({ code: 'SERVICE_UNAVAILABLE', details: [
    { field: 'amap', reason, message: 'upstream secret' },
  ] }, 503)
}

describe('unified store intake', () => {
  async function enterProposal() {
    vi.mocked(crmStoreApi.intakeContext).mockResolvedValueOnce({
      ...storeContext, similarStoresEnabled: true, pendingLocationReviewEnabled: true,
    })
    await intake()
    await input('新增门店名称', '星球台球俱乐部')
    await button('查找已有门店')
    await button('手动填写')
    expect(crmStoreApi.similarMap).not.toHaveBeenCalled()
    wrapper.findAllComponents(ElSelectV2).at(-1)!.vm.$emit('update:modelValue', '330105')
    await flushPromises()
  }
  const sameCounty = {
    name: '星球俱乐部', areaCode: '330105', storeId: '887', address: '湖墅南路3号',
    creationSource: 'MANUAL' as const, state: 'PUBLIC' as const,
  }
  const similarPoi = { ...poi, name: '星球台球', provider: 'TIANDITU' as const, ticket: 'proof' }
  it('同区近似核对按公海档案去重、排除外区和无回执新店，确认地图候选可直接入公海', async () => {
    vi.mocked(crmStoreApi.similarStores).mockResolvedValueOnce([
      sameCounty, { ...sameCounty, areaCode: '330110', storeId: '888', name: '外区公海' },
    ])
    vi.mocked(crmStoreApi.similarMap).mockResolvedValueOnce({ coordinateSystem: 'GCJ02', items: [
      { state: 'PUBLIC', storeId: '887', poi: { ...poi, name: '重复公海档案' } },
      { state: 'NEW', poi: { ...poi, name: '无回执' } },
      { state: 'NEW', poi: { ...similarPoi, areaCode: '330110', name: '外区地图' } },
      { state: 'NEW', poi: similarPoi },
    ] })
    vi.mocked(crmStoreApi.admitMap).mockResolvedValueOnce({ storeId: '99', name: similarPoi.name })
    await enterProposal()
    expect(crmStoreApi.similarStores).toHaveBeenCalledWith('星球台球俱乐部', '330105', expect.anything())
    expect(crmStoreApi.similarMap).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('同区有 2 家相似门店')
    expect(document.body.textContent).not.toMatch(/外区|重复公海|无回执/)
    expect(document.body.textContent).toContain('请先核对相似门店')
    await button('查看公海门店')
    expect(wrapper.emitted('navigate')).toContainEqual(['PUBLIC', '887'])
    await button('选择并核对入公海')
    expect(document.body.textContent).toContain('天地图')
    await button('确认入公海')
    expect(crmStoreApi.admitMap).toHaveBeenCalledWith('proof', expect.any(String))
    expect(crmStoreApi.submit).not.toHaveBeenCalled()
  })
  it('地图故障仍能核对公海，选择都不是后保留手工资料并正常提审', async () => {
    vi.mocked(crmStoreApi.similarStores).mockResolvedValueOnce([sameCounty])
    vi.mocked(crmStoreApi.similarMap).mockRejectedValueOnce(quota())
    await enterProposal()
    expect(document.body.textContent).toContain('地图暂时无法核对')
    expect(document.body.textContent).not.toContain('upstream secret')
    await input('新增详细地址', '湖墅南路97号')
    await button('都不是，继续提报')
    expect(document.body.textContent).toContain('已确认都不是')
    wrapper.findComponent(ElCascader).vm.$emit('update:modelValue', 'POI_080113')
    wrapper.findComponent(CrmStoreLocationPicker).vm.$emit('picked', 120.15, 30.25, 'WGS84')
    await attachPhoto()
    await button('提交审核')
    const submitted = vi.mocked(crmStoreApi.submit).mock.calls[0][0]
    expect(submitted).toMatchObject({ name: '星球台球俱乐部', address: '湖墅南路97号', areaCode: '330105' })
    expect(crmStoreApi.admitMap).not.toHaveBeenCalled()
    expect(crmStoreApi.similarMap).toHaveBeenCalledTimes(1)
  })
  it('改名期间取消旧查询，只在离开名称框后核对一次，迟到的旧结果不覆盖新名称', async () => {
    let finish!: (rows: (typeof sameCounty)[]) => void
    vi.mocked(crmStoreApi.similarStores)
      .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValueOnce([])
    vi.mocked(crmStoreApi.similarMap).mockResolvedValue({ coordinateSystem: 'GCJ02', items: [] })
    await enterProposal()
    const title = document.querySelector('[aria-label="新增门店名称"]')!
    title.dispatchEvent(new Event('focus'))
    await input('新增门店名称', '新星')
    await input('新增门店名称', '新星桌球馆')
    expect(crmStoreApi.similarMap).toHaveBeenCalledTimes(1)
    expect(vi.mocked(crmStoreApi.similarMap).mock.calls[0][2].aborted).toBe(true)
    title.dispatchEvent(new Event('blur'))
    await flushPromises()
    finish([sameCounty])
    await flushPromises()
    expect(crmStoreApi.similarMap).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).toContain('未发现同区相似门店')
    expect(document.body.textContent).not.toContain(sameCounty.name)
  })
  it.each([['TIANDITU','天地图'],['AMAP','高德地图']] as const)('确认 %s 搜索结果直接加入公海，携带回执且无需审核', async (provider, label) => {
    vi.mocked(crmStoreApi.intakeCandidates).mockResolvedValueOnce([{...poi, provider, ticket:'server-receipt'}])
    vi.mocked(crmStoreApi.admitMap).mockResolvedValueOnce({storeId:'99',name:poi.name})
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    expect(document.querySelector('.candidate .store-origin')?.getAttribute('aria-label')).toContain(label)
    expect(document.querySelector('.candidate .store-origin img')).toBeTruthy()
    await button('选择门店')
    expect(document.body.textContent).toContain('无需审核')
    await button('确认入公海')
    expect(crmStoreApi.admitMap).toHaveBeenCalledWith('server-receipt',expect.any(String))
    expect(crmStoreApi.submit).not.toHaveBeenCalled()
    expect(crmStoreApi.admit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('门店已进入公海')
  })
  it('两家地图都故障时可现场定位，手动提报不携带地图身份', async () => {
    vi.mocked(crmStoreApi.intakeContext).mockResolvedValueOnce({...storeContext,pendingLocationReviewEnabled:true})
    vi.mocked(crmStoreApi.intakeCandidates).mockRejectedValueOnce(new ApiError({code:'SERVICE_UNAVAILABLE',details:[
      {field:'amap',reason:'AMAP_DAILY_LIMIT',message:'secret'},
      {field:'tianditu',reason:'TIANDITU_LIMIT',message:'secret'}
    ]},503))
    await intake()
    await input('新增门店名称', '新门店')
    await button('查找已有门店')
    await button('地图找店')
    expect(document.body.textContent).toContain('高德和天地图当前均无法查询')
    expect(document.body.textContent).not.toContain('secret')
    await button('手动填写')
    wrapper.findAllComponents(ElSelectV2).at(-1)!.vm.$emit('update:modelValue', '330105')
    await flushPromises()
    wrapper.findComponent(ElCascader).vm.$emit('update:modelValue', 'POI_080113')
    wrapper.findComponent(CrmStoreLocationPicker).vm.$emit('picked', 120.15, 30.25, 'WGS84')
    await input('新增详细地址', '省道37号')
    await attachPhoto()
    await button('提交审核')
    const command = vi.mocked(crmStoreApi.submit).mock.calls[0][0]
    expect(command.locationPending).toBe(true)
    expect(command.coordinateSystem).toBe('GCJ02')
    expect(command.longitude).not.toBe(120.15)
    expect(command.amapPoiId).toBeUndefined()
    expect(crmStoreApi.admitMap).not.toHaveBeenCalled()
    expect(crmStoreApi.admit).not.toHaveBeenCalled()
  })
  it('来源不明不根据主高德 ID 推断，后补身份不能覆盖建档来源', async () => {
    vi.mocked(crmStoreApi.intakeLookup).mockResolvedValueOnce([
      {...sampleStore,creationSource:'TIANDITU'}, {...sampleStore,id:'22',creationSource:'MANUAL'},
      {...sampleStore,id:'23',creationSource:'UNKNOWN'}
    ])
    await intake()
    await input('新增门店名称', '门店')
    await button('查找已有门店')
    expect([...document.querySelectorAll('.candidate .store-origin')].map(n=>n.getAttribute('title')?.split(' · ').at(-1)))
      .toEqual(['天地图','手动新增','历史档案未记录来源'])
  })
  it('keeps local lookup and manual submission available when the daily search quota runs out', async () => {
    vi.mocked(crmStoreApi.intakeCandidates).mockRejectedValueOnce(quota())
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    expect(document.body.textContent).toContain('高德查询额度受限')
    expect(document.body.textContent).not.toContain('地图候选 0 家')
    expect(document.body.textContent).not.toContain('upstream secret')
    await input('新增门店名称', '另一家球馆')
    await button('查找已有门店')
    await button('地图找店')
    expect(crmStoreApi.intakeLookup).toHaveBeenCalledTimes(2)
    expect(crmStoreApi.intakeCandidates).toHaveBeenCalledTimes(1)
    await button('手动填写')
    expect(document.body.textContent).toContain('提交审核')
  })
  it('does not spend a second query on a repeated search, including an empty response', async () => {
    vi.mocked(crmStoreApi.intakeCandidates).mockResolvedValueOnce([])
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    await button('地图找店')
    expect(crmStoreApi.intakeCandidates).toHaveBeenCalledTimes(1)
    await input('新增门店名称', '新店名')
    await button('查找已有门店')
    await button('地图找店')
    expect(crmStoreApi.intakeCandidates).toHaveBeenCalledTimes(2)
  })
  it('does not replace manual input with a late map result or send concurrent lookups', async () => {
    let resolve!: (rows: StorePoi[]) => void
    vi.mocked(crmStoreApi.intakeCandidates).mockReturnValueOnce(new Promise(done => { resolve = done }))
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    await button('地图找店')
    await button('手动填写')
    resolve([poi])
    await flushPromises()
    expect(crmStoreApi.intakeCandidates).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).not.toContain(poi.name)
    expect(document.body.textContent).toContain('手动提报资料')
  })
  it('prevents repeated admission requests after POI quota failure without blocking a manual correction', async () => {
    vi.mocked(crmStoreApi.admit).mockRejectedValueOnce(quota())
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    await button('选择门店')
    await button('确认入公海')
    await button('确认入公海')
    expect(crmStoreApi.admit).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('请改为手动提报')
    await button('资料不符，改为手动提报')
    const photo = await attachPhoto()
    await button('提交审核')
    expect(crmStoreApi.submit).toHaveBeenCalledWith(expect.objectContaining({ amapPoiId: poi.id }),photo)
  })
  it('ignores a late GPS callback when the user selects a different district', async () => {
    const requests: PositionCallback[] = []
    const original = Object.getOwnPropertyDescriptor(navigator, 'geolocation')
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: {
      getCurrentPosition: (cb: PositionCallback) => { requests.push(cb) },
    } })
    try {
      await intake({ ...lead, hasStorefrontPhoto: true })
      const picker = wrapper.findComponent(CrmStoreLocationPicker)
      await button('使用当前位置')
      wrapper.findAllComponents(ElSelectV2).at(-1)!.vm.$emit('update:modelValue', '')
      await flushPromises()
      requests[0]!({ coords: { accuracy: 20, longitude: 120.1, latitude: 30.2 } } as GeolocationPosition)
      expect(picker.emitted('picked')).toBeUndefined()
    } finally {
      if (original) Object.defineProperty(navigator, 'geolocation', original)
      else Reflect.deleteProperty(navigator, 'geolocation')
    }
  })
  it('searches the company first, submits only the selected POI identity, and does not claim', async () => {
    await intake()
    await input('新增门店名称', '核实球馆')
    expect(document.body.textContent).not.toContain('地图找店')
    await button('查找已有门店')
    expect(crmStoreApi.intakeLookup).toHaveBeenCalledWith('核实球馆', '330100')
    await button('地图找店')
    await button('选择门店')
    await button('确认入公海')
    expect(crmStoreApi.admit).toHaveBeenCalledWith(poi.id, expect.any(String))
    expect(crmStoreApi.submit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('门店已进入公海')
    expect(document.body.textContent).toContain('前往公海')
    expect(wrapper.emitted('navigate')).toBeUndefined()
    await button('前往公海')
    expect(wrapper.emitted('navigate')).toEqual([['PUBLIC', '99']])
  })
  it('invalidates stale company and Amap results when query identity changes', async () => {
    let resolve!: (rows: StorePoi[]) => void
    vi.mocked(crmStoreApi.intakeCandidates).mockReturnValue(
      new Promise((done) => {
        resolve = done
      }),
    )
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    await input('新增门店名称', '另一家')
    resolve([poi])
    await flushPromises()
    expect(document.body.textContent).not.toContain(poi.name)
    expect(document.body.textContent).not.toContain('确认入公海')
  })
  it('manual entry submits a typed, located proposal for review without creating a store', async () => {
    await intake()
    await input('新增门店名称', '手动球馆')
    await button('查找已有门店')
    await button('手动填写')
    wrapper.findAllComponents(ElSelectV2).at(-1)!.vm.$emit('update:modelValue', '330105')
    await flushPromises()
    expect(document.body.textContent).not.toContain('所属区县已变化')
    wrapper.findComponent(ElCascader).vm.$emit('update:modelValue', 'POI_080113')
    wrapper.findComponent(CrmStoreLocationPicker).vm.$emit('picked', 120.15, 30.25, 'WGS84')
    await input('新增详细地址', '手动地址')
    await button('提交审核')
    expect(crmStoreApi.submit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('请上传能看清完整店名的门头照片')
    const photo = await attachPhoto()
    await button('提交审核')
    expect(crmStoreApi.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '手动球馆',
        areaCode: '330105',
        address: '手动地址',
        longitude: 120.15,
        latitude: 30.25,
        coordinateSystem: 'WGS84',
        storeTypeCode: 'POI_080113',
        publicPhone: null,
      }),
      photo,
    )
    expect(crmStoreApi.admit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('门店已提交审核')
  })
  it('can send the original rejected sign to manual review without resubmitting the form or photo', async () => {
    const rejected = {...lead, hasStorefrontPhoto: true, storefrontReviewAvailable: true, reviewReason: '未能核对招牌'}
    vi.mocked(crmStoreApi.resubmit).mockResolvedValue(rejected)
    vi.mocked(crmStoreApi.requestStorefrontReview).mockRejectedValueOnce(new Error('网络中断'))
      .mockResolvedValue({...rejected, status: 'PENDING_REVIEW', storefrontReviewAvailable: false, reviewReason: '销售申请门头人工审核'})
    await intake({...lead, hasStorefrontPhoto: true})
    await button('重新提交审核')
    expect(document.body.textContent).toContain('待补证')
    await button('申请人工审核')
    expect(document.body.textContent).toContain('网络中断')
    await button('申请人工审核')
    expect(crmStoreApi.requestStorefrontReview).toHaveBeenCalledTimes(2)
    expect(vi.mocked(crmStoreApi.requestStorefrontReview).mock.calls[0]).toEqual(vi.mocked(crmStoreApi.requestStorefrontReview).mock.calls[1])
    expect(crmStoreApi.resubmit).toHaveBeenCalledTimes(1)
    expect(document.body.textContent).toContain('门店已提交审核')
  })
  it('keeps the editable form after an unreadable photo and shows the automatic result after replacement', async () => {
    const unreadable = '照片无法辨别门店名称，请正面重新拍摄，确保完整招牌入镜、文字清晰。'
    vi.mocked(crmStoreApi.resubmit)
      .mockRejectedValueOnce(new Error(unreadable))
      .mockResolvedValueOnce({ ...lead, status: 'APPROVED', resultStoreId: '72', reviewReason: '门头与名录查重通过' })
    await intake(lead)
    await attachPhoto()
    await button('重新提交审核')
    expect(document.body.textContent).toContain(unreadable)
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(document.querySelector('[aria-label="新增详细地址"]')).not.toBeNull()
    await attachPhoto()
    await button('重新提交审核')
    expect(document.body.textContent).toContain('门店已进入公海')
    expect(wrapper.emitted('saved')).toHaveLength(1)
  })
  it('editing provider facts switches to manual review and removes the direct-admission action', async () => {
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    await button('选择门店')
    await button('资料不符，改为手动提报')
    const photo = await attachPhoto()
    await input('新增详细地址', '实际地址2号')
    await button('提交审核')
    expect(crmStoreApi.admit).not.toHaveBeenCalled()
    expect(crmStoreApi.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: poi.name,
        address: '实际地址2号',
        storeTypeCode: 'POI_080113',
      }),
      photo,
    )
  })
  it('keeps provider errors visible and permits manual fallback', async () => {
    vi.mocked(crmStoreApi.intakeCandidates).mockRejectedValue(new Error('高德暂不可用'))
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    expect(document.body.textContent).toContain('高德暂不可用')
    await button('手动填写')
    expect(document.body.textContent).toContain('提交审核')
    expect(crmStoreApi.admit).not.toHaveBeenCalled()
  })
  it('requires an explicit choice before reusing a saved sign after an invalid replacement', async () => {
    await intake({ ...lead, hasStorefrontPhoto: true })
    const picker = document.querySelector<HTMLInputElement>('[aria-label="选择门头照片"]')!
    Object.defineProperty(picker, 'files', { value: [new File(['image'], 'sign.gif', { type: 'image/gif' })] })
    picker.dispatchEvent(new Event('change', { bubbles: true }))
    await flushPromises()
    await button('重新提交审核')
    expect(crmStoreApi.resubmit).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('请选择非空且小于 16 MB')
    await button('沿用原照片')
    await button('重新提交审核')
    expect(crmStoreApi.resubmit).toHaveBeenCalledOnce()
  })
  it('rechecks a selected map store on the original proposal while retaining its phone and photo', async () => {
    const returned = { ...lead, hasStorefrontPhoto: true, publicPhone: '0571-12345678' }
    await intake(returned)
    await button('查找已有门店')
    await button('地图找店')
    await button('选择门店')
    await button('重新提交审核')
    expect(crmStoreApi.resubmit).toHaveBeenCalledWith(returned,
      expect.objectContaining({ amapPoiId: poi.id, name: poi.name, address: poi.address, publicPhone: returned.publicPhone }), undefined)
    expect(crmStoreApi.admit).not.toHaveBeenCalled()
    expect(crmStoreApi.submit).not.toHaveBeenCalled()
  })
  it('resubmits the original rejected record rather than creating another proposal', async () => {
    await intake({ ...lead, hasStorefrontPhoto: true })
    await input('新增详细地址', '补正地址')
    await button('重新提交审核')
    expect(crmStoreApi.resubmit).toHaveBeenCalledWith(
      { ...lead, hasStorefrontPhoto: true },
      expect.objectContaining({ address: '补正地址' }),
      undefined,
    )
    expect(crmStoreApi.submit).not.toHaveBeenCalled()
  })
  it('clears the old location when the proposal county changes and requires a new pick', async () => {
    vi.mocked(crmStoreApi.intakeContext).mockResolvedValue({
      ...storeContext,
      areas: [
        ...storeContext.areas,
        { code: '330106', name: '西湖区', level: 'COUNTY', parentCode: '330100', regionCode: null },
      ],
    })
    await intake({ ...lead, hasStorefrontPhoto: true })
    wrapper.findAllComponents(ElSelectV2).at(-1)!.vm.$emit('update:modelValue', '330106')
    await flushPromises()
    expect(wrapper.findComponent(CrmStoreLocationPicker).props('longitude')).toBeUndefined()
    expect(document.body.textContent).toContain('所属区县已变化')
    await button('重新提交审核')
    expect(crmStoreApi.resubmit).not.toHaveBeenCalled()
    wrapper.findComponent(CrmStoreLocationPicker).vm.$emit('picked', 120.1, 30.2, 'GCJ02')
    await flushPromises()
    await button('重新提交审核')
    expect(crmStoreApi.resubmit).toHaveBeenCalledWith(
      { ...lead, hasStorefrontPhoto: true },
      expect.objectContaining({ areaCode: '330106', longitude: 120.1, latitude: 30.2 }),
      undefined,
    )
  })
  it('does not show success on a duplicate admission response', async () => {
    vi.mocked(crmStoreApi.admit).mockRejectedValue(new Error('该高德 POI 已在商家库中'))
    await intake()
    await input('新增门店名称', '球馆')
    await button('查找已有门店')
    await button('地图找店')
    await button('选择门店')
    await button('确认入公海')
    expect(document.body.textContent).toContain('该高德 POI 已在商家库中')
    expect(wrapper.emitted('saved')).toBeUndefined()
    expect(document.body.textContent).not.toContain('门店已进入公海')
  })
})

describe('operating status and submission review', () => {
  it('uses configured status labels, requires evidence and sends the explicit owner context', async () => {
    wrapper = mount(CrmStoreStatusEditor, {
      attachTo: document.body,
      props: { store: sampleStore, statuses, management: false },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    expect(document.body.textContent).not.toContain('UNKNOWN')
    wrapper.findComponent(ElSelect).vm.$emit('update:modelValue', 'CLOSED')
    await flushPromises()
    await button('确认并留痕')
    expect(crmStoreApi.businessStatus).not.toHaveBeenCalled()
    await input('经营状态核实依据', '现场确认已撤店')
    await button('确认并留痕')
    expect(crmStoreApi.businessStatus).toHaveBeenCalledWith(
      sampleStore,
      'CLOSED',
      '现场确认已撤店',
      false,
      expect.any(String),
    )
    expect(wrapper.emitted('saved')).toEqual([[]])
    expect(document.body.textContent).toContain('结束当前归属')
  })
  it('does not allow status writes with an unavailable dictionary', async () => {
    wrapper = mount(CrmStoreStatusEditor, {
      attachTo: document.body,
      props: { store: sampleStore, statuses: [], management: true },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    expect(document.body.textContent).toContain('经营状态字典未加载')
    await input('经营状态核实依据', '核验')
    await button('确认并留痕')
    expect(crmStoreApi.businessStatus).not.toHaveBeenCalled()
  })
  it('loads the submitted storefront image in the review dialog and opens the original', async () => {
    vi.stubGlobal('IntersectionObserver', class {
      constructor(private readonly callback: (entries: { isIntersecting: boolean }[]) => void) {}
      observe() { this.callback([{ isIntersecting: true }]) }
      disconnect() {}
    })
    const original = URL.createObjectURL
    const revoke = URL.revokeObjectURL
    URL.createObjectURL = vi.fn(() => 'blob:storefront-original')
    URL.revokeObjectURL = vi.fn()
    try {
      vi.mocked(crmStoreApi.storefrontPhoto).mockResolvedValue(new Blob(['photo'], { type: 'image/png' }))
      wrapper = mount(CrmStoreLeadReview, {
        attachTo: document.body,
        props: { lead: { ...lead, hasStorefrontPhoto: true }, reviewMode: true, areas: [], statuses, storeTypes },
        global: { plugins: [ElementPlus] },
      })
      await flushPromises()
      expect(crmStoreApi.storefrontPhoto).toHaveBeenCalledWith(lead.id, true, expect.any(AbortSignal))
      const thumb = document.querySelector<HTMLButtonElement>('button[aria-label="放大提报球馆门头照片"]')!
      expect(thumb.querySelector('img')?.getAttribute('src')).toBe('blob:storefront-original')
      thumb.click()
      await flushPromises()
      expect(document.querySelector('.el-image-viewer__img')?.getAttribute('src')).toBe('blob:storefront-original')
      await wrapper.setProps({ lead: { ...lead, hasStorefrontPhoto: false } })
      await flushPromises()
      expect(document.body.textContent).toContain('未上传')
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:storefront-original')
    } finally {
      URL.createObjectURL = original
      URL.revokeObjectURL = revoke
      vi.unstubAllGlobals()
    }
  })
  it('requires a decision and corresponding reason before returning a proposal from the review dialog', async () => {
    wrapper = mount(CrmStoreLeadReview, { attachTo: document.body,
      props: { lead, areas: [], statuses, storeTypes }, global: { plugins: [ElementPlus] } })
    await flushPromises()
    await button('提交审核决定')
    const choices = document.querySelectorAll<HTMLInputElement>('[aria-label="审核决定"] input')
    choices[0]!.click()
    await flushPromises()
    await input('提报审核说明', '通过依据')
    choices[1]!.click()
    await flushPromises()
    await button('确认退回')
    expect(crmStoreApi.review).not.toHaveBeenCalled()
    await input('提报审核说明', '请补拍完整门头')
    await button('确认退回')
    expect(crmStoreApi.review).toHaveBeenCalledWith(lead.id, lead.revision, false, '请补拍完整门头',
      expect.objectContaining({ distinctConfirmed: false, existingStoreId: undefined }))
  })
  it('uses reviewer lookup and links a reviewed proposal without copying store history', async () => {
    vi.mocked(crmStoreApi.review).mockRejectedValueOnce(new Error('网络中断，请重试'))
    wrapper = mount(CrmStoreLeadReview, {
      attachTo: document.body,
      props: { lead, areas: storeContext.areas, statuses, storeTypes },
      global: { plugins: [ElementPlus] },
    })
    await flushPromises()
    document.querySelector<HTMLInputElement>('[aria-label="审核决定"] input')!.click()
    await flushPromises()
    await button('查重核对')
    await button('关联此门店')
    await input('提报审核说明', '核验为已有门店')
    await button('确认关联')
    expect(document.body.textContent).toContain('网络中断，请重试')
    await button('确认关联')
    expect(vi.mocked(crmStoreApi.review).mock.calls[0][4]?.requestId).toBe(
      vi.mocked(crmStoreApi.review).mock.calls[1][4]?.requestId,
    )
    expect(crmStoreApi.reviewLookup).toHaveBeenCalledWith(lead.name, lead.areaCode)
    expect(crmStoreApi.intakeLookup).not.toHaveBeenCalled()
    expect(crmStoreApi.review).toHaveBeenCalledWith(
      lead.id,
      lead.revision,
      true,
      '核验为已有门店',
      expect.objectContaining({
        existingStoreId: sampleStore.id,
        distinctConfirmed: false,
        requestId: expect.any(String),
      }),
    )
  })
})
