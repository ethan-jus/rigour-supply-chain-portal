import { beforeEach, afterEach, describe, expect, it } from 'vitest'
import type { PayrollRecord, PayrollCommissionReview } from '@/api/core/payroll'
import { buildCommissionReviewWorkbook } from '@/utils/payroll-commission-review-export'
import { clearBusinessDictionariesForTest, seedBusinessDictionaryForTest } from '@/utils/business-dictionary'

beforeEach(() => seedBusinessDictionaryForTest('', 'PRODUCT_UNIT', [{ code: 'SET', name: '套' }]))
afterEach(clearBusinessDictionariesForTest)

describe('历史提成只读试算导出', () => {
  const saved = { id: 'P', revision: 1, month: '2026-10', employeeCode: 'E', statusCode: 'REVIEW', calculation: { sourceFingerprint: 'saved' } } as PayrollRecord
  const review: PayrollCommissionReview = { payrollId: 'P', payrollRevision: 1, month: '2026-10', employeeCode: 'E', employeeName: '测试销售', sourceFingerprint: 'saved', savedCommission: null, previewCommission: 40, difference: null, resolvedSubtotal: 40, lines: [], issues: [] }
  it('原提成未核定不按零生成差额，已匹配小计与完整提成分开', async () => {
    const book = await buildCommissionReviewWorkbook([saved], [review])
    const sheet = book.worksheets[0]!
    expect(sheet.getCell('E2').value).toBe('-')
    expect(sheet.getCell('F2').value).toBe(40)
    expect(sheet.getCell('F1').note).toContain('前序回款人不分摊')
    expect(sheet.getCell('F1').note).toContain('只读试算不会改写已确认或已发放的工资')
    expect(sheet.getCell('G2').value).toBe('-')
    expect(sheet.getCell('I2').value).toContain('未保存工资')
    expect(book.getWorksheet('逐订单商品差异')!.columnCount).toBe(13)
    expect(book.worksheets).toHaveLength(2)
    const pending = await buildCommissionReviewWorkbook([saved], [{ ...review, previewCommission: null, issues: ['鹰眼缺标准'] }])
    expect(pending.worksheets[0]!.getCell('F2').value).toBe('-')
    expect(pending.worksheets[0]!.getCell('H2').value).toBe(40)
  })
  it('必须与所选工资的人员、版本、来源指纹完全一致', async () => {
    for (const bad of [{ ...review, sourceFingerprint: 'changed' }, { ...review, payrollRevision: 2 }, { ...review, employeeCode: 'OTHER' }])
      await expect(buildCommissionReviewWorkbook([saved], [bad])).rejects.toThrow('不一致')
    await expect(buildCommissionReviewWorkbook([saved], [review, review])).rejects.toThrow('不一致')
  })
  it('逐笔回读 319 笔试算依据，保留未核定金额和无商品行的订单问题', async () => {
    const lines: PayrollCommissionReview['lines'] = Array.from({ length: 318 }, (_, index) => {
      const pending = index < 69
      return {
        sourceLineId: `LINE-${index + 1}`,
        recipientRole: 'SALES',
        orderNo: `ORDER-${index + 1}`,
        productName: '商品',
        unitCode: 'SET',
        quantity: 1,
        savedAmount: index === 0 ? null : 3.12,
        previewAmount: pending ? null : 6.24,
        ruleName: pending ? null : '方便面',
        basis: pending ? '该商品缺少提成标准' : '按付清日期的有效版本计提',
        diagnostic: {
          originalSellerCode: 'SELLER',
          recipientEmployeeCode: 'E',
          closingPayerCode: 'E',
          departmentId: 81,
          departmentSource: 'ORDER_DEPARTMENT_AFTER_DEPARTURE',
          orderDate: '2026-09-01',
          fullyPaidDate: '2026-10-15',
          ruleDate: '2026-10-15',
          ruleVersionId: 'VERSION-3',
          ruleVersion: 3,
          ruleCode: 'RULE-NOV',
          skuCode: `SKU-${index + 1}`,
          issueCode: pending ? 'PRODUCT_STANDARD_UNCONFIGURED' : null,
          orderAtUtc: index === 0 ? '2026-08-31T16:00:00.123456' : null,
        },
      }
    })
    const workbook = await buildCommissionReviewWorkbook([saved], [{
      ...review,
      previewCommission: null,
      resolvedSubtotal: 1553.76,
      lines,
      orderIssues: [{
        orderNo: 'ORDER-319',
        diagnostic: {
          recipientEmployeeCode: 'E',
          issueCode: 'ORDER_BEFORE_HIRE',
          orderAtUtc: '2026-09-02T15:30:00',
        },
        basis: '下单时间早于原销售入职',
      }],
    }])
    const { Workbook } = await import('exceljs')
    const restored = new Workbook()
    await restored.xlsx.load(await workbook.xlsx.writeBuffer())
    const detail = restored.getWorksheet('逐订单商品差异')!
    const orderIssues = restored.getWorksheet('订单级待核对')!
    expect(detail.rowCount).toBe(319)
    expect(orderIssues.rowCount).toBe(2)
    expect(detail.getCell('AA1').value).toBe('下单时间（北京时间）')
    expect(detail.getCell('AB1').value).toBe('业绩所属月份')
    expect(detail.getCell('AB2').value).toBe('2026-10')
    expect(orderIssues.getCell('T2').value).toBe('—')
    for (const [index, line] of lines.entries()) {
      const row = detail.getRow(index + 2)
      expect(row.getCell(6).value).toBe(line.orderNo)
      expect(row.getCell(10).value).toBe(line.savedAmount ?? '-')
      expect(row.getCell(11).value).toBe(line.previewAmount ?? '-')
      expect(row.getCell(13).value).toBe(line.basis)
      expect(row.getCell(14).value).toBe('SELLER')
      expect(row.getCell(15).value).toBe('E')
      expect(row.getCell(17).value).toBe('81')
      expect(row.getCell(18).value).toContain('沿用下单部门')
      expect(row.getCell(21).value).toBe(line.diagnostic!.ruleDate)
      expect(row.getCell(22).value).toBe('v3')
      expect(row.getCell(23).value).toBe('VERSION-3')
      expect(row.getCell(24).value).toBe('RULE-NOV')
      expect(row.getCell(25).value).toBe(line.diagnostic!.skuCode)
      expect(row.getCell(26).value).toBe(index < 69
        ? '商品提成标准未配置（PRODUCT_STANDARD_UNCONFIGURED）'
        : '-')
      expect(row.getCell(27).value).toBe(index === 0 ? '2026-09-01 00:00:00.123456' : '-')
    }
    expect(orderIssues.getCell('D2').value).toBe('ORDER-319')
    expect(orderIssues.getCell('Q2').value).toBe('订单早于原销售入职（ORDER_BEFORE_HIRE）')
    expect(orderIssues.getCell('R2').value).toBe('下单时间早于原销售入职')
    expect(orderIssues.getCell('S2').value).toBe('2026-09-02 23:30:00')
    expect(restored.getWorksheet('提成试算差异')!.getCell('I2').value).toBe('仍需核定')
  })
})
