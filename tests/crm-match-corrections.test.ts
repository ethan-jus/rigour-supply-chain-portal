import { beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import MatchCorrections from '@/views/supply-chain/crm/MatchCorrections.vue'

const api = vi.hoisted(() => ({get:vi.fn(),post:vi.fn(), denied:''}))
vi.mock('@/api/core/client', () => ({apiClient:api}))
vi.mock('@/stores/auth', () => ({useAuthStore: () => ({ user:{id:'one'},hasPermission:(s:string) => api.denied !== s })}))
const row={store:'1',person:'9',decision:'decision-00000001',label:'王***',started:1700000000123,
  state:'CONFIRMED',version:'a'.repeat(64),successor:false}
const show=()=>mount(MatchCorrections,{props: { employeeBound: true, storeId:'1',contacts:[]},global:{plugins:[createPinia()]}})
beforeEach(()=>{
  api.denied=''
  api.get.mockReset().mockResolvedValue([row])
  api.post.mockReset().mockImplementation((_url,body)=>Promise.resolve({...body,token:'key',digest:'digest',documents:0,summaries:0,expires:Date.now()+10000}))
})
async function edit(){
  const v=show()
  await v.get('button').trigger('click');await flushPromises()
  await v.get('.adjust').trigger('click')
  await v.get('select').setValue('TIME')
  await v.get('[maxlength="500"]').setValue('核对任职')
  await v.get('.submit').trigger('click');await flushPromises()
  return v
}
it('预览专权缺失时不显示、不请求',()=>{
  api.denied='crm:match:correct-preview'
  const v=show()
  expect(v.text()).toBe('')
  expect(api.get).not.toHaveBeenCalled()
  v.unmount()
})
it('有预览无确认权时只读，不出现写入入口',async()=>{
  api.denied='crm:match:correct'
  const v=await edit()
  expect(v.text()).toContain('订单与回款变更 0 笔')
  expect(v.find('.submit').exists()).toBe(false)
  v.unmount()
})
it('上海时间毫秒不丢失，修改原因后重做预演，断网清屏',async()=>{
  const v=await edit()
  expect(api.post.mock.calls[0][1].fromMs).toBe(row.started)
  expect(v.find('.summary').exists()).toBe(true)
  await v.get('[maxlength="500"]').setValue('改正依据')
  expect(v.find('.summary').exists()).toBe(false)
  window.dispatchEvent(new Event('offline'));await flushPromises()
  expect(v.text()).not.toContain('王***')
  v.unmount()
})
it('提交须勾选，遗失回执沿用原请求号及预览键',async()=>{
  const v=await edit()
  expect(v.get('.submit').attributes('disabled')).toBeDefined()
  api.post.mockRejectedValueOnce(Error()).mockResolvedValueOnce({id:'id',state:'PENDING'})
  await v.get('[type="checkbox"]').setValue(true)
  for(let i=0;i<2;i++){await v.get('.submit').trigger('click');await flushPromises()}
  expect(api.post.mock.calls[1]).toEqual(api.post.mock.calls[2])
  expect(api.post.mock.calls[1][1]).toEqual({change:api.post.mock.calls[0][1],token:'key'})
  expect(v.emitted('saved')).toHaveLength(1)
  v.unmount()
})
it('预演提示有后继或返回交易变化，均不允许提交',async()=>{
  for(const response of [{successor:true},{documents:1}]){
    api.post.mockResolvedValueOnce(response)
    const v=await edit()
    expect(v.find('.summary').exists()).toBe(false)
    expect(v.find('[type="checkbox"]').exists()).toBe(false)
    v.unmount()
  }
})
it('死信只能重试原单且绑定版本，禁止直接撤销',async()=>{
  api.get.mockResolvedValueOnce([{...row,state:'DEAD',latest:'retry',statusVersion:7}])
  const v=show()
  await v.get('button').trigger('click');await flushPromises()
  expect(v.find('.adjust').exists()).toBe(false)
  await v.get('article button').trigger('click')
  await v.get('[maxlength="500"]').setValue('服务恢复')
  await v.get('[type="checkbox"]').setValue(true)
  api.post.mockResolvedValueOnce({id:'retry'})
  await v.get('.submit').trigger('click');await flushPromises()
  expect(api.post.mock.calls[0][0]).toContain('/replay')
  expect(api.post.mock.calls[0][1].version).toBe(7)
  v.unmount()
})

it('跨城或受限转运营，隐藏目标且不给提交入口',async()=>{
  api.post.mockResolvedValueOnce({referred:true,targetLabel:'受限目标'})
  const v=await edit()
  expect(v.text()).toContain('已转授权运营复核')
  expect(v.text()).not.toContain('受限目标')
  expect(v.find('.submit').exists()).toBe(false)
  v.unmount()
})

it('仅有列表读权时可查当前记录，隐藏预演和撤销',async()=>{
  api.denied='crm:store:manage'
  const view=show()
  await view.get('button').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('王***')
  expect(view.find('.adjust').exists()).toBe(false)
  view.unmount()
})
