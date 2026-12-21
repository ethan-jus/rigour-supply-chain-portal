import { checkReportSize, writeReport } from '@/utils/workbook-budget'
import { Workbook } from 'exceljs'
import { fieldClock } from '@/api/core/sales-fieldwork'
import { readFieldReport, type ReportFilters, type ReportEmployee } from '@/api/core/sales-fieldwork-report'
import { downloadBlob } from '@/utils/file-download'
import {
  attendanceNames,
  formatStay,
  storeMileage,
  teamMemberRow,
  trackMileage,
} from './team-attendance'

function createSheet(title: string, name: string, headers: string[], widths: number[]) {
  const book = new Workbook()
  book.title = title
  const sheet = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 2 }] })
  sheet.mergeCells(1, 1, 1, headers.length)
  sheet.getCell('A1').value = title
  sheet.getCell('A1').font = { bold: true, size: 15 }
  sheet.addRow(headers).font = { bold: true }
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width
  })
  return { book, sheet }
}

async function save(book: Workbook, signal: AbortSignal) {
  signal.throwIfAborted()
  const bytes = await writeReport(book)
  signal.throwIfAborted()
  downloadBlob(
    new Blob([new Uint8Array(bytes)], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    book.title + '.xlsx',
  )
}

// 如果分页期间列表发生增删或换序导致重复，不交付缺行的文件。
async function* pages<T, P extends { total: number; items: T[] }>(
  read: (page: number) => Promise<P>,
  key: (row: T) => string,
  size: number,
  signal: AbortSignal,
) {
  const seen = new Set<string>()
  let total: number | undefined
  for (let page = 1; ; page++) {
    signal.throwIfAborted()
    const result = await read(page)
    signal.throwIfAborted()
    checkReportSize(result.total, 13)
    total ??= result.total
    if (total !== result.total || result.items.length !== Math.min(size, total - seen.size))
      throw new Error('查询结果已变化，请刷新后重新导出')
    for (const item of result.items) {
      const id = key(item)
      if (seen.has(id)) throw new Error('查询结果已变化，请刷新后重新导出')
      seen.add(id)
    }
    yield result
    if (seen.size === total) return
  }
}

export async function exportTeamWorkbook(
  filters: ReportFilters,
  tripUrl: (id: string) => string,
  signal: AbortSignal,
) {
  const { book, sheet } = createSheet(
    '团队外勤 ' + filters.date,
    '团队外勤',
    [
      '业务员',
      '部门',
      '出勤状态',
      '签到',
      '签退',
      '拜访数',
      '门店数',
      '有效数',
      '最近事件',
      '停留时长',
      '轨迹里程',
      '门店里程',
      '操作',
    ],
    [16, 20, 14, 12, 12, 12, 10, 10, 45, 18, 18, 18, 16],
  )
  const size = 100
  for await (const report of pages(
    (page) => readFieldReport({ ...filters, page, size }, signal),
    (row: ReportEmployee) => row.salesProfileId,
    size,
    signal,
  )) {
    for (const person of report.items) {
      const { firstIn, lastOut, latest, visiting } = teamMemberRow(person)
      sheet.addRow([
        person.employeeName,
        person.departmentName || '—',
        attendanceNames[person.status] || person.status,
        fieldClock(firstIn),
        fieldClock(lastOut),
        visiting ? person.visits.length + '（拜访中）' : person.visits.length,
        person.storeCount,
        person.effectiveVisits,
        latest ? fieldClock(latest.at) + ' ' + latest.text : '—',
        formatStay(person.staySeconds),
        trackMileage(person),
        storeMileage(person),
        { text: '查看行程', hyperlink: tripUrl(person.salesProfileId) },
      ])
    }
  }
  await save(book, signal)
}
