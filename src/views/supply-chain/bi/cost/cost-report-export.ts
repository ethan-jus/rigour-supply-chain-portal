import {
  buildCostWorkbook,
  downloadCostWorkbook,
  useCostCsv,
  downloadCostCsv,
} from '../../cost/cost-export'
import { dictionaryCodeForKey, dictionaryValue } from './cost-presentation'
import { loadCostDictionaryCodes } from '../../cost/cost-dictionaries'

/** 服务端导出已固定快照且重新验证权限；这里只转换文件格式，不重新请求或汇总业务数据。 */
export function parseCostCsv(content: string): string[][] {
  const text = content.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = [],
    value = '',
    quoted = false,
    closed = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        value += '"'
        i++
      } else if (char === '"') {
        quoted = false
        closed = true
      } else value += char
    } else if (char === '"' && !value && !closed) quoted = true
    else if (char === ',' || char === '\r' || char === '\n') {
      row.push(value)
      value = ''
      closed = false
      if (char !== ',') {
        rows.push(row)
        row = []
        if (char === '\r' && text[i + 1] === '\n') i++
      }
    } else {
      if (closed || char === '"') throw new Error('导出内容格式异常，请重新导出')
      value += char
    }
  }
  if (quoted) throw new Error('导出内容不完整，请重新导出')
  if (row.length || value || closed) {
    row.push(value)
    rows.push(row)
  }
  return rows
}

// CSV 前缀用于防公式注入；Excel 将这些值明确保存为字符串。
function restoreCsvText(value: string) {
  return /^'[\s]*[=+@-]|^'[\t\r]/.test(value) ? value.slice(1) : value
}

const required = [
  '单据号',
  '事项',
  '费用类别',
  '城市',
  '费用日期',
  '金额（元）',
  '确认状态',
  '付款状态',
  '费用所属月',
]
const columns = [
  '单据号',
  '事项',
  '费用类别',
  '城市',
  '费用日期',
  '费用所属月',
  '金额（元）',
  '确认状态',
  '付款状态',
]
const optionalColumns = ['费用项目', '原始单号']
export const costDashboardExportColumns = [...columns, ...optionalColumns].map((key) => ({
  key,
  label:
    {
      '金额（元）': '单据金额（元）',
      费用所属月: '费用所属月份',
      城市: '费用归属',
      确认状态: '单据状态',
    }[key] ?? key,
}))

async function prepareCostReport(content: string, context = '', selectedFields?: string[]) {
  const parsed = parseCostCsv(content)
  const headerIndex = parsed.findIndex((row) => required.every((label) => row.includes(label)))
  if (headerIndex < 0) throw new Error('导出字段不完整，请重新导出')
  const headers = parsed[headerIndex]!
  const availableColumns = [...columns, ...optionalColumns.filter((key) => headers.includes(key))]
  const outputColumns = selectedFields
    ? availableColumns.filter((key) => selectedFields.includes(key))
    : availableColumns
  if (!outputColumns.length) throw new Error('请至少选择一个导出字段')
  if (selectedFields?.some((key) => !availableColumns.includes(key)))
    throw new Error('导出字段已变化，请重新选择')
  const details = parsed.slice(headerIndex + 1)
  if (details.some((row) => row.length !== headers.length))
    throw new Error('导出明细不完整，请重新导出')
  const metadata = new Map<string, string>()
  for (const row of parsed.slice(0, headerIndex)) {
    for (let i = 0; i + 1 < row.length; i += 2) metadata.set(row[i]!, restoreCsvText(row[i + 1]!))
  }
  const currentFormat = metadata.has('明细行数')
  const rowCount = metadata.get('明细行数') ?? metadata.get('匹配笔数')
  if (rowCount === undefined || Number(rowCount) !== details.length)
    throw new Error('导出行数与明细不一致，请重新导出')
  const get = (row: string[], label: string) => row[headers.indexOf(label)] ?? ''
  const dimensionValue = metadata.get('维度选项')
  const itemKeys = outputColumns.includes('费用项目')
    ? details.map((row) => get(row, '费用项目'))
    : []
  const codes = [...itemKeys, dimensionValue]
    .map(dictionaryCodeForKey)
    .filter((code): code is string => !!code)
  if (codes.length) await loadCostDictionaryCodes(codes, false, 'inline')
  const rows = details.map((row) =>
    outputColumns.map((label) => {
      const value = restoreCsvText(get(row, label))
      if (
        !currentFormat &&
        label === '确认状态' &&
        (get(row, '来源服务') === 'ORDER' || get(row, '费用类别') === '物流运输费用')
      )
        return { 已确认: '已完善', 待确认: '待完善' }[value] || value
      return label === '费用项目' ? dictionaryValue(value) : value
    }),
  )
  const labels = outputColumns.map(
    (label) =>
      ({
        '金额（元）': '单据金额（元）',
        费用所属月: '费用所属月份',
        城市: '费用归属',
        确认状态: '单据状态',
      })[label] ?? label,
  )
  const notes = [
    ...(context ? [['导出范围', context]] : []),
    ...['本期', '可比期', '部门筛选', '分析维度']
      .filter((key) => metadata.has(key))
      .map((key) => [key, metadata.get(key)]),
    ...(dimensionValue ? [['维度选项', dictionaryValue(dimensionValue)]] : []),
    ...(metadata.has('匹配单据数') ? [['匹配单据数', `${metadata.get('匹配单据数')} 笔`]] : []),
    ['明细行数', `${rowCount} 行`],
    ...(metadata.has('已确认金额') ? [['统计金额', `${metadata.get('已确认金额')} 元`]] : []),
    ['纳入范围', '运输记录仅统计已完善单据；其他成本沿用各自确认口径，关联报销不重复计入。'],
    ['分摊口径', '金额按费用归属列示。已分摊的单据显示该归属分到的金额。'],
    ['付款状态', '货拉拉运输按平台付款资料，薪酬按月度发放登记，其他费用按原单登记。'],
  ]
  return { labels, rows, notes }
}

export async function buildCostDashboardWorkbook(
  content: string,
  context = '',
  selectedFields?: string[],
) {
  return dashboardWorkbook(await prepareCostReport(content, context, selectedFields))
}

async function dashboardWorkbook({
  labels,
  rows,
  notes,
}: Awaited<ReturnType<typeof prepareCostReport>>) {
  const workbook = await buildCostWorkbook('支出明细', labels, rows)
  const summary = workbook.addWorksheet('导出说明')
  summary.addRow(['项目', '内容'])
  summary.addRows(notes)
  summary.getColumn(1).width = 22
  summary.getColumn(2).width = 85
  summary.eachRow((row, index) => {
    row.height = index === 1 ? 30 : 52
    row.eachCell((cell) => {
      cell.font = { name: '微软雅黑', size: 11, bold: index === 1 }
      cell.alignment = { vertical: 'middle', wrapText: true }
    })
  })
  summary.views = [{ state: 'frozen', ySplit: 1 }]
  return workbook
}

export async function exportCostDashboardWorkbook(
  blob: Blob,
  context = '',
  selectedFields?: string[],
  shouldDownload?: () => boolean,
) {
  const data = await prepareCostReport(await blob.text(), context, selectedFields)
  if (shouldDownload && !shouldDownload()) return
  if (useCostCsv(data.rows.length, data.labels.length))
    return downloadCostCsv(
      '成本数据看板_支出明细',
      data.labels,
      data.rows,
      data.notes,
      shouldDownload,
    )
  const workbook = await dashboardWorkbook(data)
  await downloadCostWorkbook(workbook, '成本数据看板_支出明细', shouldDownload)
}
