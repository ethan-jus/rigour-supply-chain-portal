import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import { Workbook } from 'exceljs'
import type { PayrollPerformanceExport, PayrollRecord } from '@/api/core/payroll'
import { appendPayrollPerformance } from '@/utils/payroll-performance-export'
import { clearBusinessDictionariesForTest, seedBusinessDictionaryForTest } from '@/utils/business-dictionary'

beforeEach(() => seedBusinessDictionaryForTest('', 'PRODUCT_UNIT', [{ code: 'SET', name: '套' }, { code: 'BED', name: '床' }]))
afterEach(clearBusinessDictionariesForTest)

const record = {
  id: 'P1',
  revision: 2,
  month: '2026-10',
  employeeCode: 'E1',
  employeeName: '测试销售',
  departmentId: 35,
  departmentName: '宁波市',
  calculation: {},
} as PayrollRecord
const employeeReport = (): PayrollPerformanceExport => ({
  payrollId: 'P1',
  payrollRevision: 2,
  month: '2026-10',
  employeeCode: 'E1',
  employeeName: '测试销售',
  cityName: '北京',
  categories: [
    { code: 'NOODLES', name: '方便面', salesAmount: 200, collectionAmount: 90, commission: null },
    { code: 'ACCESSORIES', name: '台球周边', salesAmount: 0, collectionAmount: 0, commission: 0 },
    { code: 'CLOTH', name: '台呢', salesAmount: 300, collectionAmount: 410, commission: 15 },
    { code: 'OTHER', name: '其他品类', salesAmount: 0, collectionAmount: 0, commission: 0 },
  ],
  clothSales: [
    {
      code: 'A300_A500',
      name: 'A300/A500B',
      salesAmount: 300,
      quantities: [
        { unitCode: 'SET', quantity: 2 },
        { unitCode: 'BED', quantity: 1 },
      ],
    },
    { code: 'A600_A800', name: 'A600/A700/A800', salesAmount: 0, quantities: [] },
    { code: 'SNOOKER', name: '澳洋斯诺克', salesAmount: 0, quantities: [] },
  ],
  salesAmount: 500,
  collectionAmount: 500,
  refundAmount: 0,
  collectionTarget: 1000,
  salesTarget: 2000,
  commission: null,
  issues: ['提成待核对，详见核对事项'],
  cityCode: 'C1',
  role: 'SALES',
  entryDate: '2026-09-29',
  leaveDate: null,
  summary: {
    expectedDays: 22,
    actualDays: 21,
    expectedCheckins: 140,
    actualCheckins: 137,
    expectedVisits: 60,
    actualVisits: 58,
    processDeduction: 120,
    collectionDeduction: 35,
  },
  metrics: [],
  collectionTargetBasis: '入职第二个自然月，按规则考核',
})

function report(overrides: Partial<PayrollPerformanceExport> = {}): PayrollPerformanceExport {
  const row = { ...employeeReport(), ...overrides }
  return {
    ...row,
    cityBreakdown: [
      {
        cityCode: row.cityCode,
        cityName: row.cityName,
        categories: row.categories,
        salesAmount: row.salesAmount,
        collectionAmount: row.collectionAmount,
        commission: row.commission,
      },
    ],
  }
}

describe('项目业绩汇总主表', () => {
  it('备注优先列出待核定订单、SKU、回款和原因，已算台呢不冒充总提成', async () => {
    const book = new Workbook()
    const pending = (index: number) => ({
      sourceLineId: String(index),
      orderNo: `TEST-${index}`,
      productName: index === 1 ? '智能鹰眼系统（租赁）' : '智能鹰眼系统',
      released: null,
      trace: {
        collectionAmount: index === 1 ? 8000 : 9000,
        diagnostic: { issueCode: 'PRODUCT_STANDARD_UNCONFIGURED', skuCode: `SKU${index}` },
      },
    })
    const saved = {
      ...record,
      calculation: {
        commission: null,
        details: [{ productName: '台呢', released: 150 }, pending(1), pending(2)],
      },
    } as PayrollRecord
    appendPayrollPerformance(book, [saved], [report()])
    const restored = new Workbook()
    await restored.xlsx.load(await book.xlsx.writeBuffer())
    const page = restored.getWorksheet('项目业绩汇总')!
    const notes = page.getCell('AE4').text
    expect(notes).toContain('总提成待核定（2 条），已计算 150.00 元')
    expect(notes).toContain('TEST-1 智能鹰眼系统（租赁）（SKU1），回款 8,000.00 元，商品提成标准未配置')
    expect(notes).toContain('TEST-2 智能鹰眼系统（SKU2），回款 9,000.00 元，商品提成标准未配置')
    expect(notes).not.toContain('详见核对事项')
    expect(notes).toContain('入职 2026-09-29')
    expect(page.getCell('AD4').value).toBe('-')
    expect(page.getRow(4).height).toBeGreaterThan(48)
    expect(page.getCell('AE4').alignment.wrapText).toBe(true)
  })

  it('旧快照回退到商品明细原始原因，较多异常保留定位入口', () => {
    const saved = {
      ...record,
      calculation: {
        commission: null,
        details: Array.from({ length: 7 }, (_, i) => ({
          orderNo: `SO${i}`,
          productName: '旧商品',
          message: `SO${i} / 旧商品：提成标准未配置`,
          released: null,
        })),
      },
    } as PayrollRecord
    const book = new Workbook()
    appendPayrollPerformance(book, [saved], [report()])
    const notes = book.worksheets[0]!.getCell('AE4').text
    expect(notes).toContain('SO0 旧商品，提成标准未配置')
    expect(notes).toContain('另有 3 条，详见「商品提成明细」')
    expect(notes).not.toContain('已计算 0')
  })

  it.each(['READY', 'REVIEW', 'CONFIRMED', 'PAID'])('旧口径仅提示未确认快照 %s', (statusCode) => {
    const book = new Workbook()
    const saved = {
      ...record,
      statusCode,
      calculation: {
        details: [{
          recipientRoleCode: 'SALES',
          orderNo: 'SO-1',
          productName: '方便面',
          released: null,
          trace: { diagnostic: { issueCode: 'ORDER_BEFORE_HIRE', closingPayerCode: 'E1' } },
        }],
      },
    } as PayrollRecord
    appendPayrollPerformance(book, [saved], [report()])
    const note = book.worksheets[0]!.getCell('AE4').text
    expect(note.includes('按结清回款人重新核算')).toBe(['READY', 'REVIEW'].includes(statusCode))
    expect(note).toContain('订单早于原销售入职')
  })

  it('同一商品的多种受益角色只列一次回款，缺少商品行时列出订单异常', () => {
    const saved = {
      ...record,
      statusCode: 'REVIEW',
      calculation: {
        details: ['SALES', 'CITY_MANAGER'].map((recipientRoleCode) => ({
          recipientRoleCode, orderNo: 'SO-1', sourceLineId: 'line', productName: '设备', released: null,
          trace: { collectionAmount: 8000, diagnostic: {
            closingPayerCode: 'E1', departmentSource: 'CLOSING_PAYER_ASSIGNMENT',
            issueCode: 'PRODUCT_STANDARD_UNCONFIGURED',
          } },
        })),
      },
    } as PayrollRecord
    const book = new Workbook()
    appendPayrollPerformance(book, [saved], [report()])
    const note = book.worksheets[0]!.getCell('AE4').text
    expect(note).toContain('[城市总提成]')
    expect(note).toContain('[销售提成]')
    expect(note.match(/8,000.00/g)).toHaveLength(1)
    expect(note).not.toContain('旧口径')
    const mixed = new Workbook()
    saved.calculation.issues = ['SO-3：整单付清商品明细缺失或重复，无法计提']
    appendPayrollPerformance(mixed, [saved], [report()])
    expect(mixed.worksheets[0]!.getCell('AE4').text).toContain('SO-3：整单付清商品明细缺失或重复')
    const other = new Workbook()
    saved.calculation.details = []
    saved.calculation.issues.push('SO-4：订单日期或原销售归属缺失，无法匹配提成规则')
    appendPayrollPerformance(other, [saved], [report()])
    expect(other.worksheets[0]!.getCell('AE4').text).toContain('SO-3：整单付清商品明细缺失或重复')
    expect(other.worksheets[0]!.getCell('AE4').text).toContain('按结清回款人重新核算')
  })

  it('同一订单同一规格拆成两行时保留两行回款', () => {
    const saved = {
      ...record,
      calculation: {
        details: ['L1', 'L2'].map((sourceLineId) => ({
          sourceLineId, orderNo: 'SO-1', productName: '设备', released: null,
          trace: { collectionAmount: 8000, diagnostic: { issueCode: 'PRODUCT_STANDARD_UNCONFIGURED' } },
        })),
      },
    } as PayrollRecord
    const book = new Workbook()
    appendPayrollPerformance(book, [saved], [report()])
    expect(book.worksheets[0]!.getCell('AE4').text.match(/8,000.00/g)).toHaveLength(2)
  })

  it('匹配业务截图的分组表头，每人一行，品类销售与到账分别取数', async () => {
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [report()])
    const page = book.worksheets[0]!
    expect(page.name).toBe('项目业绩汇总')
    expect(page.getCell('A1').value).toBe('202610供应链项目业绩汇总表')
    expect(page.getCell('N2').master.address).toBe('L2')
    expect(page.getCell('W2').master.address).toBe('R2')
    expect(page.getCell('A3').master.address).toBe('A2')
    expect(page.getCell('B2').value).toBe('薪酬费用归属')
    expect(page.getCell('J2').value).toBe('过程绩效扣款')
    expect(page.getCell('K2').value).toBe('回款绩效扣款')
    expect(page.getCell('R3').value).toBe('A300/500B\n结清数量（按单位）')
    expect(page.getCell('S3').value).toBe('A600/700/800\n结清数量（按单位）')
    expect(page.getCell('T3').value).toBe('澳洋斯诺克\n结清数量（按单位）')
    expect(page.getCell('D4').value).toBe(22)
    expect(page.getCell('E4').value).toBe(21)
    expect(page.getCell('J4').value).toBe(120)
    expect(page.getCell('K4').value).toBe(35)
    expect(page.getCell('L4').value).toBe(200)
    expect(page.getCell('M4').value).toBe(90)
    expect(page.getCell('R4').value).toBe('2 套 / 1 床')
    expect(page.getCell('U4').value).toBe(300)
    expect(page.getCell('V4').value).toBe(410)
    expect(page.getCell('Y4').value).toBe(500)
    expect(page.getCell('AB4').value).toBe(500)
    expect(page.getCell('Z4').value).toEqual({ formula: 'Y4/X4', result: 0.5 })
    expect(page.getCell('AC4').value).toEqual({ formula: 'AB4/AA4', result: 0.25 })
    expect(page.getCell('N4').value).toBe('-')
    expect(page.getCell('Q4').value).toBe(0)
    expect(page.getCell('AD4').value).toBe('-')
    expect(page.getCell('AE4').value).toContain('提成待核对')
    expect(page.getRow(2).values.toString()).not.toContain('建联门店')
    expect(page.getRow(2).values.toString()).not.toContain('有效门店')
    expect(page.views[0]).toEqual(expect.objectContaining({ xSplit: 3, ySplit: 3 }))
    const restored = new Workbook()
    await restored.xlsx.load(await book.xlsx.writeBuffer())
    expect(restored.worksheets[0]!.getCell('Y3').fill).toEqual(
      expect.objectContaining({ fgColor: { argb: 'FFF8CBAD' } }),
    )
    expect(restored.worksheets[0]!.autoFilter).toBe('A3:AE4')
    expect(restored.worksheets[0]!.getCell('Z4').numFmt).toBe('0.00%')
    expect(restored.worksheets[0]!.getCell('J4').value).toBe(120)
    expect(restored.worksheets[0]!.getCell('K4').value).toBe(35)
    expect(restored.worksheets[0]!.getCell('M3').value).toBe('结清回款额')
    expect(restored.worksheets[0]!.getCell('Y3').value).toBe('整单结清业绩')
    const notes = restored.getWorksheet('品类业绩明细')!.getSheetValues().flat().join(' ')
    expect(notes).toContain('按订单结清时间（北京时间）确定')
    expect(notes).toContain('销售额单独列示，按业绩所属月份计入订单原销售名下')
    expect(notes).toContain('即使工资已锁定，销售列也查询当前订单的结清业绩')
    expect(notes).toContain('个人提成、回款和订单相关绩效按业绩所属月份核算')
    expect(notes).toContain('全部归首次整单结清时的最后一位有效回款人，前序回款人不分摊')
    expect(notes).not.toContain('按已核销贡献分摊')
    expect(notes).toContain('已确认、已发放工资的回款沿用原核算快照')
    expect(notes).toContain('本表销售额、回款额列示个人金额')
    expect(notes).toContain('城市总和见习城市总的管辖指标见“业绩指标依据”')
    expect(notes).not.toContain('按下单月')
  })

  it('同单原销售单列销售额，前序回款人不计业绩，结清回款人取得整单回款和个人提成', async () => {
    const seller = { ...record, employeeName: '订单销售' }
    const payer = { ...record, id: 'P2', employeeCode: 'E2', employeeName: '结清回款人' }
    const earlier = { ...record, id: 'P3', employeeCode: 'E3', employeeName: '前序回款人' }
    const noodle = { code: 'NOODLES', name: '方便面' }
    const book = new Workbook()
    appendPayrollPerformance(book, [seller, payer, earlier], [report({
      employeeName: seller.employeeName, salesAmount: 936, collectionAmount: 0, commission: 0,
      categories: [{ ...noodle, salesAmount: 936, collectionAmount: 0, commission: 0 }],
    }), report({
      payrollId: payer.id, employeeCode: payer.employeeCode, employeeName: payer.employeeName,
      salesAmount: 0, collectionAmount: 936, commission: 37.44,
      categories: [{ ...noodle, salesAmount: 0, collectionAmount: 936, commission: 37.44 }],
    }), report({
      payrollId: earlier.id, employeeCode: earlier.employeeCode, employeeName: earlier.employeeName,
      salesAmount: 0, collectionAmount: 0, commission: 0,
      categories: [{ ...noodle, salesAmount: 0, collectionAmount: 0, commission: 0 }],
    })])
    const restored = new Workbook()
    await restored.xlsx.load(await book.xlsx.writeBuffer())
    const data = restored.getWorksheet('项目业绩汇总')!
    const values = new Map([4, 5, 6].map((row) => [data.getCell(`C${row}`).value,
      ['L', 'M', 'N', 'Y'].map((column) => data.getCell(`${column}${row}`).value)]))
    expect(values.get(seller.employeeName)).toEqual([936, 0, 0, 0])
    expect(values.get(earlier.employeeName)).toEqual([0, 0, 0, 0])
    expect(values.get(payer.employeeName)).toEqual([0, 936, 37.44, 936])
  })
  it('两种扣款独立展示，区分旧快照缺值和实际零元', () => {
    const legacy = report()
    delete legacy.summary!.collectionDeduction
    legacy.summary!.processDeduction = 0
    const second = report({ payrollId: 'P2', employeeCode: 'E2' })
    second.summary!.processDeduction = null
    second.summary!.collectionDeduction = 0
    const book = new Workbook()
    appendPayrollPerformance(
      book,
      [record, { ...record, id: 'P2', employeeCode: 'E2' }],
      [legacy, second],
    )
    const page = book.getWorksheet('项目业绩汇总')!
    expect(page.getCell('J4').value).toBe(0)
    expect(page.getCell('K4').value).toBe('-')
    expect(page.getCell('J5').value).toBe('-')
    expect(page.getCell('K5').value).toBe(0)
  })
  it('缺少或零指标不算完成率，同名档案保留员工编号防止合并', () => {
    const first = { ...report(), collectionTarget: null, salesTarget: 0 }
    const second = { ...report(), payrollId: 'P2', employeeCode: 'E2' }
    const book = new Workbook()
    appendPayrollPerformance(
      book,
      [record, { ...record, id: 'P2', employeeCode: 'E2' }],
      [first, second],
    )
    const page = book.worksheets[0]!
    expect(page.getCell('X4').value).toBe('-')
    expect(page.getCell('Z4').value).toBe('-')
    expect(page.getCell('AC4').value).toBe('-')
    expect(page.getCell('AE4').value).toContain('员工编号 E1')
    expect(page.getCell('AE5').value).toContain('员工编号 E2')
  })
  it('指标依据将员工实际和目标只列一次，城市实际独立列出且不分摊目标', async () => {
    const data = report({
      cityName: '工资旧城市',
      metrics: [
        { code: 'SALES_AMOUNT', name: '销售总额', actual: 500, target: 2000, weight: null, evidence: '订单汇总' },
        { code: 'FULLY_PAID_RECEIPT_BASIS', name: '整单付清业绩', actual: 400, target: 1000, weight: null, evidence: '工资快照' },
      ],
    })
    data.cityBreakdown = [
      { cityCode: 'JH', cityName: '金华市', categories: [], salesAmount: 200, collectionAmount: 310, commission: 0 },
      { cityCode: 'NB', cityName: '宁波市', categories: [], salesAmount: 300, collectionAmount: 190, commission: 0 },
      { cityCode: null, cityName: null, categories: [], salesAmount: 0, collectionAmount: null, commission: null },
    ]
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [data])
    const restored = new Workbook()
    await restored.xlsx.load(await book.xlsx.writeBuffer())
    const evidence = restored.getWorksheet('业绩指标依据')!
    const values = (r: number) => ['B', 'E', 'F', 'G', 'H', 'I', 'J'].map((c) => evidence.getCell(`${c}${r}`).value)
    expect(values(2)).toEqual(['-', '销售总额', '员工月度汇总', 500, '-', 2000, '-'])
    expect(values(3)).toEqual(['-', '整单付清业绩', '员工月度汇总', 400, '-', 1000, '-'])
    expect(values(4)).toEqual(['金华市', '销售总额', '订单城市明细', '-', 200, '-', '-'])
    expect(values(5)).toEqual(['金华市', '整单结清业绩', '订单城市明细', '-', 310, '-', '-'])
    expect(values(6)).toEqual(['宁波市', '销售总额', '订单城市明细', '-', 300, '-', '-'])
    expect(values(7)).toEqual(['宁波市', '整单结清业绩', '订单城市明细', '-', 190, '-', '-'])
    expect(values(8)).toEqual(['城市待核对', '销售总额', '订单城市明细', '-', 0, '-', '-'])
    expect(values(9)).toEqual(['城市待核对', '整单结清业绩', '订单城市明细', '-', '-', '-', '-'])
    expect(evidence.getCell('K3').value).toBe('工资快照')
    expect(evidence.getCell('K4').value).toContain('业绩所属月份')
    expect(evidence.getCell('K5').value).toContain('业绩所属月份')
    expect(evidence.autoFilter).toBe('A1:K9')
  })
  it.each(['CITY_MANAGER', 'TRAINEE_MANAGER', 'TRAINEE_CITY_MANAGER'])('%s 保留管辖汇总与核定依据，不以个人订单充当管辖业绩', (role) => {
    const data = report({
      role,
      metrics: [
        { code: 'SALES_AMOUNT', name: '销售总额', actual: 120_000, target: 150_000, weight: 60, evidence: '两地管辖任期汇总' },
      ],
    })
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [data])
    const evidence = book.getWorksheet('业绩指标依据')!
    expect(evidence.rowCount).toBe(2)
    expect(['B', 'F', 'G', 'H', 'I', 'J', 'K'].map((c) => evidence.getCell(`${c}2`).value))
      .toEqual(['-', '管辖范围汇总', 120_000, '-', 150_000, 60, '两地管辖任期汇总'])
  })
  it('不能扩大勾选人员范围，也不能混合不同版本工资或重复行', () => {
    for (const rows of [
      [],
      [report(), report()],
      [{ ...report(), employeeCode: 'OTHER' }],
      [{ ...report(), payrollRevision: 3 }],
    ])
      expect(() => appendPayrollPerformance(new Workbook(), [record], rows)).toThrow(
        '业绩来源与所选工资单不一致',
      )
  })
  it('城市合计保留待核定空值，数量列不能回退成销售额', () => {
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [report()])
    expect(book.getWorksheet('城市业绩汇总')!.getCell('G3').value).toBe(500)
    expect(book.getWorksheet('城市业绩汇总')!.getCell('I3').value).toBe('-')
    const missing = report()
    delete (missing.clothSales[0] as Partial<PayrollPerformanceExport['clothSales'][number]>).quantities
    expect(() => appendPayrollPerformance(new Workbook(), [record], [missing])).toThrow('按单位结清数量')
  })
  it('待核回款不以零金额或零完成率导出', () => {
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [report({ collectionAmount: null })])
    expect(book.worksheets[0]!.getCell('Y4').value).toBe('-')
    expect(book.worksheets[0]!.getCell('Z4').value).toBe('-')
    const city = book.getWorksheet('城市业绩汇总')!
    expect(city.getCell('H3').value).toBe('-')
    expect(city.getCell('J3').value).toContain('回款业绩待核')
  })
  it('同一员工的金华和宁波业绩分别汇总，单城人数去重，员工主表保留原总额', async () => {
    const row = report({ cityCode: 'JH', cityName: '金华', commission: 25 })
    const city = (
      cityCode: string,
      cityName: string,
      category: string,
      salesAmount: number,
      collectionAmount: number,
      commission: number,
    ) => ({
      cityCode,
      cityName,
      salesAmount,
      collectionAmount,
      commission,
      categories: row.categories.map(({ code, name }) => ({
        code,
        name,
        salesAmount: code === category ? salesAmount : 0,
        collectionAmount: code === category ? collectionAmount : 0,
        commission: code === category ? commission : 0,
      })),
    })
    row.cityBreakdown = [
      city('JH', '金华', 'NOODLES', 100, 50, 5),
      city('JH', '金华', 'NOODLES', 100, 40, 5),
      city('NB', '宁波', 'CLOTH', 300, 410, 15),
    ]
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [row])
    expect(book.getWorksheet('项目业绩汇总')!.getCell('B4').value).toBe('宁波市')
    expect(book.getWorksheet('项目业绩汇总')!.getCell('AB4').value).toBe(500)
    expect(book.getWorksheet('项目业绩汇总')!.getCell('Y4').value).toBe(500)
    expect(book.getWorksheet('项目业绩汇总')!.getCell('AD4').value).toBe(25)
    const restored = new Workbook()
    await restored.xlsx.load(await book.xlsx.writeBuffer())
    const summary = restored.getWorksheet('城市业绩汇总')!
    expect(summary.rowCount).toBe(4)
    expect(summary.getRow(3).values).toEqual([
      , 1, '金华', 1, 200, 0, 0, 200, 90, 10, '仅限本次导出人员',
    ])
    expect(summary.getRow(4).values).toEqual([
      , 2, '宁波', 1, 0, 0, 300, 300, 410, 15, '仅限本次导出人员',
    ])
  })
  it('旧接口和缺少可核实城市编码时保留金额并提示待核对', () => {
    const legacy = { ...report(), payrollId: 'P1', cityName: '金华' }
    delete legacy.cityBreakdown
    const unknown = report({ payrollId: 'P2', employeeCode: 'E2' })
    unknown.cityBreakdown = [
      {
        cityCode: null,
        cityName: '宁波',
        categories: unknown.categories,
        salesAmount: 500,
        collectionAmount: null,
        commission: 12,
      },
    ]
    const book = new Workbook()
    appendPayrollPerformance(
      book,
      [record, { ...record, id: 'P2', employeeCode: 'E2' }],
      [legacy, unknown],
    )
    const summary = book.getWorksheet('城市业绩汇总')!
    expect(summary.rowCount).toBe(3)
    expect(summary.getCell('B3').value).toBe('城市待核对')
    expect(summary.getCell('C3').value).toBe(2)
    expect(summary.getCell('G3').value).toBe(1000)
    expect(summary.getCell('H3').value).toBe('-')
    expect(summary.getCell('I3').value).toBe('-')
    expect(summary.getCell('J3').value).toContain('有业绩未提供分城市明细')
    expect(summary.getCell('J3').value).toContain('部分金额的城市归属待核')
  })
  it('明确没有分城市业绩时不生成待核行', () => {
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [{ ...report(), cityBreakdown: [] }])
    expect(book.getWorksheet('城市业绩汇总')!.rowCount).toBe(2)
  })
  it('单位名称和新增单位从当前字典读取，不依赖床/套映射', () => {
    seedBusinessDictionaryForTest('', 'PRODUCT_UNIT', [{ code: 'SET', name: '业务套装' }, { code: 'BED', name: '整床' }, { code: 'ROLL', name: '卷' }])
    const data = report()
    data.clothSales[0]!.quantities.push({ unitCode: 'ROLL', quantity: 3 })
    const book = new Workbook()
    appendPayrollPerformance(book, [record], [data])
    expect(book.worksheets[0]!.getCell('R4').value).toBe('2 业务套装 / 1 整床 / 3 卷')
  })
})
