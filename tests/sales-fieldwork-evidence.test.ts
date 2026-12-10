import {defineComponent} from 'vue'
import {mount,flushPromises} from '@vue/test-utils'
import {beforeEach,it,expect,vi} from 'vitest'
const api=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}))
const permissions=vi.hoisted(()=>new Set<string>())
vi.mock('@/api/core/client',()=>({apiClient:api}))
vi.mock('@/stores/auth',()=>({useAuthStore:()=>({user:{tenantId:'tenant',id:'one',permissions:[]},hasPermission:(p:string)=>permissions.has(p)})}))
import Evidence from '@/views/supply-chain/sales/SalesVisitEvidence.vue'
import FieldVisitDetails from '@/views/supply-chain/sales/FieldVisitDetails.vue'
import type { ReportVisit } from '@/api/core/sales-fieldwork-report'
const slot=defineComponent({template:'<div><slot/></div>'})
const alert=defineComponent({props:['title'],template:'<div>{{title}}</div>'})
const visit={sequence:1,reviewStatus:'PENDING_REVIEW',visitId:'visit',storeId:'store',storeName:'测试门店',visitType:'FIRST_VISIT',checkedInAt:'2026-11-12T01:00:00Z',checkedOutAt:'2026-11-12T02:00:00Z',dwellMinutes:60,longitude:116,latitude:40}
function render(){return mount(Evidence,{props:{visit,employeeName:'测试销售'},global:{stubs:{ElButton:defineComponent({template:'<button><slot/></button>'}),ElTabs:slot,ElTabPane:slot,ElTag:slot,ElAlert:alert,ElInput:slot,ElSelect:slot,ElOption:slot,ElEmpty:slot,SalesFieldworkCasePanel:slot}}})}
beforeEach(()=>{permissions.clear();vi.clearAllMocks();api.get.mockImplementation((url:string)=>url.endsWith('/recordings/playback')?Promise.resolve({version:'whole',durationMs:60000,parts:[{clipId:'clip',offsetMs:0,durationMs:60000}]}):url.endsWith('/recordings')?Promise.resolve({clips:[{clipId:'clip',clipIndex:1,clientDurationMs:60000}]}):Promise.reject(Error('转写暂不可用')));URL.createObjectURL=vi.fn(()=> 'blob:private');URL.revokeObjectURL=vi.fn()})
it('没有敏感权限时不请求原录音和原文',async()=>{const w=render();await flushPromises();expect(api.get).not.toHaveBeenCalled();expect(w.text()).toContain('暂无录音查看权限');w.unmount()})
it('转写接口失败仍保留可播放录音，读取不使用展示缓存',async()=>{permissions.add('sales:recording:sensitive:play');const w=render();await flushPromises();expect(w.text()).toContain('转写暂不可用');const state=w.vm as unknown as {playback:{version:string};clips:unknown[]};expect(state.playback.version).toBe('whole');expect(state.clips).toHaveLength(1);expect(api.get).toHaveBeenCalledWith('/sales/management/visits/visit/recordings',expect.objectContaining({cacheBypass:true,signal:expect.any(AbortSignal)}));w.unmount()})
it('排队中的原文在页面内更新，保留播放器且停止轮询已完成任务', async () => {
  vi.useFakeTimers()
  permissions.add('sales:recording:sensitive:play')
  let done = false
  api.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/recordings')) return { clips: [{ clipId: 'clip', clipIndex: 1 }] }
    if (url.endsWith('/recordings/playback')) return { version: 'whole', durationMs: 60000, parts: [{ clipId: 'clip', offsetMs: 0, durationMs: 60000 }] }
    if (url.endsWith('/recording-analysis')) return { processingEnabled: true, speakers: [], clips: [
      { clipId: 'clip', status: done ? 'SUCCEEDED' : 'PENDING', transcript: done ? '门店沟通原文' : null, segments: [] },
    ] }
  })
  const wrapper = render()
  try {
    await flushPromises()
    expect(wrapper.text()).toContain('转写排队中')
    done = true
    await vi.advanceTimersByTimeAsync(30000)
    expect(wrapper.text()).toContain('门店沟通原文')
    await vi.advanceTimersByTimeAsync(60000)
    expect(api.get.mock.calls.filter(([url]) => url.endsWith('/recording-analysis'))).toHaveLength(2)
    expect(api.get.mock.calls.filter(([url]) => url.endsWith('/recordings/playback'))).toHaveLength(1)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})
it('点击一次播放就在录音行内显示并启动播放器', async () => {
  permissions.add('sales:recording:sensitive:play')
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const w = render()
  try {
    await flushPromises()
    const row = w.get('.audio-controls')
    expect(row.get('strong').text()).toBe('录音 01:00')
    expect(row.get('button').text()).toBe('播放')
    api.get.mockResolvedValueOnce(new Blob(['audio']))
    await row.get('button').trigger('click')
    await flushPromises()
    const audio = row.get('audio[controls]')
    expect(row.find('button').exists()).toBe(false)
    expect(audio.attributes('src')).toBe('blob:private')
    await audio.trigger('loadedmetadata')
    expect(play).toHaveBeenCalledTimes(1)
  } finally {
    w.unmount()
    play.mockRestore()
    pause.mockRestore()
  }
})
it('离开详情时迟到的媒体响应不能恢复播放器',async()=>{permissions.add('sales:recording:sensitive:play');const w=render();await flushPromises();let finish:(b:Blob)=>void=()=>{};api.get.mockImplementationOnce(()=>new Promise<Blob>(resolve=>{finish=resolve}));const state=w.vm as unknown as {playAt:(ms:number)=>Promise<void>};const pending=state.playAt(0);w.unmount();finish(new Blob(['audio']));await pending;expect(URL.createObjectURL).not.toHaveBeenCalled()})

it('管理端只读取统一转写结果，查看与搜索不发起识别或重复保存',async()=>{
 permissions.add('sales:recording:sensitive:play')
 api.get.mockImplementation((url:string)=>Promise.resolve(url.endsWith('/recordings/playback')?{version:'whole',durationMs:193600,parts:[{clipId:'shared-clip',offsetMs:0,durationMs:193600}]}:url.endsWith('/recordings')?{clips:[{clipId:'shared-clip',clipIndex:0,clientDurationMs:193600}]}:{visitId:'visit',processingEnabled:true,speakers:[{id:1,name:'陈小明',role:'SALESPERSON'},{id:0,name:'客1',role:'UNKNOWN'}],clips:[{clipId:'shared-clip',status:'SUCCEEDED',transcript:'同一份持久化原文',segments:[{startMs:38000,endMs:42000,text:'同一份持久化原文',speakerId:1},{startMs:42000,endMs:45000,text:'下午客人最多',speakerId:0},{startMs:46000,endMs:48000,text:'同时讲话',speakerId:null}],summaryStatus:'NOT_REQUESTED'}]}))
 const w=render();await flushPromises();expect(w.text()).toContain('同一份持久化原文');expect(w.text()).toContain('陈小明：');expect(w.text()).toContain('客1：');expect(w.text()).toContain('待辨认：');expect(w.text()).not.toContain('暂无摘要')
 expect(api.get).toHaveBeenCalledWith('/sales/management/visits/visit/recording-analysis',expect.objectContaining({cacheBypass:true}));expect(api.post).not.toHaveBeenCalled();w.unmount()
})

it('详情按权限显示完整录音，业务界面不暴露技术片段', async () => {
  const record: ReportVisit = {
    id: 'visit',
    profileId: 'sales',
    name: '测试销售',
    employee: 'EMP',
    date: '2026-11-12',
    store: '测试店',
    customer: null,
    status: 'CHECKED_OUT',
    arrived: '2026-11-12T01:00:00Z',
    departed: '2026-11-12T01:08:00Z',
    receivedAt: '2026-11-12T01:10:00Z',
    result: null,
    outcome: null,
    intention: null,
    planId: null,
    sequence: 2,
    assessment: 'PENDING',
    reason: 'DWELL_TOO_SHORT',
    ruleVersion: 'v7',
    minimumMinutes: 10,
    objective: null,
    photos: 1,
    files: 2,
    verifiedFiles: 1,
    verifiedMillis: 20_000,
  }
  const drawer = defineComponent({
    props: ['modelValue'],
    template: '<div v-if="modelValue"><slot name="header" title-id="drawer" :close="() => {}" /><slot /><slot name="footer" /></div>',
  })
  const open = () => mount(FieldVisitDetails, {
    props: { visit: record },
    global: { stubs: { ElDrawer: drawer, ElButton: slot } },
  })
  const summary = open()
  await flushPromises()
  expect(api.get).not.toHaveBeenCalled()
  expect(summary.text()).toContain('09:10')
  expect(summary.text()).toContain('停留时长不足')
  summary.unmount()

  permissions.add('sales:recording:sensitive:play')
  api.get.mockResolvedValueOnce({ clips: [
    { clipId: 'clip-verified', clipIndex: 0, uploadStatus: 'RECEIVED', verifyStatus: 'VERIFIED', verifiedDurationMs: 20_000, clientDurationMs: 90_000 },
    { clipId: 'clip-pending', clipIndex: 1, uploadStatus: 'RECEIVED', verifyStatus: 'PENDING', verifiedDurationMs: null, clientDurationMs: 55_000 },
  ] })
  const detail = open()
  await flushPromises()
  expect(detail.text()).toContain('拜访录音')
  expect(detail.text()).not.toContain('片段')
  expect(detail.findAll('tbody tr')).toHaveLength(0)
  detail.unmount()
})
