import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import FieldTeamRoster from '@/views/supply-chain/sales/FieldTeamRoster.vue'
import SalesFieldworkDay from '@/views/supply-chain/sales/SalesFieldworkDay.vue'
import { report, employee, track } from './fixtures/fieldwork-mileage'
const { get, mapFixture } = vi.hoisted(() => ({ get: vi.fn(), mapFixture: {
 enabled: false, pins: [] as { position: number[]; content: HTMLElement }[], center: vi.fn()
} }))
vi.mock('@/api/core/client', () => ({ apiClient: { get } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }))
vi.mock('@/stores/navigation', () => ({ useNavigationStore: () => ({ hasPath: () => false }) }))
vi.mock('@/utils/amap-js-api', () => ({ isAmapJsConfigured: () => mapFixture.enabled, loadAmapJsApi: async () => ({
 Map: class { clearMap() {} add() {} setFitView() {} setZoomAndCenter = mapFixture.center; destroy() {} },
 Pixel: class {}, Polyline: class {}, Marker: class {
   constructor(options: { position: number[]; content: HTMLElement }) { mapFixture.pins.push(options) }
   hide() {} show() {}
 }
}) }))
it('列表区分四次拜访、三家门店、一次有效及两种里程；未计算与缺坐标均不冒充零', async () => {
 const page = mount(FieldTeamRoster, { shallow: true, props: { report: { ...report, items: [{...employee, staySeconds: 3750}, ...report.items.slice(1)] }, sort: 'created', ascending: false, exporting: false, page: 1, size: 20, avatarStyle: () => ({}) } })
 expect(page.findAll('thead th').map(n => n.text())).toEqual(['业务员','部门','出勤状态','签到 / 签退','拜访数','门店数','有效数','最近事件','停留时长','轨迹里程','门店里程','操作'])
 const cells=page.findAll('tbody tr')[0].findAll('td')
 expect(cells[3].text()).toBe('4拜访中'); expect(cells[4].text()).toBe('3'); expect(cells[5].text()).toBe('1')
 expect(cells[7].text()).toBe('1小时2分钟')
 expect(cells[8].text()).toBe('5.8 km'); expect(cells[9].text()).toBe('444 m')
 for (const [label,key] of Object.entries({业务员:'person',部门:'department',签到时间:'checkIn',拜访数:'visitCount',门店数:'storeCount',有效数:'effectiveVisits',停留时长:'stay',轨迹里程:'track',门店里程:'storeDistance'})) {
   await page.get('button[aria-label="按'+label+'排序"]').trigger('click')
   expect(page.emitted('sort')?.at(-1)).toEqual([key])
 }
 await page.setProps({ sort:'stay', ascending:true })
 expect(page.get('th[aria-sort="ascending"]').text()).toBe('停留时长')
 expect(page.findAll('tbody tr')[1].text()).toContain('计算中'); expect(page.text()).toContain('坐标不足')
 await page.findAll('.trip-link')[0].trigger('click'); expect(page.emitted('choose')?.[0][0]).toEqual({...employee, staySeconds: 3750})
 page.unmount()
})
it('没有路段时仍可查看设备报告、接收时间和待上传数量', async () => {
 const heartbeat = { observedAt: '2026-12-02T02:13:00Z', receivedAt: '2026-12-02T02:15:00Z', sampledAt: null, pendingPoints: 4 }
 get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/track') ? {
   ...track, points: [], legs: [], gaps: [], heartbeat, heartbeatOverdue: true
 } : []))
 const page = mount(SalesFieldworkDay, { shallow: true, props: {
   person: { ...employee, checkedInAt: employee.punches[0].at, checkedOutAt: null }, daily: employee, date: '2026-12-02', workbench: true
 } })
 await flushPromises()
 await page.get('.timeline-tabs button:nth-of-type(2)').trigger('click')
 const details = page.get('.sampling-gaps').text()
 for (const text of ['设备状态上报超时', '原因待确认', '设备报告时间', '服务器收到状态', '尚未采到', '4 个点']) expect(details).toContain(text)
 page.unmount()
})
it('行程显示相邻门店直线距离并与全天轨迹里程分别汇总；无GPS时仍能显示门店里程', async () => {
 get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/track') ? { ...track, points: [], legs: [], distanceAvailable: false } : []))
 const page=mount(SalesFieldworkDay, { shallow:true, props:{ person:{...employee, checkedInAt:employee.punches[0].at,checkedOutAt:null}, daily:employee, date:'2026-12-02', workbench:true } })
 await flushPromises()
 expect(page.text()).toContain('门店里程 444 m')
 expect(page.text()).toContain('第 1 家 → 第 2 家 · 直线 111 m')
 expect(page.text()).toContain('第 3 家 → 第 4 家 · 直线 222 m')
 expect(page.text()).not.toContain('2000')
 expect(page.text()).toContain('参考连线（不计里程）')
 page.unmount()
})

it('到店与离店标记使用动作实测坐标，点击显示门店、距店距离和精度，缺位置保留空态',async () => {
 mapFixture.enabled=true;mapFixture.pins.length=0
 const start = { type:'CHECK_IN',longitude:116.41001,latitude:39.912,occurredAt:employee.visits[0].arrived,
   receivedAt:employee.visits[0].arrived,accuracyMeters:8,distanceMeters:37.2 }
 const end = {...start,type:'CHECK_OUT',longitude:116.4168,distanceMeters:581.6,accuracyMeters:14}
 const cancelled = {...track.visits[0],visitId:'cancelled-id',storeName:'取消的门店',sequence:0,status:'CANCELLED',
   actions:[{...start, longitude:116.43},{...end,type:'CANCEL',longitude:116.44,distanceMeters:68}]}
 const data = {...track,cancelledVisits:[cancelled],visits:track.visits.map((v,i)=>({...v,actions:i===0?[start,end]:[]}))}
 get.mockImplementation((url:string)=>Promise.resolve(url.endsWith('/track')?data:[]))
 const page=mount(SalesFieldworkDay,{shallow:true,props:{person:{...employee,checkedInAt:employee.punches[0].at,checkedOutAt:null},daily:employee,date:'2026-12-02',workbench:true}})
 await flushPromises()
 try {
   const pins = mapFixture.pins.filter(p=>p.content?.className==='scdp-visit-actions')
   expect(pins.map(p=>p.position)).toEqual([[start.longitude,start.latitude],[end.longitude,end.latitude],[116.43,start.latitude],[116.44,end.latitude]])
   expect(pins[0].content.querySelector('button')?.title).toContain('验收第一家门店')
   pins[1].content.querySelector('button')!.click()
   await flushPromises()
   expect(mapFixture.center).toHaveBeenCalledWith(18,[end.longitude,end.latitude])
   const details=page.get('.visit-action-details')
   expect(details.text()).toContain('距店 37 米');expect(details.text()).toContain('距店 582 米')
   expect(details.text()).toContain('定位精度约 14 米')
   pins[3].content.querySelector('button')!.click(); await flushPromises()
   expect(details.text()).toContain('已取消 · 取消的门店');expect(details.text()).toContain('取消拜访');expect(details.text()).toContain('距店 68 米')
   await page.get('[data-event-id="visit-1"]').trigger('click')
   expect(page.get('.visit-action-details').text()).toContain('未取得动作定位')
 } finally { page.unmount();mapFixture.enabled=false }
})

it('pairs each receipt with its own photo, address and both clocks, including older reports', async () => {
  const client = '2026-12-02T01:02:03Z', received = '2026-12-02T01:03:04Z'
  const outAt = '2026-12-02T02:00:00Z'
  const detail = { ...track, punches: [
    { punchId:'in-photo', eventType:'CHECK_IN', clientOccurredAt:client, serverReceivedAt:received, longitude:116.4, latitude:39.9, accuracyMeters:7, hasPhoto:true, photoRequired:true },
    { punchId:'out-old', eventType:'CHECK_OUT', clientOccurredAt:outAt, serverReceivedAt:outAt, longitude:null, latitude:null, hasPhoto:false, photoRequired:null },
  ] }
  get.mockImplementation((url:string) => Promise.resolve(url.endsWith('/track') ? detail : [{key:'in-photo',status:'RESOLVED',address:'西门现场'}]))
  const daily = { ...employee, status:'FINISHED', punches:[{type:'CHECK_IN',at:client,received},{punchId:'out-old',type:'CHECK_OUT',at:outAt,received:outAt}] }
  const page = mount(SalesFieldworkDay,{shallow:true,props:{person:{...employee,checkedInAt:received,checkedOutAt:outAt},daily,date:'2026-12-02',workbench:true}})
  await flushPromises()
  const evidence = page.findAll('.punch-evidence')
  expect(evidence).toHaveLength(2)
  expect(evidence[0].get('.punch-address').text()).toBe('西门现场')
  expect(evidence[0].text()).toContain('116.40000，39.90000')
  expect(evidence[0].text()).toContain('精度约 7 米')
  expect(evidence[0].text()).toContain('09:02:03')
  expect(evidence[0].text()).toContain('09:03:04')
  expect(evidence[1].text()).toContain('历史未采集照片')
  expect(evidence[1].text()).toContain('未取得打卡位置')
  const photos = page.findAllComponents({name:'FieldPhotoThumbnail'})
  expect(photos).toHaveLength(1)
  expect(photos[0].props('source')).toEqual({profileId:employee.salesProfileId,punchId:'in-photo'})
  page.unmount()
})

it('门店只作位置参考，保留实测打卡坐标和精度，点击仍定位打卡点', async () => {
  mapFixture.enabled = true
  get.mockClear()
  const punch = { ...track.punches[0], punchId: track.visits[0].visitId, accuracyMeters: 8 }
  const address = '验收第一家门店附近，距门店约 12 米'
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/track')) return { ...track, punches: [punch] }
    if (url.endsWith('/punch-addresses')) return [
      { status: 'RESOLVED', key: punch.punchId, source: 'STORE_NEARBY', address, distanceMeters: 12 },
    ]
    return []
  })
  const page = mount(SalesFieldworkDay, { shallow: true, props: {
    person: { ...employee, checkedInAt: employee.punches[0].at, checkedOutAt: null },
    daily: employee, date: '2026-12-02', workbench: true,
  } })
  try {
    await flushPromises()
    expect(page.findAll('.punch-evidence')).toHaveLength(1)
    const location = page.get('.punch-location')
    expect(location.get('.punch-address').text()).toBe('门店参考 · ' + address)
    expect(location.text().replace(/\s+/g, ' ')).toContain('116.39900，39.89900 · 精度约 8 米')
    await location.trigger('click')
    expect(mapFixture.center).toHaveBeenLastCalledWith(16, [punch.longitude, punch.latitude])
    await page.get('[data-event-id="visit-0"]').trigger('click')
    expect(mapFixture.center).toHaveBeenLastCalledWith(16, [track.visits[0].longitude, track.visits[0].latitude])
    expect(get.mock.calls.filter(([path]) => path.endsWith('/punch-addresses'))).toHaveLength(1)
  } finally {
    page.unmount()
    mapFixture.enabled = false
  }
})

it.each([
  { source: 'HISTORY', status: 'RESOLVED', address: '西门', expected: '历史打卡地址 · 西门' },
  { source: 'AMAP', status: 'RESOLVED', address: '东门', expected: '高德解析 · 东门' },
  { source: 'HISTORY', status: 'RESOLVED', address: '  ', expected: '' },
  { source: null, status: 'UNAVAILABLE', address: '不可用', expected: '' },
  { source: null, status: 'NO_LOCATION', address: null, expected: '' },
])('打卡位置来源和缺失地址降级 %o', async ({ source, status, address, expected }) => {
  const punch = { ...track.punches[0], punchId: 'p1' }
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/track')) return { ...track, punches: [punch] }
    if (url.endsWith('/punch-addresses')) return [
      { key: 'p1', status, source, address },
      { key: 'p2', status: 'RESOLVED', source: 'STORE_NEARBY', address: '其他打卡的门店' },
    ]
    return []
  })
  const page = mount(SalesFieldworkDay, { shallow: true, props: {
    person: { ...employee, checkedInAt: employee.punches[0].at, checkedOutAt: null },
    daily: employee, date: '2026-12-02', workbench: true,
  } })
  try {
    await flushPromises()
    const location = page.get('.punch-location')
    expect(location.text()).toContain('116.39900，39.89900')
    if (expected) expect(location.get('.punch-address').text()).toBe(expected)
    else expect(location.find('.punch-address').exists()).toBe(false)
  } finally {
    page.unmount()
  }
})

it.each([
  { latitude: null, displayed: true, expected: 0 },
  { latitude: 39.899, displayed: false, expected: 0 },
  { latitude: 39.899, displayed: true, expected: 1 },
])('只为当前可见且坐标完整的打卡解析地址 %o', async ({ latitude, displayed, expected }) => {
  get.mockClear()
  const punch = { ...track.punches[0], punchId: 'p1', latitude }
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/track')) return { ...track, punches: [punch] }
    if (url.endsWith('/punch-addresses')) return [{ status: 'RESOLVED', key: 'p1', address: '测试地址' }]
    return []
  })
  const page = mount(SalesFieldworkDay, { shallow: true, props: {
    person: { ...employee, checkedInAt: employee.punches[0].at, checkedOutAt: null },
    daily: displayed ? employee : { ...employee, punches: [] }, date: '2026-12-02', workbench: true,
  } })
  try {
    await flushPromises()
    expect(get.mock.calls.filter(([path]) => path.endsWith('/punch-addresses'))).toHaveLength(expected)
    if (expected) expect(page.get('.punch-location').text()).toContain('测试地址')
  } finally {
    page.unmount()
  }
})
