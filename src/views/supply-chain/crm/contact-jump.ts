type Target = { id: string; view: 'MINE' | 'TEAM' | 'ALL'; version: number; until: number }
const targets = new WeakMap<object, Target>()
export function setContactJump(
  actor: object,
  id: string,
  view: Target['view'],
  version: number,
  until: number,
) {
  const target = { id, view, version, until }
  targets.set(actor, target)
  setTimeout(
    () => {
      if (targets.get(actor) === target) targets.delete(actor)
    },
    Math.max(0, until - Date.now()),
  )
}
export function takeContactJump(actor: object, version?: number) {
  const target = targets.get(actor)
  targets.delete(actor)
  return target && version === target.version && target.until > Date.now() ? target : undefined
}
