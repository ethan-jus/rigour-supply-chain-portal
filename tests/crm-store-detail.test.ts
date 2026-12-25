import { expect,it } from 'vitest'
import { sameSnapshot,stageIdentity,takeIdentity } from '@/views/supply-chain/crm/store-detail'
import type { StoreProfile,StoreRow } from '@/api/core/crm-store'
it('四值、店、范围与权限版本分别变化均拒绝',()=>{
  const stamp={ masterRevision:'1',summaryRevision:'2',currentOwnershipId:'3',ownershipRevision:'4',policyVersion:7 }
  const row={id:'10',...stamp} as StoreRow
  const profile={storeId:'10',view:'MINE',...stamp} as StoreProfile
  expect(sameSnapshot(row,profile,'MINE',7)).toBe(true)
  for(const key of Object.keys(profile))
    expect(sameSnapshot(row,{...profile,[key]:'9'},'MINE',7)).toBe(false)
  expect(sameSnapshot({...row,ownershipRevision:undefined},profile,'MINE',7)).toBe(false)
})
it('只接受本地身份键，一次消费，并绑定租户、策略和登录对象',()=>{
  const actor={}, target={tenant:'a',version:1,store:'37',identityId:'38',view:'ALL' as const,until:Date.now()+20000}
  expect(stageIdentity(actor,{...target, identityId:'wm123'})).toBe(false)
  expect(stageIdentity(actor,target)).toBe(true)
  expect(takeIdentity({},'a',1)).toBeNull()
  expect(takeIdentity(actor,'a',1)).toBeUndefined()
  stageIdentity(actor,target)
  expect(takeIdentity(actor,'a',1)).toEqual(target)
  expect(takeIdentity(actor,'a',1)).toBeUndefined()
  stageIdentity(actor,target)
  expect(takeIdentity(actor,'b',1)).toBeNull()
  stageIdentity(actor,target)
  expect(takeIdentity(actor,'a',2)).toBeNull()
  stageIdentity(actor,target)
  window.dispatchEvent(new Event('blur'))
  expect(takeIdentity(actor,'a',1)).toBeNull()
})
