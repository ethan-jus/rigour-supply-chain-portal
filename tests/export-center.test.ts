import { expect, it, afterEach, vi } from 'vitest'
import type { Workbook } from 'exceljs'
import type { ExportStatus } from '@/api/core/export-tasks'
import { submitExport, showExports, resetExports, retryExport } from '@/utils/export-center'
import { checkReportSize, writeReport } from '@/utils/workbook-budget'

afterEach(resetExports)
it('切换身份时丢弃在途任务和当前会话的重试入口', async () => {
  const create = vi.fn(async () => ({ id: 'one' }) as ExportStatus)
  await submitExport(create)
  expect(showExports.value).toBe(true)
  expect(retryExport('one')).toBe(create)
  const pending = submitExport(create)
  resetExports()
  await pending
  expect(showExports.value).toBe(false)
  expect(retryExport('one')).toBeUndefined()
})
it('大表写入前检查预算，超限不调用序列化', async () => {
  checkReportSize(50000, 15)
  expect(() => checkReportSize(50001, 1)).toThrow()
  expect(() => checkReportSize(50000, 16)).toThrow()
  expect(() => checkReportSize(-1, 1)).toThrow()
  const writeBuffer = vi.fn()
  const book = {
    worksheets: [{ rowCount: 50000, columnCount: 17 }],
    xlsx: { writeBuffer },
  } as unknown as Workbook
  await expect(writeReport(book)).rejects.toThrow('工作簿')
  expect(writeBuffer).not.toHaveBeenCalled()
})
it('大表写入互斥，写入失败后可重新导出', async () => {
  const writeBuffer = vi
    .fn()
    .mockRejectedValueOnce(new Error('失败'))
    .mockResolvedValue(new Uint8Array(2))
  const book = { worksheets: [], xlsx: { writeBuffer } } as unknown as Workbook
  const first = writeReport(book)
  const other = writeReport(book)
  await Promise.all([
    expect(first).rejects.toThrow('失败'),
    expect(other).rejects.toThrow('另一份'),
  ])
  expect((await writeReport(book)).byteLength).toBe(2)
})
