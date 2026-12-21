import { it, expect, vi } from 'vitest'
import {
  parseCostCsv,
  exportCostDashboardWorkbook,
} from '@/views/supply-chain/bi/cost/cost-report-export'
import { downloadCostCsv } from '@/views/supply-chain/cost/cost-export'
const save = vi.hoisted(() => vi.fn())
vi.mock('@/utils/file-download', () => ({
  downloadBlob: save,
  csvFilename: (title: string) => title + '.csv',
}))
it('大额明细只输出已选择的字段，保留行数、金额、前导零、导出说明和公式保护', async () => {
  const csv = [
    '明细行数,20001',
    '单据号,事项,费用类别,城市,费用日期,金额（元）,确认状态,付款状态,费用所属月',
    ...Array(20001).fill('00011,"=1,2",未选择的字段,上海,2026-11-20,-2.10,确认,已付,2026-11'),
  ].join('\n')
  await exportCostDashboardWorkbook({ text: async () => csv } as Blob, '测试范围', [
    '单据号',
    '事项',
    '金额（元）',
  ])
  expect(save.mock.calls[0]![1]).toMatch(/\.csv$/)
  const reader = new FileReader()
  const text = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = reject
    reader.readAsText(save.mock.calls[0]![0])
  })
  expect(text).not.toContain('未选择的字段')
  expect(text).toContain('测试范围')
  const rows = parseCostCsv(text)
  expect(rows[0]).toEqual(['单据号', '事项', '单据金额（元）'])
  expect(rows[20001]).toEqual(["'00011", "'=1,2", '-2.10'])
  expect(rows[20002]).toEqual([''])
  save.mockClear()
  await downloadCostCsv('测试', ['金额'], [[1]], [], () => false)
  expect(save).not.toHaveBeenCalled()
})
