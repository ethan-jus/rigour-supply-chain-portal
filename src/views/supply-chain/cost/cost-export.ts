import { checkReportSize, withReportWriter, writeReport } from '@/utils/workbook-budget'
import { downloadBlob, csvFilename } from '@/utils/file-download'
import type { CellValue, Workbook } from 'exceljs'

type ExportValue = string | number | null | undefined
const moneyHeaders = new Set([
  '运输费用（元）',
  '计入运输成本（元）',
  '已确认运输成本（元）',
  '已支付（元）',
  '未支付（元）',
  '退款（元）',
  '金额',
  '单据金额（元）',
  '金额（元）',
  '计入成本金额（元）',
  '押金',
  '单价',
  '进货单价',
  '本单我方费用（元）',
  '本单费用总额（元）',
  '筛选期归属费用（元）',
  '货款（元）',
  '约定我方运费（元）',
  '采购单约定运费（元）',
  '实际我方运费（元）',
  '已明确成本（元）',
])
const numericHeaders = new Set([...moneyHeaders, '数量', '收货点数', '面积（㎡）'])

function valueForCell(header: string, value: ExportValue): CellValue {
  if (value == null || value === '') return null
  if (numericHeaders.has(header)) {
    const raw = String(value).replaceAll(',', '')
    if (/^-?\d+(\.\d+)?$/.test(raw) && Number.isFinite(Number(raw))) return Number(raw)
    return String(value)
  }
  const text = String(value)
  // 业务日期按原日历值写入，时间已由展示层转换为北京时间，不能再按本机时区偏移。
  if (
    /日期|时间|费用.*月/.test(header) &&
    /^\d{4}-\d{2}(?:-\d{2}(?: \d{2}:\d{2}:\d{2})?)?$/.test(text)
  ) {
    const date = new Date(
      text.length === 7
        ? `${text}-01T00:00:00Z`
        : text.length === 10
          ? `${text}T00:00:00Z`
          : `${text.replace(' ', 'T')}Z`,
    )
    if (!Number.isNaN(date.getTime())) return date
  }
  return text
}

function columnWidth(header: string) {
  if (header === '行驶路段') return 60
  if (/单号|单据号|编号/.test(header)) return 34
  if (/时间/.test(header)) return 24
  if (/日期/.test(header)) return 16
  if (/月/.test(header)) return 14
  if (/金额|单价|押金/.test(header)) return 22
  if (/事项|名称|备注|说明|用途|地址|原因|期间|租期|单据来源/.test(header)) return 38
  return /数量|点数|单位|状态|城市/.test(header) ? 16 : 24
}

/** 以 XLSX 字符串单元格保存单号和来源文本，保留前导零且不会执行公式。 */
export async function buildCostWorkbook(title: string, headers: string[], rows: ExportValue[][]) {
  if (!headers.length || rows.some((row) => row.length !== headers.length))
    throw new Error('导出字段与数据不一致，请重新导出')
  const { Workbook } = await import('exceljs')
  checkReportSize(rows.length, headers.length)
  const workbook = new Workbook()
  workbook.creator = '供应链数字化平台'
  const sheet = workbook.addWorksheet(title.slice(0, 31))
  sheet.addRow(headers)
  for (const row of rows)
    sheet.addRow(row.map((value, index) => valueForCell(headers[index]!, value)))
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 1, showGridLines: false }]
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, sheet.rowCount), column: headers.length },
  }
  sheet.columns.forEach((column, index) => {
    const header = headers[index]!
    column.width = columnWidth(header)
    column.numFmt = /时间/.test(header)
      ? 'yyyy-mm-dd hh:mm:ss'
      : /日期/.test(header)
        ? 'yyyy-mm-dd'
        : /费用.*月/.test(header)
          ? 'yyyy-mm'
          : moneyHeaders.has(header)
            ? /单价/.test(header)
              ? '#,##0.00####'
              : '#,##0.00'
            : numericHeaders.has(header)
              ? '#,##0.####'
              : '@'
  })
  sheet.eachRow((row, index) => {
    row.font = {
      name: '微软雅黑',
      size: 11,
      ...(index === 1
        ? { bold: true, color: { argb: 'FFFFFFFF' } }
        : { color: { argb: 'FF25364B' } }),
    }
    const lines =
      rows[index - 2]?.reduce<number>(
        (max, value, column) =>
          Math.max(
            max,
            String(value ?? '')
              .split('\n')
              .reduce(
                (count, line) =>
                  count +
                  Math.max(
                    1,
                    Math.ceil(
                      [...line].reduce(
                        (length, char) => length + (char.charCodeAt(0) > 255 ? 2 : 1),
                        0,
                      ) /
                        (columnWidth(headers[column]!) - 2),
                    ),
                  ),
                0,
              ),
          ),
        1,
      ) ?? 1
    row.height = index === 1 ? 32 : Math.min(409, Math.max(32, lines * 17 + 8))
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      // 同一业务时间列可混合日期和完整时间，按来源实际精度展示，不补出 00:00:00。
      const original = rows[index - 2]?.[column - 1]
      if (cell.value instanceof Date && typeof original === 'string') {
        if (/^\d{4}-\d{2}-\d{2}$/.test(original)) cell.numFmt = 'yyyy-mm-dd'
        else if (/^\d{4}-\d{2}$/.test(original)) cell.numFmt = 'yyyy-mm'
      }
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          index === 1 ? 'center' : numericHeaders.has(headers[column - 1]!) ? 'right' : 'left',
        wrapText: true,
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFD8E1EC' } },
        bottom: { style: 'thin', color: { argb: 'FFD8E1EC' } },
        left: { style: 'thin', color: { argb: 'FFD8E1EC' } },
        right: { style: 'thin', color: { argb: 'FFD8E1EC' } },
      }
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: index === 1 ? 'FF305786' : index % 2 === 0 ? 'FFF1F5FA' : 'FFFFFFFF' },
      }
    })
  })
  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: '1:1',
  }
  return workbook
}

export async function downloadCostWorkbook(
  workbook: Workbook,
  title: string,
  shouldDownload?: () => boolean,
) {
  const bytes = new Uint8Array(await writeReport(workbook))
  if (shouldDownload && !shouldDownload()) return
  downloadBlob(
    new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    csvFilename(title).replace(/\.csv$/, '.xlsx'),
  )
}

export async function exportCostRows(
  title: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
) {
  if (useCostCsv(rows.length, headers.length)) return downloadCostCsv(title, headers, rows)
  const workbook = await buildCostWorkbook(title, headers, rows)
  await downloadCostWorkbook(workbook, title)
}

export function useCostCsv(count: number, columns: number) {
  return count > 20000 || count * columns > 300000
}

function csvField(value: ExportValue, header?: string) {
  let text = String(value ?? '')
  const amount = header && numericHeaders.has(header) && /^-?\d+(?:\.\d+)?$/.test(text)
  if (
    !amount &&
    (/^\s*[=+@-]/.test(text) || /^[\t\r\n]/.test(text) || /^0\d+$|^\d{15,}$/.test(text))
  )
    text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

// Keep the selected, localized fields only. Never expose the full unfiltered transport file.
export async function downloadCostCsv(
  title: string,
  headers: string[],
  rows: ExportValue[][],
  notes: ExportValue[][] = [],
  current?: () => boolean,
) {
  if (!headers.length || rows.length > 100000 || rows.some((row) => row.length !== headers.length))
    throw new Error('导出字段不一致或超过 10 万行，请缩小范围')
  await withReportWriter(async () => {
    const chunks: Blob[] = []
    let size = 0
    let lines = ['\uFEFF' + headers.map((h) => csvField(h)).join(',')]
    function flush() {
      const part = new Blob([lines.join('\r\n') + '\r\n'])
      size += part.size
      if (size > 100 * 1024 * 1024) throw new Error('文件超过 100 MB，请缩小导出范围')
      chunks.push(part)
      lines = []
    }
    for (let i = 0; i < rows.length; i++) {
      lines.push(rows[i]!.map((v, j) => csvField(v, headers[j])).join(','))
      if (lines.length >= 1000) {
        flush()
        await new Promise((resolve) => setTimeout(resolve, 0))
        if (current && !current()) return
      }
    }
    if (notes.length)
      lines.push('', '"导出说明"', ...notes.map((row) => row.map((v) => csvField(v)).join(',')))
    if (lines.length) flush()
    if (!current || current())
      downloadBlob(new Blob(chunks, { type: 'text/csv;charset=utf-8' }), csvFilename(title))
  })
}
