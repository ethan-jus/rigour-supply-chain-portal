import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import Evidence from '@/views/supply-chain/crm/CrmVisitEvidence.vue'
import { apiClient } from '@/api/core/client'
vi.mock('@/stores/auth',()=>({useAuthStore:()=>({user:{tenantId:'tenant',id:'one',permissions:[]}})}))
vi.mock('@/api/core/client', () => ({ apiClient: { get: vi.fn() } }))
let wrapper: VueWrapper | undefined
beforeEach(() => {
  vi.clearAllMocks()
  URL.createObjectURL = vi.fn(() => 'blob:test-photo')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  wrapper?.unmount()
  document.body.innerHTML = ''
})
it('无敏感证据权限时不展示入口，也不读取数据', async () => {
  wrapper = mount(Evidence, {
    props: { captureId: 'capture-1', permissions: [] },
    global: { plugins: [ElementPlus] },
  })
  expect(wrapper.find('button').exists()).toBe(false)
  expect(apiClient.get).not.toHaveBeenCalled()
})
it('按权限读取照片目录，点击后才取照片并在离开时释放本地地址', async () => {
  vi.mocked(apiClient.get)
    .mockResolvedValueOnce({
      requiredStorefrontPhotoCount: 1,
      verifiedStorefrontPhotoCount: 1,
      photos: [
        {
          evidenceId: 'photo-1',
          capturedAt: '2026-10-28T05:00:00Z',
          distanceToTargetMeters: 3,
          evidenceStatus: 'TECHNICALLY_VERIFIED',
        },
      ],
    })
    .mockResolvedValueOnce(new Blob(['photo']))
  wrapper = mount(Evidence, {
    attachTo: document.body,
    props: { captureId: 'capture-1', permissions: ['sales:evidence:sensitive:read'] },
    global: { plugins: [ElementPlus] },
  })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(apiClient.get).toHaveBeenCalledTimes(1)
  expect(apiClient.get).toHaveBeenCalledWith('/sales/management/visits/capture-1/evidence', {
    signal: expect.any(AbortSignal),
    stayOnUnauthorized: true,
  })
  const button = [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.includes('查看照片'),
  )!
  button.click()
  await flushPromises()
  expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:test-photo')
  expect(apiClient.get).toHaveBeenCalledTimes(2)
  wrapper.unmount()
  wrapper = undefined
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test-photo')
})

it('客户与申诉共用完整录音时间轴和说话人，跨片后继续显示同一客人', async () => {
  const speaker = { id: 1, name: '客1', role: 'UNKNOWN' }
  const parts = [{clipId: 'one', offsetMs: 0, durationMs: 15000}, {clipId: 'two', offsetMs: 15000, durationMs: 20000}]
  const get = vi.mocked(apiClient.get)
  get.mockImplementation(async (url) => {
    if (url.endsWith('/recordings')) return { clips: parts }
    if (url.endsWith('/recordings/playback')) return { version: 'whole', durationMs: 35000, parts }
    if (url.endsWith('/recordings/playback/whole')) return new Blob(['test'])
    return { speakers: [speaker], clips: parts.map(part => ({ ...part, segments: [{startMs: 2000, endMs: 5000, speakerId: 1, text: '周末客人多'}] })) }
  })
  wrapper = mount(Evidence, {
    attachTo: document.body, props: { captureId: 'capture-1', permissions: ['sales:recording:sensitive:play'] },
    global: { plugins: [ElementPlus] },
  })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  const lines = [...document.querySelectorAll('.transcript-line')].map(line => line.textContent)
  expect(lines).toEqual(['00:02客1：周末客人多', '00:17客1：周末客人多'])
  expect(document.body.textContent).toContain('00:35')
  expect(document.body.textContent).not.toMatch(/第.*段/)
  const play = [...document.querySelectorAll('button')].find(button => button.textContent?.includes('读取完整录音'))!
  play.click()
  await flushPromises()
  expect(document.querySelectorAll('audio')).toHaveLength(1)
})

it('自动展示静音，申诉可跳过中断直接试听，仅读取或拖动录音不会确认已听', async () => {
  const start = '2026-12-08T10:31:00Z', resume = '2026-12-08T10:41:00Z'
  const version = 'b'.repeat(64)
  const parts = [{clipId:'one',offsetMs:0,durationMs:30000},{clipId:'two',offsetMs:30000,durationMs:20000}]
  const get = vi.mocked(apiClient.get)
  get.mockImplementation(async url => {
    if (url.endsWith('/recordings')) return {
      clips:[{clipId:'one',recordedFrom:start},{clipId:'two',recordedFrom:resume}],
      silence:{durationMs:8000,complete:true,periods:[{from:'2026-12-08T10:41:02Z',to:'2026-12-08T10:41:10Z'}]},
    }
    if (url.endsWith('/recordings/playback')) return {version,durationMs:50000,parts}
    if (url.endsWith(version)) return new Blob(['synthetic'])
    return {clips:[],speakers:[]}
  })
  wrapper = mount(Evidence,{attachTo:document.body,props:{captureId:'capture',permissions:['sales:recording:sensitive:play'],audioReviewRequired:true},global:{plugins:[ElementPlus]}})
  await wrapper.get('button').trigger('click');await flushPromises()
  expect(document.body.textContent).toContain('检出静音 00:08')
  expect(get.mock.calls.some(([url])=>url.endsWith(version))).toBe(false)
  const details=document.querySelector('details')!;details.open=true;details.dispatchEvent(new Event('toggle'));await flushPromises()
  const cue=[...document.querySelectorAll('button')].find(b=>b.textContent?.includes('试听此处'))!;cue.click();await flushPromises()
  const audio=document.querySelector('audio')!;Object.defineProperty(audio,'play',{value:vi.fn(()=>Promise.resolve())})
  audio.dispatchEvent(new Event('loadedmetadata'));await flushPromises()
  expect(audio.currentTime).toBe(32);expect(wrapper.emitted('listened')).toBeUndefined()
  const ranges={length:1,start:()=>0,end:()=>2};Object.defineProperty(audio,'played',{value:ranges})
  audio.dispatchEvent(new Event('timeupdate'));expect(wrapper.emitted('listened')).toBeUndefined()
  ranges.start=()=>32;ranges.end=()=>33;audio.dispatchEvent(new Event('timeupdate'));audio.dispatchEvent(new Event('timeupdate'))
  expect(wrapper.emitted('listened')).toEqual([[version]])
})

it('按人声分析展示整次占比，试听定位使用片段播放偏移', async () => {
  vi.mocked(apiClient.get).mockImplementation(async (url) => {
    if (url.endsWith('/recordings')) return {
      clips: [{ clipId: 'second', clipIndex: 2 }],
      voiceActivity: { measuredMs: 100000, noSpeechMs: 82000, noSpeechPercent: 82, maximumNoSpeechPercent: 50, reviewReason: 'HIGH_NO_SPEECH',
        windows: [{ clipId: 'second', startMs: 2000, endMs: 84000 }] },
    }
    if (url.endsWith('/playback')) return { version:'v', durationMs:100000,
      parts:[{ clipId:'second', offsetMs:10000, durationMs:90000 }] }
    return { clips:[], speakers:[] }
  })
  wrapper = mount(Evidence, { attachTo:document.body, props:{captureId:'capture',
    permissions:['sales:recording:sensitive:play'],audioReviewRequired:true}, global:{plugins:[ElementPlus]} })
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(document.body.textContent).toContain('无人声 01:22（82%）')
  expect(document.body.textContent).toContain('无人声占比偏高')
  expect(document.body.textContent).toContain('试听无人声片段 · 00:12')
})
