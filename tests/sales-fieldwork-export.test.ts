import { Workbook } from 'exceljs'
import { beforeEach, expect, it, vi } from 'vitest'
import { exportTeamWorkbook } from '@/views/supply-chain/sales/fieldwork-export'
import { employee, report } from './fixtures/fieldwork-mileage'

import { exportVisits } from '@/api/core/export-tasks'
const { get, post, save } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), save: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: { get, post } }))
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

it('标准导出保留业务筛选、忽略当前页，不在浏览器获取照片、录音和轨迹', async () => {
  const filters = {
    visitType: 'RETURN' as const,
    page: 9,
    size: 20,
    city: '无锡',
    includeDescendants: true,
  }
  await exportVisits(filters, { images: false, map: false, audio: false })
  expect(post).toHaveBeenCalledWith('/sales/management/exports/visits', undefined, {
    params: {
      visitType: 'RETURN',
      city: '无锡',
      includeDescendants: true,
      images: false,
      map: false,
      audio: false,
    },
    cacheBypass: true,
    errorFeedback: 'inline',
  })
  expect(get).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
  expect(filters.page).toBe(9)
})
