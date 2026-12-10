import { onDeactivated, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'

export function useFieldworkExport(context: () => unknown) {
  const exporting = ref(false)
  let request: AbortController | undefined
  function cancel() {
    request?.abort()
    request = undefined
    exporting.value = false
  }
  watch(context, cancel, { flush: 'sync' })
  onBeforeUnmount(cancel)
  onDeactivated(cancel)
  async function runExport(write: (signal: AbortSignal) => Promise<void>) {
    if (exporting.value) return
    const current = new AbortController()
    request = current
    exporting.value = true
    try {
      await write(current.signal)
    } catch (error) {
      if (!current.signal.aborted)
        ElMessage.error(error instanceof Error ? error.message : '导出失败')
    } finally {
      if (request === current) cancel()
    }
  }
  return { exporting, runExport }
}
