import { ref } from 'vue'
import type { ExportStatus } from '@/api/core/export-tasks'

export const showExports = ref(false)
export const exportRevision = ref(0)
const retries = new Map<string, () => Promise<ExportStatus>>()
let generation = 0
export function resetExports() {
  generation++
  retries.clear()
  showExports.value = false
}
export async function submitExport(create: () => Promise<ExportStatus>) {
  const current = generation
  const job = await create()
  if (current !== generation) return
  retries.set(job.id, create)
  showExports.value = true
  exportRevision.value++
}
export function retryExport(id: string) {
  return retries.get(id)
}
