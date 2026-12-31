import type { Workbook, CellValue, Worksheet } from 'exceljs'
import type {
  PayrollPerformanceCityBreakdown,
  PayrollPerformanceExport,
  PayrollRecord,
} from '@/api/core/payroll'
import { displayAmount } from './business-display'
import { commissionIssueReason, commissionRole } from './payroll-commission-detail'
import { payrollUnitName } from './payroll-dictionaries'
import { payrollExpenseAttribution } from './payroll-workflow'
import { payrollSettlementRule, previousCommission, previousCommissionWarning } from './payroll-settlement'

const moneyFormat = '#,##0.00;[Red]-#,##0.00;0.00'
const numeric = (value: number | null | undefined): CellValue => (value == null ? '-' : value)
const isManager = (role: string | null) =>
  ['CITY_MANAGER', 'TRAINEE_MANAGER', 'TRAINEE_CITY_MANAGER'].includes(role || '')

function orderCities(row: PayrollPerformanceExport): PayrollPerformanceCityBreakdown[] {
  return row.cityBreakdown ?? [
    {
      cityCode: null,
      cityName: null,
      categories: row.categories,
      salesAmount: row.salesAmount,
      collectionAmount: row.collectionAmount,
      commission: row.commission,
    },
  ]
}

function orderCityLabel(city: PayrollPerformanceCityBreakdown): string {
  return city.cityCode?.trim() ? city.cityName?.trim() || city.cityCode.trim() : '城市待核对'
}
const quantity = (item: PayrollPerformanceExport['clothSales'][number] | undefined): CellValue => {
  if (!item || !Array.isArray(item.quantities))
    throw new Error('业绩服务尚未提供按单位结清数量，请更新HR服务后重新导出')
  return item.quantities.length
    ? item.quantities.map((q) => {
      const name = payrollUnitName(q.unitCode)
      return `${q.quantity} ${name === '单位待维护' ? `${name}（${q.unitCode}）` : name}`
    }).join(' / ')
    : 0
}
const ratio = (
  sheet: Worksheet,
  line: number,
  actual: number,
  target: number,
  a: number | null | undefined,
  t: number | null | undefined,
): CellValue =>
  a != null && t != null && t > 0
    ? {
        formula: `${sheet.getColumn(actual).letter}${line}/${sheet.getColumn(target).letter}${line}`,
        result: a / t,
      }
    : '-'

function tableStyle(sheet: Worksheet, lastColumn: number, headers: number) {
  sheet.eachRow((row, index) => {
    row.height = index === 1 ? 29 : 32
    for (let c = 1; c <= lastColumn; c++) {
      const cell = row.getCell(c)
      cell.font = { name: '宋体', size: index === 1 ? 15 : 11, bold: index <= headers }
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
      if (index > 1)
        cell.border = {
          top: { style: 'thin' },
          bottom: { style: 'thin' },
          left: { style: 'thin' },
          right: { style: 'thin' },
        }
      if (index > headers && typeof cell.value === 'number') {
        cell.numFmt = moneyFormat
        cell.alignment.horizontal = 'right'
      }
    }
  })
  sheet.views = [{ state: 'frozen', xSplit: 3, ySplit: headers, showGridLines: false }]
  sheet.pageSetup = {
    paperSize: 9,
    orientation: 'landscape',
    fitToPage: true,
    fitToWidth: 0,
    fitToHeight: 0,
    printTitlesRow: `1:${headers}`,
  }
}

/** 备注只解释本张工资单的已存明细，不以已算部分代替总提成。 */
function performanceNotes(row: PayrollPerformanceExport, record: PayrollRecord): string[] {
  const details = record.calculation.details ?? []
  const pending = details.filter((line) => line.released == null)
  const warnings = previousCommission(record) ? [previousCommissionWarning] : []
  const issues = [...new Set([...warnings, ...row.issues])]
  if (row.commission != null) return issues
  const covered = new Set(pending.map((line) => line.message))
  const reasons = [...new Set(record.calculation.issues ?? [])].filter(
    (issue) =>
      !covered.has(issue) &&
      /提成|整单|结清|回款人|商品明细|订单归属|订单来源|计提/.test(issue),
  )
  const extra = reasons.slice(0, 3)
  if (reasons.length > extra.length) extra.push(`另有 ${reasons.length - extra.length} 项，详见「核对事项」`)
  if (!pending.length) return [...new Set([...warnings, ...extra, ...row.issues])]
  const known = details.filter((line) => line.released != null)
  const subtotal = known.reduce((sum, line) => sum + Math.round(line.released! * 100), 0) / 100
  const notes = [
    ...warnings,
    `总提成待核定（${pending.length} 条）${known.length ? '，已计算 ' + displayAmount(subtotal) + ' 元' : ''}`,
  ]
  const limit = 4
  const roles = new Set(pending.map((line) => line.recipientRoleCode))
  const receipts = new Set<string>()
  for (const line of pending.slice(0, limit)) {
    const trace = line.trace
    const sku = trace?.diagnostic?.skuCode || trace?.product?.variantCode
    const amount = trace?.collectionAmount
    const spec = [trace?.product?.specification, sku].filter(Boolean).join(' / ')
    const product = (line.productName || '商品待核对') + (spec ? `（${spec}）` : '')
    const role = roles.size > 1 ? `[${commissionRole(line.recipientRoleCode)}] ` : ''
    const key = JSON.stringify([trace?.orderId || line.orderNo, trace?.originalLineId || line.sourceLineId])
    const repeat = !!(trace?.originalLineId || line.sourceLineId) && receipts.has(key)
    if (amount != null) receipts.add(key)
    notes.push(
      `${role}${line.orderNo || '订单待核对'} ${product}` +
        (repeat ? '，同一商品行回款不重复计入' : amount == null ? '' : `，回款 ${displayAmount(amount)} 元`) +
        `，${commissionIssueReason(line)}`,
    )
  }
  if (pending.length > limit) notes.push(`另有 ${pending.length - limit} 条，详见「商品提成明细」`)
  // 来源单可能有内容完全相同的两行，只合并重复的附加提示。
  const other = [...new Set([...extra, ...row.issues])]
  return [...notes, ...other.filter((issue) => issue !== '提成待核对，详见核对事项' && !notes.includes(issue))]
}

function noteRowHeight(notes: string) {
  const lines = notes.split('\n').reduce((count, line) => {
    const width = line.replace(/[^\x20-\x7e]/g, '  ').length
    return count + Math.max(1, Math.ceil(width / 50))
  }, 0)
  return Math.min(405, Math.max(48, lines * 17 + 6))
}

/** 目标、实际、数量、金额分别展示，导出不重算工资。 */
export function appendPayrollPerformance(
  workbook: Workbook,
  records: PayrollRecord[],
  data: PayrollPerformanceExport[],
) {
  const recordsById = new Map(records.map((record) => [record.id, record]))
  const byId = new Map(data.map((row) => [row.payrollId, row]))
  if (
    byId.size !== data.length ||
    data.length !== records.length ||
    records.some(
      (row) =>
        !byId.has(row.id) ||
        byId.get(row.id)!.payrollRevision !== row.revision ||
        byId.get(row.id)!.employeeCode !== row.employeeCode ||
        byId.get(row.id)!.month !== row.month,
    )
  )
    throw new Error('业绩来源与所选工资单不一致，请刷新后重新导出')
  const months = [...new Set(records.map((row) => row.month))]
  if (months.length !== 1) throw new Error('业绩汇总表每次只能导出一个月份')
  const expenseAttribution = new Map(records.map((row) => [row.id, payrollExpenseAttribution(row)]))
  const ordered = [...data].sort(
    (a, b) =>
      (expenseAttribution.get(a.payrollId) || '').localeCompare(
        expenseAttribution.get(b.payrollId) || '',
        'zh-CN',
      ) ||
      a.employeeName.localeCompare(b.employeeName, 'zh-CN') ||
      a.employeeCode.localeCompare(b.employeeCode),
  )
  const names = new Map<string, number>()
  records.forEach((row) => names.set(row.employeeName, (names.get(row.employeeName) ?? 0) + 1))
  const page = workbook.addWorksheet('项目业绩汇总')
  const lastColumn = 31
  const lastColumnLetter = page.getColumn(lastColumn).letter
  page.mergeCells(`A1:${lastColumnLetter}1`)
  page.getCell('A1').value = `${months[0]!.replace('-', '')}供应链项目业绩汇总表`
  for (const [from, to, label] of [
    [1, 1, '序号'],
    [2, 2, '薪酬费用归属'],
    [3, 3, '姓名'],
    [4, 5, '出勤'],
    [6, 7, '打卡'],
    [8, 9, '有效拜访数'],
    [10, 10, '过程绩效扣款'],
    [11, 11, '回款绩效扣款'],
    [12, 14, '方便面'],
    [15, 17, '台球周边'],
    [18, 23, '台呢'],
    [24, 26, '回款'],
    [27, 29, '销售'],
    [30, 30, '总提成'],
    [31, 31, '备注'],
  ] as const) {
    page.mergeCells(2, from, from === to ? 3 : 2, to)
    page.getCell(2, from).value = label
  }
  const labels = [
    '应出勤',
    '实出勤',
    '应打卡',
    '实打卡',
    '应有效',
    '实有效',
    '',
    '',
    '销售额',
    '结清回款额',
    '提成',
    '销售额',
    '结清回款额',
    '提成',
    'A300/500B\n结清数量（按单位）',
    'A600/700/800\n结清数量（按单位）',
    '澳洋斯诺克\n结清数量（按单位）',
    '销售总额',
    '结清回款额',
    '提成',
    '回款指标',
    '整单结清业绩',
    '完成率',
    '销售指标',
    '总销售额',
    '完成率',
  ]
  labels.forEach((label, i) => {
    if (label) page.getCell(3, i + 4).value = label
  })
  ordered.forEach((row, index) => {
    const line = index + 4,
      summary = row.summary
    const fields = (code: string) => {
      const c = row.categories.find((c) => c.code === code)
      return [numeric(c?.salesAmount), numeric(c?.collectionAmount), numeric(c?.commission)]
    }
    const notes = performanceNotes(row, recordsById.get(row.payrollId)!)
    if (row.collectionTargetBasis) notes.push(row.collectionTargetBasis)
    if (row.entryDate) notes.push(`入职 ${row.entryDate}`)
    if (row.leaveDate) notes.push(`离职 ${row.leaveDate}`)
    if ((names.get(row.employeeName) ?? 0) > 1) notes.push(`员工编号 ${row.employeeCode}`)
    page.addRow([
      index + 1,
      expenseAttribution.get(row.payrollId) || '待核定',
      row.employeeName,
      numeric(summary?.expectedDays),
      numeric(summary?.actualDays),
      numeric(summary?.expectedCheckins),
      numeric(summary?.actualCheckins),
      numeric(summary?.expectedVisits),
      numeric(summary?.actualVisits),
      numeric(summary?.processDeduction),
      numeric(summary?.collectionDeduction),
      ...fields('NOODLES'),
      ...fields('ACCESSORIES'),
      ...['A300_A500', 'A600_A800', 'SNOOKER'].map((code) =>
        quantity(row.clothSales.find((c) => c.code === code)),
      ),
      ...fields('CLOTH'),
      numeric(row.collectionTarget),
      numeric(row.collectionAmount),
      ratio(page, line, 25, 24, row.collectionAmount, row.collectionTarget),
      numeric(row.salesTarget),
      row.salesAmount,
      ratio(page, line, 28, 27, row.salesAmount, row.salesTarget),
      numeric(row.commission),
      notes.join('\n') || '-',
    ])
  })
  tableStyle(page, lastColumn, 3)
  page.getRow(3).height = 48
  page.columns.forEach((c, i) => {
    c.width = i === 0 ? 6 : i === lastColumn - 1 ? 58 : i === 2 ? 13 : i >= 17 && i <= 19 ? 20 : 14
  })
  for (let r = 4; r <= ordered.length + 3; r++) {
    page.getCell(r, 1).numFmt = '0'
    for (const c of [26, 29]) page.getCell(r, c).numFmt = '0.00%'
    for (let c = 4; c <= 9; c++) page.getCell(r, c).numFmt = Number.isInteger(page.getCell(r, c).value) ? '0' : '0.0#'
    for (let c = 18; c <= 20; c++) page.getCell(r, c).numFmt = '0'
    page.getCell(r, lastColumn).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }
    page.getRow(r).height = noteRowHeight(page.getCell(r, lastColumn).text)
    if (isManager(ordered[r - 4]!.role))
      page.getRow(r).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9F1EF' } }
  }
  for (const c of [25, 28])
    page.getCell(3, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8CBAD' } }
  page.autoFilter = `A3:${lastColumnLetter}${ordered.length + 3}`
  page.headerFooter.oddFooter =
    '金额单位：元。销售、回款与台呢数量按业绩所属月份汇总。 第 &P 页 / 共 &N 页'
  appendCitySummary(workbook, ordered, months[0]!)
  const source = workbook.addWorksheet('品类业绩明细')
  source.addRow([
    '月份',
    '员工编号',
    '订单归属城市',
    '姓名',
    '商品品类',
    '当月销售额（元）',
    '整单结清业绩（元）',
    '工资快照提成（元）',
  ])
  for (const row of ordered) {
    for (const city of orderCities(row)) {
      for (const c of city.categories) {
        source.addRow([
          row.month,
          row.employeeCode,
          orderCityLabel(city),
          row.employeeName,
          c.name,
          numeric(c.salesAmount),
          numeric(c.collectionAmount),
          numeric(c.commission),
        ])
      }
    }
  }
  const end = source.rowCount
  source.addRow([])
  for (const [label, text] of [
    ['城市', '以订单生效归属城市列示各项金额。缺少归属依据时列为城市待核对。'],
    ['业绩所属月份', '按订单结清时间（北京时间）确定，含跨月下单和退货结清。未结清订单暂不计入。'],
    ['销售', '销售额单独列示，按业绩所属月份计入订单原销售名下。即使工资已锁定，销售列也查询当前订单的结清业绩。'],
    ['个人归属', payrollSettlementRule],
    ['回款', '整单回款按商品金额占比列入对应品类。已确认、已发放工资的回款沿用原核算快照。'],
    ['管理岗', '本表销售额、回款额列示个人金额。城市总和见习城市总的管辖指标见“业绩指标依据”，自动统计时同一订单只计一次。'],
    ['台呢数量', '按业绩所属月份统计三组型号，按订单原单位分别汇总，不换算、不跨单位相加。'],
    ['提成', '按业绩所属月份计提。主表沿用已保存工资，历史补算可另行导出提成试算差异。'],
    ['过程', '应/实打卡和拜访来自保存的日明细。'],
    ['绩效扣款', '过程扣款取工资快照，回款扣款按快照的回款绩效额度减实际所得，最低为零。两项均为出勤折算前金额，缺少依据显示“-”。'],
    [
      '指标',
      '回款目标采用本次导出所用的工资核算依据。首月免考时目标为 0。销售目标单独维护，未配置时显示“-”。',
    ],
  ]) {
    const r = source.addRow([label, text]).number
    source.mergeCells(`B${r}:H${r}`)
    source.getRow(r).height = 36
    source.getCell(r, 2).alignment = { wrapText: true, vertical: 'middle' }
  }
  source.getRow(1).font = { bold: true }
  source.columns.forEach((c, i) => {
    c.width = i === 1 ? 28 : i === 2 || i >= 5 ? 23 : 16
  })
  for (let r = 2; r <= end; r++)
    for (let c = 6; c <= 8; c++) source.getCell(r, c).numFmt = moneyFormat
  source.views = [{ state: 'frozen', ySplit: 1 }]
  source.autoFilter = `A1:H${end}`
  const evidence = workbook.addWorksheet('业绩指标依据')
  evidence.addRow([
    '月份',
    '订单归属城市',
    '员工编号',
    '姓名',
    '业务指标',
    '归属口径',
    '员工或管辖范围实际值',
    '按订单城市实际值',
    '目标值',
    '权重（%）',
    '核定/规则依据',
  ])
  for (const row of ordered) {
    const manager = isManager(row.role)
    for (const m of row.metrics || [])
      if (!['CONTACTED_STORE_COUNT', 'ORDERED_STORE_COUNT'].includes(m.code))
        evidence.addRow([
          row.month,
          '-',
          row.employeeCode,
          row.employeeName,
          m.name,
          manager ? '管辖范围汇总' : '员工月度汇总',
          numeric(m.actual),
          '-',
          numeric(m.target),
          numeric(m.weight),
          m.evidence || '-',
        ])
    if (manager) continue
    // Per-city actuals do not carry the employee's monthly target or weight.
    for (const city of orderCities(row)) {
      for (const [metric, amount, basis] of [
        ['销售总额', city.salesAmount, '按业绩所属月份及订单生效归属城市汇总'],
        ['整单结清业绩', city.collectionAmount, '按业绩所属月份及订单生效归属城市汇总'],
      ] as const)
        evidence.addRow([
          row.month,
          orderCityLabel(city),
          row.employeeCode,
          row.employeeName,
          metric,
          '订单城市明细',
          '-',
          numeric(amount),
          '-',
          '-',
          basis,
        ])
    }
  }
  evidence.columns.forEach((c, i) => {
    c.width = i === 10 ? 65 : i === 2 || i === 6 ? 28 : 20
  })
  evidence.getRow(1).font = { bold: true }
  evidence.views = [{ state: 'frozen', ySplit: 1 }]
  evidence.autoFilter = `A1:K${evidence.rowCount}`
}

function appendCitySummary(workbook: Workbook, data: PayrollPerformanceExport[], month: string) {
  const sheet = workbook.addWorksheet('城市业绩汇总')
  sheet.mergeCells('A1:J1')
  sheet.getCell('A1').value = `${month}城市业绩汇总（本次导出人员）`
  sheet.addRow([
    '序号',
    '城市',
    '人数',
    '方便面销售额',
    '台球周边销售额',
    '台呢销售额',
    '销售总额',
    '整单结清业绩',
    '提成合计',
    '核对状态',
  ])
  type CityRow = PayrollPerformanceCityBreakdown & { employeeCode: string; noBreakdown: boolean }
  const groups = new Map<string | null, CityRow[]>()
  for (const row of data) {
    for (const city of orderCities(row)) {
      const cityCode = city.cityCode?.trim() || null
      const rows = groups.get(cityCode) ?? []
      rows.push({ ...city, employeeCode: row.employeeCode, noBreakdown: row.cityBreakdown == null })
      groups.set(cityCode, rows)
    }
  }
  const summaries = [...groups]
    .map(([code, rows]) => ({
      code,
      name: code ? rows.find((row) => row.cityName?.trim())?.cityName?.trim() || code : '城市待核对',
      rows,
    }))
    .sort(
      (a, b) => Number(a.code == null) - Number(b.code == null) || a.name.localeCompare(b.name, 'zh-CN'),
    )
  let i = 0
  for (const { code, name, rows } of summaries) {
    const total = (read: (r: CityRow) => number | null | undefined): CellValue =>
      rows.some((r) => read(r) == null)
        ? '-'
        : Math.round(rows.reduce((sum, r) => sum + read(r)!, 0) * 100) / 100
    const notes: string[] = []
    if (code == null) {
      if (rows.some((r) => r.noBreakdown)) notes.push('有业绩未提供分城市明细')
      if (rows.some((r) => !r.noBreakdown)) notes.push('部分金额的城市归属待核')
    } else if (!rows.some((r) => r.cityName?.trim())) notes.push('城市名称待核')
    if (rows.some((r) => r.salesAmount == null)) notes.push('销售业绩待核')
    if (rows.some((r) => r.collectionAmount == null)) notes.push('回款业绩待核')
    if (rows.some((r) => r.commission == null)) notes.push('提成待核')
    sheet.addRow([
      ++i,
      name,
      new Set(rows.map((r) => r.employeeCode)).size,
      ...['NOODLES', 'ACCESSORIES', 'CLOTH'].map((code) =>
        total((r) => r.categories.find((c) => c.code === code)?.salesAmount),
      ),
      total((r) => r.salesAmount),
      total((r) => r.collectionAmount),
      total((r) => r.commission),
      notes.length ? notes.join('，') : '仅限本次导出人员',
    ])
  }
  tableStyle(sheet, 10, 2)
  for (let r = 3; r <= sheet.rowCount; r++) for (const c of [1, 3]) sheet.getCell(r, c).numFmt = '0'
  sheet.columns.forEach((c, i) => {
    c.width = i === 9 ? 60 : i < 3 ? 14 : 21
  })
  sheet.autoFilter = `A2:J${sheet.rowCount}`
}
