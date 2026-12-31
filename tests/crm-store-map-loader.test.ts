import { afterEach, expect, it, vi } from 'vitest'
import type { StoreMapSdk } from '@/utils/crm-store-map'

afterEach(() => {
  delete window.AMap
  document.head
    .querySelectorAll('script[src*="webapi.amap.com/maps"]')
    .forEach((script) => script.remove())
  vi.unstubAllEnvs()
})
it('异步地图脚本的load事件不代表SDK可用，等待官方callback后才能创建地图', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_AMAP_JS_KEY', 'test-key-not-a-secret')
  const { loadStoreMapSdk } = await import('@/utils/crm-store-map')
  let ready = false
  const result = loadStoreMapSdk().then((sdk) => {
    ready = true
    return sdk
  })
  const script = document.head.querySelector<HTMLScriptElement>(
    'script[src*="webapi.amap.com/maps"]',
  )!
  script.dispatchEvent(new Event('load'))
  await Promise.resolve()
  expect(ready).toBe(false)
  const sdk = { Map: class {} } as unknown as StoreMapSdk
  window.AMap = sdk
  const callbackName = new URL(script.src).searchParams.get('callback')!
  ;(window as unknown as Record<string, () => void>)[callbackName]()
  expect(await result).toBe(sdk)
  expect(ready).toBe(true)
})
it('Key被回收时显示可处理的提示，不把密钥或服务原始响应显示到页面', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_AMAP_JS_KEY', 'test-key-not-a-secret')
  const { loadStoreMapSdk } = await import('@/utils/crm-store-map')
  const result = loadStoreMapSdk()
  const rejected = expect(result).rejects.toThrow('地图服务密钥已失效')
  const script = document.head.querySelector<HTMLScriptElement>(
    'script[src*="webapi.amap.com/maps"]',
  )!
  const callbackName = new URL(script.src).searchParams.get('callback')!
  ;(window as unknown as Record<string, (result: unknown) => void>)[callbackName]({
    status: '0',
    info: 'USER_KEY_RECYCLED',
    key: 'not-for-display',
  })
  await rejected
})

it('高德当日超量明确提示原因，不泄露原始数据，手动重试可重新加载', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_AMAP_JS_KEY', 'test-key-not-a-secret')
  const { loadStoreMapSdk } = await import('@/utils/crm-store-map')
  const failed = expect(loadStoreMapSdk()).rejects.toEqual(new Error('高德地图今日调用额度已用完。'))
  const callback = () => {
    const script = document.head.querySelector<HTMLScriptElement>('script[src*="webapi.amap.com/maps"]')!
    const name = new URL(script.src).searchParams.get('callback')!
    return (window as unknown as Record<string, (arg?: unknown) => void>)[name]
  }
  callback()({ status: '0', info: 'USER_DAILY_QUERY_OVER_LIMIT', infocode: '10044', key: 'not-for-display' })
  await failed
  const retried = loadStoreMapSdk()
  const sdk = { Map: class {} } as unknown as StoreMapSdk
  window.AMap = sdk
  callback()()
  expect(await retried).toBe(sdk)
})

it('CRM与销售共用一个SDK加载请求和后台浏览器配置，忽略后端Web服务Key', async () => {
  vi.resetModules()
  vi.stubEnv('VITE_AMAP_JS_KEY', 'shared-browser-key')
  vi.stubEnv('RIGOUR_AMAP_WEB_KEY', 'server-key-must-stay-private')
  const { loadAmapJsApi } = await import('@/utils/amap-js-api')
  const { loadStoreMapSdk } = await import('@/utils/crm-store-map')
  const sales = loadAmapJsApi()
  const crm = loadStoreMapSdk()
  const scripts = document.head.querySelectorAll<HTMLScriptElement>(
    'script[src*="webapi.amap.com/maps"]',
  )
  expect(scripts).toHaveLength(1)
  const url = new URL(scripts[0].src)
  expect(url.searchParams.get('key')).toBe('shared-browser-key')
  expect(scripts[0].src).not.toContain('server-key-must-stay-private')
  const sdk = { Map: class {} } as unknown as StoreMapSdk
  window.AMap = sdk
  ;(window as unknown as Record<string, () => void>)[url.searchParams.get('callback')!]()
  expect(await crm).toBe(await sales)
})

it('首次全国视图按容器尺寸适配中国边界，避免退到重复的世界地图', async () => {
  const { fitStoreMapBounds } = await import('@/utils/crm-store-map')
  const bounds = { west: 75.084625, south: 18.222006, east: 134.302343, north: 52.974758 }
  const fitted = fitStoreMapBounds(bounds, 2200, 1000)
  expect(fitted.zoom).toBeGreaterThan(4.7)
  expect(fitted.zoom).toBeLessThan(5)
  expect(fitted.center[0]).toBeCloseTo(104.69, 1)
  expect(fitted.center[1]).toBeGreaterThan(35)
  expect(fitted.center[1]).toBeLessThan(40)
  expect(fitStoreMapBounds({ west: 120, east: 120, north: 30, south: 30 }, 800, 600).zoom).toBe(16)
})

it('密集区域标签错开且保留全部区域，孤立标签不移动', async () => {
  const { layoutStoreMapLabels } = await import('@/utils/crm-store-map')
  const labels = [
    { x: 300, y: 200, width: 110, height: 56 },
    { x: 325, y: 220, width: 110, height: 56 },
    { x: 300, y: 240, width: 110, height: 56 },
    { x: 620, y: 410, width: 110, height: 56 },
  ]
  const offsets = layoutStoreMapLabels(labels, 900, 600)
  expect(offsets).toHaveLength(labels.length)
  expect(offsets[0]).toEqual({ x: 0, y: 0 })
  expect(offsets[3]).toEqual({ x: 0, y: 0 })
  const placed = labels.map((label, i) => ({
    ...label,
    x: label.x + offsets[i].x,
    y: label.y + offsets[i].y,
  }))
  placed.forEach((a, i) =>
    placed.slice(i + 1).forEach((b) => {
      expect(
        a.x + a.width <= b.x ||
          b.x + b.width <= a.x ||
          a.y + a.height <= b.y ||
          b.y + b.height <= a.y,
      ).toBe(true)
    }),
  )
})

it('纯本地转换与集成服务保持一致，外链复用转换结果，无需加载地图脚本', async () => {
  const { mapPosition } = await import('@/utils/map-coordinates')
  const { storeMapUrl } = await import('@/utils/crm-store')
  const row = Object.freeze({
    name: '地图定位示例',
    longitude: 116.397128,
    latitude: 39.916527,
    coordinateSystem: 'WGS84',
  })
  const point = mapPosition(row)!
  expect(point).toEqual([116.403372, 39.917931])
  point[0] = 0
  expect(mapPosition(row)).toEqual([116.403372, 39.917931])
  expect(mapPosition({ ...row, longitude: 117 })).not.toEqual([116.403372, 39.917931])
  const link = new URL(storeMapUrl(row)!)
  expect(link.searchParams.get('coordinate')).toBe('gaode')
  expect(link.searchParams.get('position')).toBe('116.403372,39.917931')
  expect(document.head.querySelector('script[src*="webapi.amap.com/maps"]')).toBeNull()
})

it.each([
  [72.004, 0.8293, 72.007709, 0.830563],
  [137.8347, 55.8271, 137.843729, 55.829618],
  [105, 35, 105.003286, 34.999099],
  [121.4737, 31.2304, 121.478223, 31.228458],
])('集成服务本地转换边界及基准点 %d,%d', async (longitude, latitude, lng, lat) => {
  const { mapPosition } = await import('@/utils/map-coordinates')
  expect(mapPosition({ longitude, latitude, coordinateSystem: 'WGS84' })).toEqual([lng, lat])
})

it('范围外六位四舍五入，GCJ02 位置保持原始精度', async () => {
  const { mapPosition } = await import('@/utils/map-coordinates')
  const gps = { longitude: -122.4194005, latitude: 37.7749005, coordinateSystem: 'WGS84' }
  expect(mapPosition(gps)).toEqual([-122.419401, 37.774901])
  expect(mapPosition({ ...gps, longitude: -5e-7, latitude: 4e-7 })).toEqual([-0.000001, 0])
  expect(mapPosition({ ...gps, coordinateSystem: 'GCJ02' })).toEqual([gps.longitude, gps.latitude])
})

it('缺少坐标、超界或未知坐标系时不落点且不生成导航链接', async () => {
  const { mapPosition } = await import('@/utils/map-coordinates')
  const { storeMapUrl } = await import('@/utils/crm-store')
  for (const invalid of [
    { longitude: NaN },
    { longitude: Infinity },
    { longitude: -180.001 },
    { latitude: 90.1 },
    { latitude: null },
    { coordinateSystem: 'BD09' },
    { coordinateSystem: null },
  ]) {
    const row = { name: '门店', longitude: 120, latitude: 30, coordinateSystem: 'WGS84', ...invalid }
    expect(mapPosition(row)).toBeNull()
    expect(storeMapUrl(row)).toBeNull()
  }
})
