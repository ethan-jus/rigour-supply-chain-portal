import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { PayrollPerformanceExport, PayrollRecord } from '@/api/core/payroll'
import { buildPayrollWorkbook } from '@/utils/payroll-detail-export'
import { matchPayrollReport } from '@/utils/payroll-report-batch'
import { newPayrollScheme } from '@/utils/payroll-scheme'
import {
  clearBusinessDictionariesForTest,
  seedBusinessDictionaryForTest,
} from '@/utils/business-dictionary'
const attachments = vi.hoisted(() => ({ content: vi.fn(), link: vi.fn() }))
vi.mock('@/api/core/payroll-payment-attachments', () => ({ payrollPaymentAttachmentContent: attachments.content,
  payrollPaymentAttachmentLink: attachments.link }))

beforeEach(() => {
  attachments.content.mockReset()
  attachments.link.mockReset().mockResolvedValue({ url: 'https://bucket.cos.ap-beijing.myqcloud.com/receipt.pdf?q-signature=example', expiresAt: '2099-10-30T08:00:00Z' })
  clearBusinessDictionariesForTest()
  seedBusinessDictionaryForTest('', 'PRODUCT_UNIT', [{ code: 'BOX', name: '业务整箱' }])
})
afterEach(clearBusinessDictionariesForTest)

const record = (code: string): PayrollRecord => ({
  id: code,
  departmentId: 1,
  revision: 0,
  updatedTime: '2026-10-01T00:00:00Z',
  employeeCode: code,
  employeeName: '员工',
  month: '2026-09',
  statusCode: 'READY',
  departmentName: '销售部',
  cityName: '东莞',
  payments: [],
  calculation: {
    baseSalary: 3000,
    performance: 1000,
    allowance: 750,
    commission: 0.3,
    deduction: 0,
    grossPay: 4750.3,
    netPay: 4750.3,
    issues: [],
    details: [0.1, 0.2].map((amount, i) => ({
      sourceLineId: `${code}-${i}`,
      recipientRoleCode: 'SALES',
      orderNo: `ORDER-${i}`,
      productName: i === 0 ? '=SUM(1,1)' : '方便面另一口味',
      unitCode: 'BOX',
      quantity: 1,
      ruleId: 'noodles',
      ruleName: '方便面',
      ruleRevision: 1,
      accrued: amount,
      released: amount,
      message: '已整单付清',
    })),
    performanceDetail: null,
    heldCommission: 0,
    rules: [],
    sourceFingerprint: 'fixture',
    input: { revision: 0, baseOverride: null, performanceOverride: null, deduction: 0, reason: '' },
  },
})

const performanceFor = (row: PayrollRecord): PayrollPerformanceExport => ({
  payrollId: row.id,
  payrollRevision: row.revision,
  month: row.month,
  employeeCode: row.employeeCode,
  employeeName: row.employeeName,
  cityName: row.cityName,
  categories: [],
  clothSales: ['A300_A500', 'A600_A800', 'SNOOKER'].map((code) => ({
    code, name: code, salesAmount: 0, quantities: [],
  })),
  salesAmount: 0,
  collectionAmount: 0,
  refundAmount: 0,
  collectionTarget: null,
  salesTarget: null,
  commission: row.calculation.commission,
  issues: [],
  cityCode: null,
  role: 'SALES',
  entryDate: null,
  leaveDate: null,
  summary: null,
  metrics: [],
  collectionTargetBasis: null,
})

describe('薪酬 Excel', () => {
  it('结清业绩按整单快照导出，红冲和退货仅显示为依据', async () => {
    const wage = record('E1')
    wage.statusCode = 'CONFIRMED'
    wage.calculation.settledOrders = [{
      sourceId: 'FULL:1', orderNo: 'DH1', date: '2026-12-21', amount: 41, kind: 'FULLY_PAID',
      actualCashDate: '2026-09-09', settlementMethod: '退货结清', returnNos: 'TH1', reversalNos: 'FR1', refundNos: 'FP1',
    }]
    const book = await buildPayrollWorkbook([wage])
    const sheet = book.getWorksheet('结清业绩明细')!
    expect(sheet.rowCount).toBe(2)
    expect(sheet.getCell('F2').value).toBe('退货结清')
    expect(sheet.getCell('G2').value).toBe(41)
    expect(sheet.getCell('H1').value).toBe('个人回款归属人')
    expect(sheet.getCell('H1').note).toContain('全部归首次整单结清时的最后一位有效回款人')
    expect(sheet.getCell('H1').note).toContain('已确认、已发放工资按原快照列示')
    expect(sheet.getCell('J2').value).toBe('TH1')
    expect(sheet.getCell('K2').value).toBe('FR1')
    expect(sheet.getCell('L2').value).toBe('FP1')
    expect(sheet.getCell('A2').value).toBe('2026-09')
    expect(sheet.getCell('M1').value).toBe('业绩所属月份')
    expect(sheet.getCell('M2').value).toBe('2026-12')
    expect(sheet.getCell('N1').value).toBe('所列回款单到账日')
    expect(sheet.getColumn('N').width).toBeGreaterThanOrEqual(24)
    expect(sheet.getCell('N2').value).toBe('2026-09-09')
  })

  it('完整工作簿逐页回读，订单城市、绩效指标和工资费用归属互不串用', async () => {
    const wage = record('TRANSFER')
    wage.departmentName = '宁波市'
    wage.cityName = '金华旧档案'
    const performance = performanceFor(wage)
    const jinhua = { code: 'NOODLES', name: '方便面', salesAmount: 200, collectionAmount: 90, commission: 0.1 }
    const ningbo = { code: 'CLOTH', name: '台呢', salesAmount: 300, collectionAmount: 410, commission: 0.2 }
    performance.categories = [
      jinhua,
      ningbo,
      { code: 'ACCESSORIES', name: '台球周边', salesAmount: 0, collectionAmount: 0, commission: 0 },
    ]
    performance.salesAmount = 500
    performance.collectionAmount = 500
    performance.collectionTarget = 900
    performance.metrics = [
      { code: 'FULLY_PAID_RECEIPT_BASIS', name: '整单付清业绩', actual: 500, target: 900, weight: null, evidence: '工资快照' },
    ]
    performance.cityBreakdown = [
      { cityCode: 'JH', cityName: '金华市', categories: [jinhua], ...jinhua },
      { cityCode: 'NB', cityName: '宁波市', categories: [ningbo], ...ningbo },
    ]
    performance.commissionCities = [
      { sourceLineId: 'TRANSFER-0', cityCode: 'JH', cityName: '金华市' },
      { sourceLineId: 'TRANSFER-1', cityCode: 'NB', cityName: '宁波市' },
    ]
    const standalone = await buildPayrollWorkbook([wage])
    const workbook = await buildPayrollWorkbook([wage], [performance])
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    expect(restored.worksheets.map(sheet => sheet.name)).toEqual([
      '项目业绩汇总', '城市业绩汇总', '品类业绩明细', '业绩指标依据',
      '薪酬概览', '工资组成', '商品提成明细', '商品分类汇总', '实际使用规则',
      '商品型号汇总', '商品组汇总', '城市汇总', '城市总绩效汇总', '城市总绩效',
      '销售绩效', '结清业绩明细', '每日过程明细', '工资更正', '核对事项',
    ])
    expect(restored.getWorksheet('项目业绩汇总')!.getCell('B4').value).toBe('宁波市')
    expect(restored.getWorksheet('薪酬概览')!.getCell('E2').value).toBe('宁波市')
    const city = restored.getWorksheet('城市业绩汇总')!
    const category = restored.getWorksheet('品类业绩明细')!
    const details = restored.getWorksheet('商品提成明细')!
    const commission = restored.getWorksheet('城市汇总')!
    for (const [offset, name, sales, receipts, amount] of [
      [0, '金华市', 200, 90, 0.1],
      [1, '宁波市', 300, 410, 0.2],
    ] as const) {
      expect(category.getCell(`C${offset + 2}`).value).toBe(name)
      expect(details.getCell(`G${offset + 2}`).value).toBe(name)
      expect(commission.getCell(`D${offset + 2}`).value).toBe(name)
      expect(category.getCell(`F${offset + 2}`).value).toBe(sales)
      expect(city.getCell(`G${offset + 3}`).value).toBe(sales)
      expect(category.getCell(`G${offset + 2}`).value).toBe(receipts)
      expect(city.getCell(`H${offset + 3}`).value).toBe(receipts)
      expect(category.getCell(`H${offset + 2}`).value).toBe(amount)
      expect(city.getCell(`I${offset + 3}`).value).toBe(amount)
      expect(commission.getCell(`G${offset + 2}`).value).toBe(amount)
    }
    const evidence = restored.getWorksheet('业绩指标依据')!
    expect(evidence.getCell('I2').value).toBe(900)
    expect(evidence.getCell('G2').value).toBe(500)
    expect(['H4', 'H6'].map(cell => evidence.getCell(cell).value)).toEqual([90, 410])
    expect(['I4', 'I6'].map(cell => evidence.getCell(cell).value)).toEqual(['-', '-'])
    for (const sheet of standalone.worksheets) {
      if (['商品提成明细', '城市汇总'].includes(sheet.name)) continue
      expect(restored.getWorksheet(sheet.name)!.getSheetValues()).toEqual(sheet.getSheetValues())
    }
  })

  it('新工资快照追加提成依据并保留旧金额、列序和历史空值', async () => {
    const wage = record('PAYER')
    const line = wage.calculation.details[0]!
    line.trace = {
      orderId: 'ORDER-0',
      cityCode: 'DG',
      variantId: 20,
      baseAmount: 2.5,
      rate: 4,
      method: 'PERCENT',
      fullyPaidDate: '2026-09-30',
      refundedAmount: 0,
      ruleCode: 'RULE',
      schemeVersionId: 'VERSION-3',
      originalLineId: line.sourceLineId,
      diagnostic: {
        originalSellerCode: 'SELLER',
        recipientEmployeeCode: 'PAYER',
        closingPayerCode: 'PAYER',
        departmentId: 123,
        departmentSource: 'ORDER_DEPARTMENT_AFTER_DEPARTURE',
        orderDate: '2026-09-01',
        ruleDate: '2026-09-30',
        ruleVersionId: 'VERSION-3',
        ruleVersion: 3,
        skuCode: 'SKU-20',
        orderAtUtc: '2026-09-01T01:02:03',
      },
    }
    const workbook = await buildPayrollWorkbook([wage])
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    const detail = restored.getWorksheet('商品提成明细')!
    expect(detail.getCell('P2').value).toBe(0.1)
    expect(detail.getCell('Q2').value).toBe(0.1)
    expect(detail.getCell('U2').value).toBe('SKU-20')
    expect(detail.getCell('W2').value).toBe('2026-09-01')
    expect(detail.getCell('AA1').value).toBe('回款依据截止日期')
    expect(detail.getCell('AB2').value).toBe('SELLER')
    expect(detail.getCell('AC2').value).toBe('PAYER')
    expect(detail.getCell('AE2').value).toBe('123')
    expect(detail.getCell('AF2').value).toBe('原销售离职后沿用下单部门')
    expect(detail.getCell('AG2').value).toBe('2026-09-30')
    expect(detail.getCell('AH2').value).toBe('v3')
    expect(detail.getCell('AK1').value).toBe('下单时间（北京时间）')
    expect(detail.getCell('AK2').value).toBe('2026-09-01 09:02:03')
    expect(detail.getCell('AK3').value).toBe('-')
    expect(detail.getCell('AL1').value).toBe('业绩所属月份')
    expect(detail.getCell('AL2').value).toBe('2026-09')
    expect(detail.getCell('AL3').value).toBe('—')
    expect(detail.getCell('AB3').value).toBe('-')
    expect(detail.getCell('Q3').value).toBe(0.2)
  })

  it('提成方法与表单选项一致，标准数值不换算为其他金额', async () => {
    const row = record('A')
    Object.assign(row.calculation.details[0]!, { trace: { method: 'PERCENT', rate: 4 } })
    Object.assign(row.calculation.details[1]!, { trace: { method: 'QUANTITY', rate: 15.25 } })
    const workbook = await buildPayrollWorkbook([row])
    const page = workbook.getWorksheet('商品提成明细')!
    const columns = page.getRow(1).values as string[]
    const method = columns.indexOf('方法')
    const standard = columns.indexOf('标准')
    expect(page.getCell(2, method).value).toBe('按回款比例')
    expect(page.getCell(3, method).value).toBe('按数量')
    expect(page.getCell(2, standard).value).toBe(4)
    expect(page.getCell(3, standard).value).toBe(15.25)
  })
  it('金额明确人民币元、数值可汇总，所有工作表不导出版本列', async () => {
    const workbook = await buildPayrollWorkbook([record('A')])
    workbook.eachSheet(page => expect(page.getRow(1).values).not.toContain('版本'))
    const page = workbook.getWorksheet('薪酬概览')!
    expect(page.getRow(1).values).toContain('底薪（元）')
    expect(page.getRow(1).values).toContain('应付工资（元）')
    expect(page.getRow(1).values).toContain('发放凭证')
    expect(page.getRow(1).values).not.toContain('凭证图片')
    expect(page.getCell('G2').value).toBe(3000)
    expect(page.getCell('G2').numFmt).toContain('0.00')
  })
  it('发放图片嵌入Excel，PDF为七天签名链接，无文件显示短横线且不导出历史凭证号', async () => {
    const row = record('A')
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aC5sAAAAASUVORK5CYII='), c => c.charCodeAt(0))
    attachments.content.mockResolvedValue(new Blob([png], { type: 'image/png' }))
    row.payments = [{ id: 'P1', requestId: 'R1', paidDate: '2026-10-21', amount: 3000,
      referenceNo: 'BANK-20261021', reason: '发放登记', createdTime: '2026-10-21T03:00:00Z',
      attachments: [
        { id: 'F1', fileName: '银行回单.png', contentType: 'image/png', size: png.length, createdBy: 'U', createdByName: '李四', createdTime: '2026-10-21T03:00:00Z' },
        { id: 'F2', fileName: '汇总.pdf', contentType: 'application/pdf', size: 100, createdBy: 'U', createdByName: '李四', createdTime: '2026-10-21T03:00:00Z' },
      ] }]
    const old = record('C')
    old.payments = [{ id: 'P0', requestId: 'R0', paidDate: '2026-09-30', amount: 100,
      referenceNo: 'OLD-REFERENCE', reason: '', createdTime: '2026-09-30T00:00:00Z' }]
    const workbook = await buildPayrollWorkbook([row, record('B'), old])
    expect(attachments.content).toHaveBeenCalledExactlyOnceWith('A', 'P1', 'F1')
    const receipts = workbook.getWorksheet('发放凭证')!
    expect(receipts.getImages()).toHaveLength(1)
    expect(receipts.getCell('E2').value).toBe(3000)
    expect(receipts.getCell('E3').master.address).toBe('E2')
    expect(receipts.getCell('A3').master.address).toBe('A2')
    expect(receipts.autoFilter).toBeNull()
    expect(receipts.getCell('F3').value).toEqual(expect.objectContaining({ text: '汇总.pdf', hyperlink: expect.stringContaining('https://') }))
    expect(receipts.getCell('H3').value).toBe('2099-10-30 16:00:00')
    expect(attachments.link).toHaveBeenCalledExactlyOnceWith('A', 'P1', 'F2')
    expect(JSON.stringify(receipts.getSheetValues())).not.toContain('BANK-20261021')
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    expect(restored.getWorksheet('发放凭证')!.getImages()).toHaveLength(1)
    expect(restored.getWorksheet('发放凭证')!.getImages()[0]!.range.br).toBeDefined()
    expect(restored.getWorksheet('薪酬概览')!.getCell('R2').value).toEqual(
      { formula: 'HYPERLINK("#\'发放凭证\'!F2","见发放凭证页")', result: '见发放凭证页' })
    expect(restored.getWorksheet('薪酬概览')!.getCell('R2').hyperlink).toBeUndefined()
    expect(restored.getWorksheet('发放凭证')!.getCell('F3').value).toEqual(expect.objectContaining({ hyperlink: expect.stringContaining('q-signature=example') }))
    expect(workbook.getWorksheet('薪酬概览')!.getCell('R3').value).toBe('-')
    expect(receipts.getCell('G3').value).toBe('-')
    expect(receipts.getCell('F4').value).toBe('-')
    expect(receipts.getCell('G4').value).toBe('-')
    expect(JSON.stringify(receipts.getSheetValues())).not.toContain('OLD-REFERENCE')
    attachments.content.mockRejectedValue(new Error('403'))
    await expect(buildPayrollWorkbook([row])).rejects.toThrow('导出未完成')
  })
  it('同笔多凭证合并基本信息，多笔发放保持独立且金额不重复', async () => {
    const row = record('A')
    const pdf = (id: string) => ({ id, fileName: `${id}.pdf`, contentType: 'application/pdf', size: 100,
      createdBy: 'U', createdByName: '李四', createdTime: '2026-10-21T03:00:00Z' })
    row.payments = [
      { id: 'P1', requestId: 'R1', paidDate: '2026-10-20', amount: 2000, referenceNo: '', reason: '',
        createdTime: '', attachments: [pdf('F1'), pdf('F2')] },
      { id: 'P2', requestId: 'R2', paidDate: '2026-10-21', amount: 1000, referenceNo: '', reason: '',
        createdTime: '', attachments: [pdf('F3'), pdf('F4')] },
    ]
    const workbook = await buildPayrollWorkbook([row])
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    const page = restored.getWorksheet('发放凭证')!
    expect(page.getCell('C3').master.address).toBe('C2')
    expect(page.getCell('C5').master.address).toBe('C4')
    expect(page.getCell('D2').value).toBe('2026-10-20')
    expect(page.getCell('D4').value).toBe('2026-10-21')
    expect([2, 4].reduce((sum, index) => sum + Number(page.getCell(index, 5).value), 0)).toBe(3000)
    expect([2, 3, 4, 5].map(index => page.getCell(index, 6).text)).toEqual(['F1.pdf', 'F2.pdf', 'F3.pdf', 'F4.pdf'])
    expect(page.getCell('F3').master.address).toBe('F3')
    expect(page.getCell('F3').hyperlink).toContain('q-signature=example')
  })
  it('发放凭证每次最多读取四份，异步返回顺序不改变工作簿行序', async () => {
    const row = record('A')
    const files = Array.from({ length: 6 }, (_, index) => ({
      id: `F${index}`, fileName: `凭证${index}.pdf`, contentType: 'application/pdf', size: 100,
      createdBy: 'U', createdByName: '李四', createdTime: '2026-10-21T03:00:00Z',
    }))
    row.payments = [{
      id: 'P', requestId: 'R', paidDate: '2026-10-21', amount: 4000, referenceNo: '', reason: '',
      createdTime: '', attachments: files,
    }]
    const finish = new Map<string, () => void>()
    attachments.link.mockImplementation((_id, _payment, fileId: string) => new Promise((resolve) => {
      finish.set(fileId, () => resolve({
        url: `https://example.com/receipt/${fileId}`, expiresAt: '2099-10-30T08:00:00Z',
      }))
    }))
    const pending = buildPayrollWorkbook([row])
    await vi.waitFor(() => expect(attachments.link).toHaveBeenCalledTimes(4))
    for (const id of ['F3', 'F1', 'F0', 'F2']) finish.get(id)!()
    await vi.waitFor(() => expect(attachments.link).toHaveBeenCalledTimes(6))
    for (const id of ['F5', 'F4']) finish.get(id)!()
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await (await pending).xlsx.writeBuffer())
    const receipts = restored.getWorksheet('发放凭证')!
    expect(files.map((_file, index) => receipts.getCell(index + 2, 6).text))
      .toEqual(files.map((file) => file.fileName))
    expect(files.map((_file, index) => receipts.getCell(index + 2, 6).hyperlink))
      .toEqual(files.map((file) => `https://example.com/receipt/${file.id}`))
    expect(receipts.getCell('E2').value).toBe(4000)
    expect(receipts.getCell('E7').master.address).toBe('E2')
  })
  it('签名链接失败或已过期时停止导出，不生成无法打开的凭证文件名', async () => {
    const row = record('A')
    row.payments = [{ id: 'P', requestId: 'R', paidDate: '2026-09-30', amount: 100, referenceNo: '',
      reason: '', createdTime: '2026-09-30T00:00:00Z', attachments: [{ id: 'F', fileName: '回单.pdf',
        contentType: 'application/pdf', size: 10, createdBy: 'U', createdByName: '李四', createdTime: '2026-09-30T00:00:00Z' }] }]
    const pdfOnly = await buildPayrollWorkbook([row])
    expect(pdfOnly.getWorksheet('薪酬概览')!.getCell('R2').value).toEqual(
      { formula: 'HYPERLINK("#\'发放凭证\'!F2","见发放凭证页")', result: '见发放凭证页' })
    expect(pdfOnly.getWorksheet('发放凭证')!.getImages()).toHaveLength(0)
    for (const link of [{ url: 'javascript:alert(1)', expiresAt: '2099-01-01' },
      { url: 'https://example.com/pdf', expiresAt: '2020-01-01' }]) {
      attachments.link.mockResolvedValue(link)
      await expect(buildPayrollWorkbook([row])).rejects.toThrow('链接生成失败')
    }
    attachments.link.mockRejectedValue(new Error('403'))
    await expect(buildPayrollWorkbook([row])).rejects.toThrow('导出未完成')
  })
  it('总部薪酬按总部归属导出，规则类型为中文', async () => {
    const row = record('HQ')
    row.cityName = null
    row.calculation.scheme = { scheme: { definition: { ...newPayrollScheme(), role: 'HEADQUARTERS' } },
      appliedRules: [{ kind: 'SALARY', versionId: 'S', ruleCode: 'SAL-1', name: '薪资标准',
        effectiveFrom: '2026-09-01', effectiveTo: '2026-09-30' }] } as NonNullable<typeof row.calculation.scheme>
    const workbook = await buildPayrollWorkbook([row])
    expect(workbook.getWorksheet('薪酬概览')!.getCell('E2').value).toBe('总部')
    expect(workbook.getWorksheet('实际使用规则')!.getCell('D2').value).toBe('薪资档案')
  })
  it('薪酬费用归属取工资单部门快照，核定部门不同明确留痕', async () => {
    const moved = record('MOVED')
    moved.departmentName = '宁波市'
    moved.cityName = '金华'
    moved.calculation.input.departmentOverrideId = 2
    const unknown = record('UNKNOWN')
    unknown.departmentId = null
    unknown.departmentName = null
    const legacyHq = record('HQ')
    legacyHq.calculation.salarySource = {
      payrollCategory: 'HEADQUARTERS',
      regularized: null,
      regularizationDate: null,
      regularSalary: null,
      probationSalary: null,
      effectiveFrom: null,
    }
    const workbook = await buildPayrollWorkbook([moved, unknown, legacyHq])
    const overview = workbook.getWorksheet('薪酬概览')!
    expect(overview.getCell('D2').value).toBe('宁波市')
    expect(overview.getCell('E2').value).toBe('宁波市')
    expect(overview.getCell('N2').value).toBe(4750.3)
    expect(overview.getCell('S2').value).toContain('本月核定部门与工资单保存的部门不一致')
    expect(workbook.getWorksheet('核对事项')!.getCell('D2').value)
      .toContain('本月核定部门与工资单保存的部门不一致')
    expect(overview.getCell('E3').value).toBe('待核定')
    expect(overview.getCell('E4').value).toBe('总部')
    expect(moved.cityName).toBe('金华')
  })
  it('整份导出逐笔使用有效订单城市，金额不转入工资单城市或旧提成快照', async () => {
    const row = record('A')
    Object.assign(row.calculation.details[0]!, { trace: { cityCode: 'OLD' } })
    Object.assign(row.calculation.details[1]!, { trace: { cityCode: 'OLD' } })
    const performance = performanceFor(row)
    performance.commissionCities = [
      { sourceLineId: 'A-0', cityCode: 'NINGBO', cityName: '宁波市' },
      { sourceLineId: 'A-1', cityCode: null, cityName: null },
    ]
    const workbook = await buildPayrollWorkbook([row], [performance])
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    const detail = restored.getWorksheet('商品提成明细')!
    const groups = restored.getWorksheet('城市汇总')!
    expect(detail.getCell('G1').value).toBe('订单归属城市')
    expect(detail.getCell('G2').value).toBe('宁波市')
    expect(detail.getCell('G3').value).toBe('城市待核对')
    expect(groups.getCell('D2').value).toBe('宁波市')
    expect(groups.getCell('G2').value).toBe(0.1)
    expect(groups.getCell('D3').value).toBe('城市待核对')
    expect(groups.getCell('G3').value).toBe(0.2)
  })
  it('单张工资明细仅显示保存的提成订单城市，缺少时不使用员工档案城市', async () => {
    const row = record('A')
    Object.assign(row.calculation.details[0]!, { trace: { cityCode: 'ORDER-CITY' } })
    const workbook = await buildPayrollWorkbook([row])
    const detail = workbook.getWorksheet('商品提成明细')!
    const groups = workbook.getWorksheet('城市汇总')!
    expect(detail.getCell('G1').value).toBe('订单城市（工资快照）')
    expect(detail.getCell('G2').value).toBe('ORDER-CITY')
    expect(detail.getCell('G3').value).toBe('城市待核对')
    expect(groups.getCell('D2').value).toBe('ORDER-CITY')
    expect(groups.getCell('D3').value).toBe('城市待核对')
  })
  it('旧工资缺提成明细时保留工资合计，导出后可直接读回', async () => {
    const row = record('LEGACY')
    row.statusCode = 'PAID'
    Reflect.set(row.calculation, 'details', null)
    Reflect.set(row.calculation, 'issues', null)
    const performance = performanceFor(row)
    performance.issues = ['工资快照缺少提成明细，提成合计沿用工资快照，未分摊到品类']
    const workbook = await buildPayrollWorkbook([row], [performance])
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    expect(restored.getWorksheet('薪酬概览')!.getCell('J2').value).toBe(0.3)
    expect(restored.getWorksheet('商品提成明细')!.rowCount).toBe(1)
    expect(restored.getWorksheet('项目业绩汇总')!.getCell('AE4').value).toContain('工资快照缺少提成明细')
    expect(row.calculation.details).toBeNull()
  })
  it('导出全部员工与逐笔明细，商品组合计使用分且文本不变成公式', async () => {
    const workbook = await buildPayrollWorkbook([record('A'), record('B')])
    expect(workbook.getWorksheet('薪酬概览')!.rowCount).toBe(3)
    expect(workbook.getWorksheet('商品提成明细')!.rowCount).toBe(5)
    expect(workbook.getWorksheet('商品组汇总')!.getCell('G2').value).toBe(0.3)
    expect(workbook.getWorksheet('商品提成明细')!.getCell('E2').value).toBe('=SUM(1,1)')
    expect(workbook.getWorksheet('商品提成明细')!.getCell('I2').value).toBe('业务整箱')
    const composition = workbook.getWorksheet('工资组成')!
    const amounts: Record<string, unknown> = {}
    composition.eachRow((row, index) => {
      if (index > 1 && row.getCell(2).value === 'A')
        amounts[String(row.getCell(4).value)] = row.getCell(7).value
    })
    expect(amounts).toMatchObject({
      底薪: 3000,
      绩效: 1000,
      固定补贴: 750,
      商品提成: 0.3,
      应付工资: 4750.3,
      实际发放: 0,
    })
    const buffer = await workbook.xlsx.writeBuffer()
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(buffer)
    expect(restored.getWorksheet('商品提成明细')!.rowCount).toBe(5)
    const categories = restored.getWorksheet('商品分类汇总')!
    expect(categories.getCell('E1').value).toBe('订单数（笔）')
    expect(categories.getCell('F1').value).toBe('商品提成记录（条）')
    expect(JSON.stringify(categories.getCell('F1').note)).toContain('不是商品件数')
  })
  it('缺失计提金额保留待核对，不能在商品组合计中伪装成零', async () => {
    const row = record('A')
    row.calculation.details[0]!.accrued = null
    const workbook = await buildPayrollWorkbook([row])
    expect(workbook.getWorksheet('商品组汇总')!.getCell('F2').value).toBe('待核定')
    expect(workbook.getWorksheet('商品组汇总')!.getCell('G2').value).toBe(0.3)
  })
  it.each([98, 200])('%i人报表导出的 Excel 保留完整工资、城市和品类，金额与单人导出一致', async (count) => {
    const rows = Array.from({ length: count }, (_, index) => {
      const row = record(`E${String(index).padStart(3, '0')}`)
      const amount = index === 0 ? 559.1 : index === 1 ? 0 : index === 2 ? null : index + 0.3
      row.calculation.commission = amount
      row.calculation.grossPay = row.calculation.netPay =
        amount == null ? null : Math.round((4750 + amount) * 100) / 100
      row.calculation.details[0]!.accrued = row.calculation.details[0]!.released = amount
      row.calculation.details[1]!.accrued = row.calculation.details[1]!.released = 0
      row.calculation.issues = amount == null ? ['SO1：提成标准未配置'] : []
      return row
    })
    const reports = rows.map((row, index) => {
      const report = performanceFor(row)
      const cityCode = index % 2 === 0 ? 'NB' : 'JH'
      const cityName = cityCode === 'NB' ? '宁波市' : '金华市'
      const category = {
        code: 'NOODLES', name: '方便面', salesAmount: 100, collectionAmount: 80,
        commission: row.calculation.commission,
      }
      return {
        ...report,
        ...category,
        categories: [category],
        cityBreakdown: [{ cityCode, cityName, ...category, categories: [category] }],
      }
    })
    const { records, facts } = matchPayrollReport(
      { records: [...rows].reverse(), facts: [...reports].reverse() },
      '2026-09',
      rows,
    )
    const workbook = await buildPayrollWorkbook(records, facts)
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    const overview = restored.getWorksheet('薪酬概览')!
    expect(overview.rowCount).toBe(count + 1)
    expect(overview.getColumn('B').values?.slice(2)).toEqual(rows.map((row) => row.employeeCode))
    expect(restored.getWorksheet('项目业绩汇总')!.rowCount).toBe(count + 3)
    const categories = restored.getWorksheet('品类业绩明细')!
    expect(categories.getColumn('B').values?.slice(2, count + 2)).toEqual(rows.map((row) => row.employeeCode))
    expect(categories.getCell('C21').value).toBe('金华市')
    expect(categories.getCell('C22').value).toBe('宁波市')
    expect(categories.getCell('E22').value).toBe('方便面')
    expect(categories.getCell('F22').value).toBe(100)
    const cities = restored.getWorksheet('城市业绩汇总')!
    expect([cities.getCell('B3').value, cities.getCell('B4').value].sort()).toEqual(['宁波市', '金华市'])
    for (const index of [3, 4]) {
      expect(cities.getCell(`C${index}`).value).toBe(count / 2)
      expect(cities.getCell(`G${index}`).value).toBe(100 * count / 2)
      expect(cities.getCell(`H${index}`).value).toBe(80 * count / 2)
    }
    for (const index of [0, 1, 2, Math.floor(count / 2), count - 1]) {
      const single = await buildPayrollWorkbook([rows[index]!])
      expect(overview.getRow(index + 2).values)
        .toEqual(single.getWorksheet('薪酬概览')!.getRow(2).values)
    }
    expect(overview.getCell('J2').value).toBe(559.1)
    expect(overview.getCell('J3').value).toBe(0)
    expect(overview.getCell('J4').value).toBe('待核定')
    expect(overview.getCell('S4').value).toBe('SO1：提成标准未配置')
    expect(restored.getWorksheet('核对事项')!.getRow(2).values)
      .toEqual([undefined, '2026-09', 'E002', '员工', 'SO1：提成标准未配置'])
    expect(rows[0]!.calculation.commission).toBe(559.1)
    expect(rows[2]!.calculation.commission).toBeNull()
  })
  it('提成为空但快照没有原因时明确标记数据缺口，不把未知原因写成规则未配置', async () => {
    const row = record('A')
    row.calculation.commission = null
    row.calculation.issues = []
    row.calculation.details = []
    const workbook = await buildPayrollWorkbook([row])
    expect(workbook.getWorksheet('薪酬概览')!.getCell('J2').value).toBe('待核定')
    expect(workbook.getWorksheet('薪酬概览')!.getCell('S2').value)
      .toBe('提成金额为空，当前工资单未记录核对原因')
    expect(workbook.getWorksheet('核对事项')!.getCell('D2').value)
      .toBe('提成金额为空，当前工资单未记录核对原因')
  })
  it('城市总导出综合系数，单项无系数不会误报待核定', async () => {
    const row = record('M')
    row.calculation.performance = 2400
    row.calculation.scheme = {
      scheme: {
        id: 'S',
        schemeId: 'S',
        version: 1,
        revision: 1,
        status: 'PUBLISHED',
        definition: {
          ...newPayrollScheme(),
          performanceMode: 'MANAGER',
          manager: { ...newPayrollScheme().manager, calculationMode: 'TIERED' },
        },
        reason: '测试',
        createdBy: 'test',
        publishedBy: 'test',
        updatedTime: '2026-09-01',
        publishedTime: '2026-09-01',
      },
      salaryTier: '',
      achievement: 25386,
      performanceBase: 2000,
      managerCompletion: 1.2693,
      managerCoefficient: 1.2,
      protectedDays: 0,
      assessedDays: 30,
      explanations: [],
      metrics: [
        {
          code: 'PAYMENT',
          name: '回款',
          actual: 25386,
          target: 20000,
          weight: 100,
          completion: 1.2693,
          coefficient: null,
          contribution: 1.2693,
          evidence: '订单服务',
        },
      ],
    }
    const workbook = await buildPayrollWorkbook([row])
    expect(workbook.getWorksheet('城市总绩效汇总')!.getRow(2).values).toEqual([
      undefined,
      '2026-09',
      'M',
      '员工',
      2000,
      1.2693,
      1.2,
      0,
      30,
      2400,
    ])
    expect(workbook.getWorksheet('城市总绩效')!.getRow(2).values).not.toContain('待核定')
    expect(workbook.getWorksheet('每日过程明细')!.getCell('I1').value).toBe('原始扣减（封顶前）（元）')
  })
})
