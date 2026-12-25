import type { StoreProfile, StoreRow, StoreView } from '@/api/core/crm-store'
import type { CustomerView } from '@/api/core/wecom-customers'

export function ownershipLabel(state?: string) {
  if (state === 'PUBLIC') return '公海'
  if (state === 'PRIVATE_EXPIRED') return '私海已到期'
  return ''
}

const localKey = (id: string) => /^[1-9]\d{0,18}$/.test(id)
export function compatible(row: StoreRow, version: number | undefined) {
  return typeof version === 'number' && row.policyVersion === version &&
    typeof row.masterRevision === 'string' && typeof row.summaryRevision === 'string' &&
    ((row.currentOwnershipId === null && row.ownershipRevision === null) ||
      (!!row.currentOwnershipId && !!row.ownershipRevision))
}
export function sameSnapshot(row: StoreRow, p: StoreProfile, view: StoreView, version?: number) {
  return compatible(row, version) && row.id === p.storeId && view === p.view &&
    version === p.policyVersion && row.masterRevision === p.masterRevision &&
    row.summaryRevision === p.summaryRevision && row.currentOwnershipId === p.currentOwnershipId &&
    row.ownershipRevision === p.ownershipRevision
}

type Target = {
  tenant: string
  version: number
  store: string
  identityId: string
  view: CustomerView
  until: number
}
// Keep only a rejection marker after expiry so a late navigation cannot run a default query.
const targets = new WeakMap<object, Target | null>()
let pending: WeakRef<object> | undefined
let cleanup: (() => void) | undefined

export function stageIdentity(actor: object, target: Target) {
  if (!target.tenant || !localKey(target.store) || !localKey(target.identityId) ||
      !['MINE','ALL'].includes(target.view) || !(target.until > Date.now()) || target.until > Date.now()+30000)
    return false
  cleanup?.()
  pending = new WeakRef(actor)
  targets.set(actor, target)
  const discard = () => discardIdentity(actor)
  const timer = setTimeout(discard, target.until-Date.now())
  window.addEventListener('blur', discard)
  window.addEventListener('pagehide', discard)
  document.addEventListener('visibilitychange', discard)
  cleanup = () => {
    clearTimeout(timer)
    window.removeEventListener('blur', discard)
    window.removeEventListener('pagehide', discard)
    document.removeEventListener('visibilitychange', discard)
    targets.delete(actor)
    cleanup = undefined
  }
  return true
}
export function takeIdentity(actor: object, tenant?: string, version?: number) {
  if (!pending) return
  const target = targets.get(actor)
  const same = pending.deref() === actor
  pending = undefined
  cleanup?.()
  targets.delete(actor)
  if (!same || !target || target.tenant !== tenant || target.version !== version ||
      target.until <= Date.now() || document.hidden) return null
  return target
}
export function discardIdentity(actor: object) {
  if (pending?.deref() === actor) {
    cleanup?.()
    targets.set(actor, null)
  }
}
