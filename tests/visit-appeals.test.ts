import {defineComponent} from 'vue'
import {mount,flushPromises} from '@vue/test-utils'
import {it,expect,vi,beforeEach} from 'vitest'
const api=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}))
const permissions=vi.hoisted(()=>new Set<string>())
vi.mock('@/api/core/client',()=>({apiClient:api}))
vi.mock('@/stores/auth',()=>({useAuthStore:()=>({user:{tenantId:'tenant',id:'user',permissions:[]},hasPermission:(p:string)=>permissions.has(p)})}))
import Appeals from '@/views/supply-chain/sales/SalesVisitAppeals.vue'
const slot=defineComponent({template:'<div><slot/></div>'})
const row={storeId:'1',storeName:'测试门店',visitId:'2',captureRef:null,employeeCode:'E1',visitedAt:'2026-11-17T01:00:00Z',appeal:{id:'3',status:'PENDING',reason:'请核对原录音',originalState:'FAILED',originalReason:'DWELL_TOO_SHORT',submittedAt:'2026-11-17T02:00:00Z',decision:null,reviewNote:null,reviewedAt:null}}
function render(){return mount(Appeals,{global:{stubs:Object.fromEntries(['ElResult','ElTable','ElTableColumn','ElDrawer','ElAlert','ElSelect','ElOption','ElButton','ElRadioGroup','ElRadio','ElInput','ListTableFooter','CompactPagination','CrmVisitEvidence'].map(n=>[n,n==='ElTableColumn'?true:slot]))}})}
beforeEach(()=>{permissions.clear();vi.clearAllMocks();api.get.mockImplementation((url:string)=>Promise.resolve(url.includes('visit-appeals')?{items:[row],total:1,page:1,pageSize:20}:{visitId:'2',state:'APPEALED',revision:7,canAppeal:false,appeals:[row.appeal]}))})
it('没有核验权限时不读取任何申诉',async()=>{const w=render();await flushPromises();expect(api.get).not.toHaveBeenCalled();w.unmount()})
it('仅处理已提交的申诉，必填依据并防止重复提交',async()=>{
 permissions.add('crm:store:visit-review');const w=render();await flushPromises()
 const state=w.vm as unknown as {select:(r:typeof row)=>Promise<void>;submit:()=>Promise<void>;decision:string;note:string;detailError:string}
 await state.select(row);await state.submit();expect(api.post).not.toHaveBeenCalled();expect(state.detailError).toContain('处理依据')
 state.decision='EFFECTIVE';state.note='核对原录音确认符合要求';let finish:(v:unknown)=>void=()=>{};api.post.mockImplementationOnce(()=>new Promise(r=>{finish=r}))
 const pending=state.submit();await state.submit();expect(api.post).toHaveBeenCalledTimes(1)
 expect(api.post).toHaveBeenCalledWith('/crm/stores/1/visits/2/review',{revision:7,decision:'EFFECTIVE',reason:'核对原录音确认符合要求'},expect.anything())
 finish({});await pending;w.unmount()
})

it('静音申诉必须先试听，复核结论与录音版本一同提交',async()=>{
 permissions.add('crm:store:visit-review')
 const w=render();await flushPromises()
 permissions.add('sales:recording:sensitive:play')
 const risk={...row,captureRef:'capture',appeal:{...row.appeal,originalState:'PASSED',originalReason:'RECORDING_SILENCE',recordingReviewRequired:true}}
 const state=w.vm as unknown as {select:(r:typeof risk)=>Promise<void>;submit:()=>Promise<void>;decision:string;note:string;detailError:string;reviewedVersion:string}
 await state.select(risk);state.decision='RISK_CLEARED'; state.note='已试听并核对现场资料'
 await state.submit();expect(api.post).not.toHaveBeenCalled();expect(state.detailError).toContain('先试听')
 const version='a'.repeat(64);state.reviewedVersion=version;await state.submit()
 expect(api.post).toHaveBeenCalledWith('/crm/stores/1/visits/2/review',{revision:7,decision:'RISK_CLEARED',reason:'已试听并核对现场资料',reviewedRecordingVersion:version},expect.anything())
 await state.select(risk);expect(state.reviewedVersion).toBe('');w.unmount()
})

import Batch from '@/views/supply-chain/sales/VisitAppealBatch.vue'
import {type VisitAppealRow} from '@/api/core/visit-verification'
import ElementPlus from 'element-plus'
it('待处理列表勾选后打开批量处理，显示选中的门店',async()=>{
 permissions.add('crm:store:visit-review')
 const w=mount(Appeals,{attachTo:document.body,global:{plugins:[ElementPlus]}})
 try {
   await flushPromises()
   const action=w.findAll('button').find(b=>b.text().includes('批量处理'))!
   expect(action.element.disabled).toBe(true)
   await w.get('tbody input[type="checkbox"]').setValue(true)
   expect(action.element.disabled).toBe(false)
   await action.trigger('click');await flushPromises()
   expect(document.body.textContent).toContain('批量处理 1 笔申诉')
   expect(w.getComponent(Batch).props('rows')[0].appeal.id).toBe(row.appeal.id)
 } finally {w.unmount()}
})
it('批量处理逐笔试听、校验原申诉，失败可重试且成功项不会重复提交',async()=>{
 permissions.add('crm:store:visit-review');permissions.add('sales:recording:sensitive:play')
 const a:VisitAppealRow={...row,captureRef:'c1',appeal:{...row.appeal,recordingReviewRequired:true}}
 const b:VisitAppealRow={...row,visitId:'4',captureRef:'c2',appeal:{...row.appeal,id:'5',originalReason:'RECORDING_SILENCE',recordingReviewRequired:true}}
 const w=mount(Batch,{props:{rows:[a,b],permissions:[...permissions]},global:{plugins:[ElementPlus],stubs:{CrmVisitEvidence:true}}})
 const vm=w.vm as unknown as {visitDecision:string;riskDecision:string;note:string;versions:Record<string,string>;submit:()=>Promise<void>;notice:string}
 try {
   vm.visitDecision='EFFECTIVE';vm.riskDecision='RISK_CLEARED';vm.note='核实录音'
   vm.versions[a.appeal.id]='v1'
   await vm.submit()
   expect(api.post).not.toHaveBeenCalled();expect(vm.notice).toContain('1 笔需要逐笔试听')
   vm.versions[b.appeal.id]='v2'
   api.get.mockImplementation(async url=>url.includes('/4/')?{revision:11,appeals:[b.appeal]}:{revision:7,appeals:[a.appeal]})
   api.post.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('暂时无法提交'))
   await vm.submit()
   expect(api.post.mock.calls[0][1]).toMatchObject({decision:'EFFECTIVE',revision:7,reviewedRecordingVersion:'v1'})
   expect(api.post.mock.calls[1][1]).toMatchObject({decision:'RISK_CLEARED',revision:11,reviewedRecordingVersion:'v2'})
   expect(vm.notice).toContain('1 笔未提交成功')
   api.get.mockResolvedValueOnce({revision:12,appeals:[{...b.appeal,id:'replacement'}]})
   await vm.submit();expect(api.post).toHaveBeenCalledTimes(2)
   api.post.mockResolvedValueOnce({})
   await vm.submit();expect(api.post).toHaveBeenCalledTimes(3)
   expect(api.post.mock.calls[2][0]).toContain('/4/review')
   expect(vm.notice).toContain('成功提交 2 笔')
 } finally {w.unmount()}
})

it('填写处理依据后可从主按钮直接试听，返回时保留输入并能提交', async () => {
 permissions.add('crm:store:visit-review');permissions.add('sales:recording:sensitive:play')
 const listen = vi.fn()
 const evidence = defineComponent({emits:['listened'],setup(_, {expose}){expose({listenForReview:listen})},template:'<button @click="$emit(\'listened\',\'current-version\')">完成试听</button>'})
 const risk={...row,captureRef:'capture',appeal:{...row.appeal,recordingReviewRequired:true,originalReason:'NO_SPEECH_LIMIT_EXCEEDED'}}
 api.get.mockImplementation(async (url:string)=>url.includes('visit-appeals')?{items:[risk],total:1}:{revision:7,appeals:[risk.appeal]})
 const w=mount(Appeals,{attachTo:document.body,global:{plugins:[ElementPlus],stubs:{CrmVisitEvidence:evidence}}})
 try {
   await flushPromises()
   await w.findAll('button').find(b=>b.text()==='处理申诉')!.trigger('click')
   await flushPromises()
   await w.get('input[value="EFFECTIVE"]').setValue()
   await w.get('textarea').setValue('与销售核对现场情况')
   const primary=w.get('button.appeal-submit')
   expect(primary.text()).toBe('先试听录音')
   expect(primary.attributes('disabled')).toBeUndefined()
   await primary.trigger('click')
   expect(listen).toHaveBeenCalledOnce();expect(api.post).not.toHaveBeenCalled()
   await w.findAll('button').find(b=>b.text()==='完成试听')!.trigger('click')
   expect(primary.text()).toBe('提交处理结果')
   expect(w.get('textarea').element.value).toBe('与销售核对现场情况')
   await primary.trigger('click')
   expect(api.post.mock.calls[0][1]).toMatchObject({reason:'与销售核对现场情况',decision:'EFFECTIVE',reviewedRecordingVersion:'current-version'})
 } finally {w.unmount()}
})
