import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import EmployeeScopeView from '@/views/supply-chain/wecom/EmployeeScopeView.vue'
import { constantRoutes } from '@/router/routes'

const api = vi.hoisted(() => ({ domains:vi.fn(), report:vi.fn(), check:vi.fn(), bind:vi.fn() }))
vi.mock('@/api/core/wecom-scope', () => ({ scopeApi: api }))
vi.mock('@/utils/feedback', () => ({toast:{success:vi.fn(),error:vi.fn()}}))
const choice = { scopeId:'xa',label:'西安',corpId:'test',agentId:'1',departmentId:'10',canCheck:true,canBind:true,canIdentify:true }
const row = { name:'测试员工',employeeId:'1',code:'T1',department:'销售',userid:'007A',reason:'CANDIDATE',bindingRevision:0,employeeRevision:3 }
const report = { runId:'run',state:'SUCCESS',paused:false,staff:8,aligned:7,candidates:1,gaps:0,unknown:0,extra:1,total:1,items:[row] }
let wrapper:VueWrapper
async function show(){
  wrapper=mount(EmployeeScopeView,{global:{plugins:[ElementPlus]}})
  await flushPromises()
}
function button(text:string){return wrapper.findAll('button').find(b=>b.text()===text)}
beforeEach(()=>{
  vi.resetAllMocks()
  api.domains.mockResolvedValue([choice])
  api.report.mockResolvedValue(report)
})
afterEach(()=>{wrapper?.unmount()})
describe('企微员工授权',()=>{
  it('使用独立页面权限',()=>{
    const item=constantRoutes.find(r=>r.path==='/supply-chain')?.children?.find(r=>r.path==='integration/wecom-scope')
    expect(item?.meta?.routeKey).toBe('supply.integration.wecom-scope')
    expect(JSON.stringify(item?.meta)).toContain('integration:wecom-scope:read')
  })
  it('只读角色不显示账号、核对和确认按钮',async()=>{
    api.domains.mockResolvedValue([{...choice,canCheck:false,canBind:false,canIdentify:false}])
    await show()
    expect(wrapper.text()).toContain('候选待确认')
    expect(wrapper.text()).not.toContain('007A')
    expect(button('重新核对')).toBeUndefined()
    expect(button('确认映射')).toBeUndefined()
    expect(api.report).toHaveBeenCalledWith('xa','ALL',1,20)
    await button('收起统计')!.trigger('click')
    expect(wrapper.text()).toContain('已对齐 7 / 8')
    await button('展开统计')!.trigger('click')
  })
  it('未核对与范围收缩均不开放普通映射',async()=>{
    api.report.mockResolvedValueOnce({...report,state:'NEVER',runId:null,items:[],total:0,paused:true})
    await show()
    expect(wrapper.text()).toContain('尚无完整核对结果')
    api.report.mockResolvedValue({...report,state:'SHRINK',paused:true,removed:2})
    await button('重新核对')!.trigger('click')
    await flushPromises()
    expect(api.check).toHaveBeenCalledTimes(1)
    expect(button('确认范围收缩并复核')).toBeDefined()
    expect(wrapper.text()).toContain('2 人离开在职范围')
    expect(button('确认映射')!.attributes('disabled')).toBeDefined()
  })
  it('确认映射需显式填写依据并绑定本批次版本',async()=>{
    await show()
    expect(wrapper.text()).toContain('007A')
    await button('确认映射')!.trigger('click')
    await flushPromises()
    expect(button('确认并提交')!.attributes('disabled')).toBeDefined()
    await wrapper.get('input[placeholder="请说明核实方式，勿填写手机号"]').setValue('已当面核实')
    await button('确认并提交')!.trigger('click')
    await flushPromises()
    expect(api.bind).toHaveBeenCalledWith('xa',expect.any(String),'run',row,'007A','已当面核实')
  })
  it('后发请求优先，迟到结果不会覆盖新范围',async()=>{
    let reply!:(v:typeof report)=>void
    api.report.mockReturnValueOnce(new Promise(resolve=>{reply=resolve}))
    await show()
    api.report.mockResolvedValue({...report,items:[{...row,name:'新范围'}]})
    await button('重置')!.trigger('click')
    await flushPromises()
    reply(report)
    await flushPromises()
    expect(wrapper.text()).toContain('新范围')
    expect(wrapper.text()).not.toContain('测试员工')
  })
})
