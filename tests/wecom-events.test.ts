import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import View from '@/views/supply-chain/wecom/EventInboxView.vue'
import { constantRoutes } from '@/router/routes'
const api=vi.hoisted(()=>({domains:vi.fn(),report:vi.fn(),operate:vi.fn()}))
vi.mock('@/api/core/wecom-events',()=>({eventApi:api}))
vi.mock('@/utils/feedback',()=>({toast:{success:vi.fn(),error:vi.fn()}}))
const row={eventId:'00000000-0000-0000-0000-000000000001',state:'DEAD',change:'edit_external_contact',revision:4,
  attempts:6,sequence:7,watermark:5,ageSeconds:60}
const report={state:'ACTIVE',pending:0,blocked:0,failed:1,duplicates:3,unresolved:-1,oldestSeconds:60,
  total:1,items:[row],retry:true,dismiss:true}
let view:VueWrapper
async function show(data=report){
  api.report.mockResolvedValue(data)
  view=mount(View,{global:{plugins:[ElementPlus]}})
  await flushPromises()
}
const button=(name:string)=>view.findAll('button').find(b=>b.text()===name)
beforeEach(()=>{
  vi.resetAllMocks()
  api.domains.mockResolvedValue([{scopeId:'xa',label:'西安'}])
})
afterEach(()=>{view?.unmount();vi.unstubAllGlobals()})
describe('企微事件收件箱',()=>{
  it('独立菜单权限',()=>{
    const page=constantRoutes.find(r=>r.path==='/supply-chain')?.children?.find(r=>r.path==='integration/wecom-events')
    expect(JSON.stringify(page?.meta)).toContain('integration:wecom-events:read')
  })
  it('受限账号不显示未定位人数，禁用重试和终结',async()=>{
    await show({...report,retry:false,dismiss:false})
    expect(view.text()).not.toContain('条未定位事件')
    expect(button('重试')).toBeUndefined()
    expect(button('终结')).toBeUndefined()
  })
  it('暂停时服务即使误报按钮也隐藏',async()=>{
    await show({...report,state:'PAUSED'})
    expect(view.text()).toContain('当前范围已暂停')
    expect(button('重试')).toBeUndefined()
  })
  it('单条重试包含版本与请求键，兼容局域网 HTTP',async()=>{
    vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) })
    await show()
    await button('重试')!.trigger('click')
    await flushPromises()
    expect(button('确认重试')!.attributes('disabled')).toBeDefined()
    await view.find('.el-dialog input').setValue('核对完成')
    await button('确认重试')!.trigger('click')
    await flushPromises()
    expect(api.operate).toHaveBeenCalledWith(expect.objectContaining({revision:4}),'retry','xa',expect.any(String),'核对完成',undefined)
  })
  it('终结需要原因、凭证和确认，已接收不等于已应用',async()=>{
    await show({...report,unresolved:2})
    expect(view.text()).toContain('2 条未定位事件')
    await button('终结')!.trigger('click')
    await flushPromises()
    const inputs=view.findAll('.el-dialog input:not([type=checkbox])')
    await inputs[0].setValue('核查不适用')
    await inputs[1].setValue('OPS-1')
    expect(button('确认终结')!.attributes('disabled')).toBeDefined()
    expect(api.operate).not.toHaveBeenCalled()
  })
  it('无适配器不能标记为同步成功',async()=>{
    await show({...report,items:[{...row,state:'WAITING_CONSUMER'}]})
    expect(view.text()).toContain('待接入客户同步')
    expect(view.text()).not.toContain('同步成功')
    expect(button('终结')).toBeUndefined()
  })
})
