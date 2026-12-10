import { Workbook } from 'exceljs'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  exportTeamWorkbook,
  exportVisitWorkbook,
} from '@/views/supply-chain/sales/fieldwork-export'
import { employee, report } from './fixtures/fieldwork-mileage'

const { get, save } = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: { get } }))
vi.mock('@/utils/file-download', () => ({ downloadBlob: save }))
beforeEach(() => {
  get.mockReset()
  save.mockReset()
})

async function exportedSheet() {
  const reader = new FileReader()
  const bytes = new Promise<ArrayBuffer>((resolve, reject) => {
    reader.onload = () => resolve(reader.result as ArrayBuffer)
    reader.onerror = reject
  })
  reader.readAsArrayBuffer(save.mock.calls[0][0])
  const book = new Workbook()
  await book.xlsx.load(await bytes)
  return book.worksheets[0]!
}

it('按查询日期和有效条件跨页导出团队，分页变化时不生成残缺文件', async () => {
  const filters = {
    date: '2026-12-02',
    page: 2,
    size: 20,
    status: 'ACTIVE',
    visitResult: 'EFFECTIVE',
    sort: 'stay',
    ascending: true,
  }
  const members = Array.from({ length: 101 }, (_, i) => ({
    ...employee,
    salesProfileId: String(i),
  }))
  const first = { ...report, total: 101, items: members.slice(0, 100) }
  const run = () =>
    exportTeamWorkbook(
      filters,
      (id) => 'https://example.test/#/team?selected=' + id,
      new AbortController().signal,
    )
  get.mockResolvedValueOnce(first).mockResolvedValueOnce({ ...first, items: members.slice(100) })
  await run()
  expect(get.mock.calls.map((c) => c[1].params)).toEqual(
    [1, 2].map((page) => ({ ...filters, page, size: 100 })),
  )
  expect(save.mock.calls[0][1]).toContain(filters.date)
  const sheet = await exportedSheet()
  expect(sheet.rowCount).toBe(103)
  expect(sheet.getCell('A1').value).toContain(filters.date)
  expect(sheet.getCell('M103').hyperlink).toContain('selected=100')
  save.mockClear()
  get.mockResolvedValueOnce(first).mockResolvedValueOnce({ ...first, items: [members[0]] })
  await expect(run()).rejects.toThrow('查询结果已变化')
  expect(save).not.toHaveBeenCalled()
})

it('无敏感权限时只导出列表的普通字段，不请求照片、录音或轨迹', async () => {
  const visit = { ...employee.visits[0]!, files: 1, photos: 1 }
  get.mockResolvedValueOnce({
    items: [visit],
    total: 1,
    storeVisitCounts: { [visit.id]: { storeVisits: 5, salespersonVisits: 2 } },
  })
  await exportVisitWorkbook(
    { visitType: 'RETURN' },
    { photos: false, map: false, audio: false },
    new AbortController().signal,
  )
  expect(get).toHaveBeenCalledTimes(1)
  const sheet = await exportedSheet()
  expect(sheet.getCell('H3').value).toBe('回访')
  expect(sheet.getCell('L3').value).toBe('无权限')
  expect(sheet.getCell('M3').value).toBe('无权限')
  expect(sheet.columnCount).toBe(14)
  expect(sheet.getImages()).toHaveLength(0)
})
