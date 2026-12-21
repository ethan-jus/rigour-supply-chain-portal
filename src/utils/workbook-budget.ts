import type { Workbook } from 'exceljs'

/** Small client-side reports share a budget. Refuse the whole report instead of dropping rows. */
export function checkReportSize(rows: number, columns: number) {
  if (
    !Number.isSafeInteger(columns) ||
    columns < 0 ||
    !Number.isSafeInteger(rows) ||
    rows < 0 ||
    rows > 50000 ||
    rows * columns > 750000
  ) {
    throw new Error('报表内容过多，请减少导出字段或缩小筛选范围后重试')
  }
}

let writing = false
export async function withReportWriter<T>(work: () => Promise<T>): Promise<T> {
  if (writing) throw new Error('当前正在生成另一份报表，请稍后再试')
  writing = true
  try {
    return await work()
  } finally {
    writing = false
  }
}
export async function writeReport(book: Workbook) {
  return withReportWriter(async () => {
    let cells = 0
    for (const sheet of book.worksheets) {
      cells += sheet.rowCount * sheet.columnCount
      if (cells > 800000) throw new Error('工作簿内容过多，请缩小导出范围')
    }
    const bytes = await book.xlsx.writeBuffer()
    if (bytes.byteLength > 100 * 1024 * 1024) throw new Error('文件超过 100 MB，请缩小导出范围')
    return bytes
  })
}
