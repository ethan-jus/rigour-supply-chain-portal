import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { computed, defineComponent, h, inject, provide, type Ref } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'
import { toast } from '@/utils/feedback'
import FeedbackHost from '@/components/FeedbackHost.vue'
beforeEach(() => {
  const host = mount(FeedbackHost)
  return () => host.unmount()
})
import PayrollView from '@/views/supply-chain/hr/PayrollView.vue'
import * as api from '@/api/core/payroll'
import type { PayrollInput, PayrollRecord } from '@/api/core/payroll'
import { loadBusinessDictionaries } from '@/utils/business-dictionary'
import { getPayrollSchemeFacts } from '@/api/core/payroll-scheme'
import { newPayrollScheme } from '@/utils/payroll-scheme'
import { getPayrollRuleReviews } from '@/api/core/payroll-scheme/components'
import type { PayrollSchemeFactsView } from '@/api/core/payroll-scheme/models/PayrollSchemeFactsView'
import { exportPayrollRecords } from '@/utils/payroll-detail-export'
import { exportCommissionReviewWorkbook } from '@/utils/payroll-commission-review-export'
import { ApiError } from '@/api/core/error'
import { previousPayrollMonth } from '@/utils/payroll-workflow'

vi.mock('@/utils/payroll-commission-review-export', () => ({ exportCommissionReviewWorkbook: vi.fn().mockResolvedValue(undefined) }))

vi.mock('@/utils/payroll-detail-export', () => ({
  exportPayrollRecords: vi.fn().mockResolvedValue(undefined),
  exportPayrollDetails: vi.fn().mockResolvedValue(undefined),
}))

const routeGuards = vi.hoisted(() => ({
  leave: [] as Array<() => Promise<boolean>>,
  update: [] as Array<() => Promise<boolean>>,
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  onBeforeRouteLeave: (guard: () => Promise<boolean>) => routeGuards.leave.push(guard),
  onBeforeRouteUpdate: (guard: () => Promise<boolean>) => routeGuards.update.push(guard),
}))
// Element Plus 的声明把实际确认动作与 prompt 输入结果定义为交集。
const confirmed = 'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>

vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: () => true }),
}))
vi.mock('@/api/core/payroll', () => ({
  getPayroll: vi.fn(),
  getPayrollWorkspace: vi.fn(),
  getPayrollSummary: vi.fn(),
  getPayrollDepartments: vi.fn(),
  getPayrollHistory: vi.fn(),
  getPayrollDetail: vi.fn(),
  getPayrollInput: vi.fn(),
  savePayrollDetermination: vi.fn(),
  calculatePayroll: vi.fn(),
  exportPayroll: vi.fn(),
  getPayrollExportSelection: vi.fn(),
  exportPayrollReport: vi.fn().mockResolvedValue({ records: [], facts: [] }),
  exportPayrollCommissionReport: vi.fn().mockResolvedValue({ records: [], facts: [] }),
  cancelPayrollCorrection: vi.fn(),
}))
vi.mock('@/api/core/payroll-scheme', () => ({
  getPayrollSchemeFacts: vi
    .fn()
    .mockResolvedValue({ revision: 0, performanceBase: null, metrics: [], reason: '' }),
}))
vi.mock('@/api/core/payroll-scheme/components', () => ({
  getPayrollRuleReviews: vi.fn().mockResolvedValue([]),
  resolvePayrollRuleReview: vi.fn(),
}))
vi.mock('@/utils/business-dictionary', () => ({
  loadBusinessDictionaries: vi.fn().mockResolvedValue(undefined),
  businessDictionaryLabel: (_module: string, _code: string, value: string) => value,
  businessDictionaryItemName: () => undefined,
  businessDictionaryOptions: () => [],
}))
let wrapper: VueWrapper
let row: PayrollRecord
let currentInput: PayrollInput
const button = (name: string) => wrapper.findAll('button').find((b) => b.text() === name)!
const exportMonth = previousPayrollMonth()
const abortSignal = expect.any(AbortSignal)
const Pagination = defineComponent({
  name: 'PayrollPaginationStub',
  emits: ['update:current-page', 'update:page-size'],
  setup: () => () => h('div'),
})
const reference = (record: PayrollRecord) => ({
  payrollId: record.id,
  payrollRevision: record.revision,
  month: record.month,
  employeeCode: record.employeeCode,
})
const performance = (record: PayrollRecord) => reference(record) as api.PayrollPerformanceExport
const commissionReview = (record: PayrollRecord) => ({
  ...reference(record),
  sourceFingerprint: record.calculation.sourceFingerprint,
}) as api.PayrollCommissionReview
function mockExportRows(records: PayrollRecord[]) {
  const selected = new Map(records.map((record) => [record.id, record]))
  vi.mocked(api.exportPayroll).mockResolvedValue(records)
  vi.mocked(api.exportPayrollReport).mockImplementation(async (query) => {
    const rows = query.payrollIds?.map((id) => selected.get(id)!) ?? records
    return { records: rows, facts: rows.map(performance) }
  })
  vi.mocked(api.exportPayrollCommissionReport).mockImplementation(async (query) => {
    const rows = query.payrollIds?.map((id) => selected.get(id)!) ?? records
    return { records: rows, facts: rows.map(commissionReview) }
  })
}
// 布局控件在无浏览器尺寸的测试环境中简化；表单、页面操作和状态反馈使用真实组件。
const Table = defineComponent({
  props: ['data'],
  setup(props, { slots, expose }) {
    expose({ clearSelection: () => {} })
    provide(
      'payroll-test-rows',
      computed(() => props.data || []),
    )
    return () => h('div', slots.default?.())
  },
})
const Column = defineComponent({
  setup(_props, { slots }) {
    const rows = inject<Ref<PayrollRecord[]>>('payroll-test-rows')!
    return () =>
      h(
        'div',
        rows.value.map((row) => slots.default?.({ row })),
      )
  },
})
const Dialog = defineComponent({
  props: ['modelValue'],
  setup:
    (props, { slots }) =>
    () =>
      props.modelValue ? h('div', { role: 'dialog' }, [slots.default?.(), slots.footer?.()]) : null,
})
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(api.getPayrollWorkspace).mockRejectedValue(new ApiError({ code: 'NOT_FOUND' }, 404))
  vi.mocked(api.getPayrollExportSelection).mockResolvedValue([])
  vi.mocked(api.exportPayrollReport).mockResolvedValue({ records: [], facts: [] })
  vi.mocked(api.exportPayrollCommissionReport).mockResolvedValue({ records: [], facts: [] })
  routeGuards.leave = []
  routeGuards.update = []
  vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel')
  vi.mocked(getPayrollSchemeFacts).mockResolvedValue({
    revision: 0,
    performanceBase: null,
    metrics: [],
    reason: '',
  })
  vi.mocked(getPayrollRuleReviews).mockResolvedValue([])
  currentInput = {
    revision: 0,
    baseOverride: null,
    performanceOverride: null,
    allowanceOverride: null,
    departmentOverrideId: null,
    deduction: 0,
    reason: '',
  }
  row = {
    id: 'test-payroll',
    month: '2026-09',
    employeeCode: 'TEST-SALES',
    employeeName: '测试销售',
    departmentId: 20,
    departmentName: '测试城市',
    cityName: '测试城市',
    statusCode: 'REVIEW',
    revision: 1,
    updatedTime: '',
    calculation: {
      baseSalary: 4000,
      performance: null,
      commission: 20,
      heldCommission: 0,
      allowance: 750,
      deduction: 0,
      grossPay: null,
      netPay: null,
      issues: ['当月任职部门资料缺失', '绩效规则缺失'],
      details: [],
      rules: [],
      input: { ...currentInput },
      performanceDetail: null,
      sourceFingerprint: 'initial',
    },
  }
  vi.mocked(api.getPayroll).mockImplementation(async () => ({
    total: 1,
    begin: 0,
    step: 20,
    items: [row],
  }))
  vi.mocked(api.getPayrollSummary).mockResolvedValue({
    total: 1,
    completeCount: 0,
    pendingCount: 1,
    grossPay: 0,
    netPay: 0,
    statusCounts: { REVIEW: 1 },
  })
  vi.mocked(api.getPayrollDepartments).mockResolvedValue([
    { id: 1, parentId: null, name: '测试总部', sortOrder: 1 },
    { id: 20, parentId: 1, name: '测试城市', sortOrder: 1 },
  ])
  vi.mocked(api.getPayrollHistory).mockResolvedValue([])
  vi.mocked(api.getPayrollDetail).mockImplementation(async () => row)
  vi.mocked(api.getPayrollInput).mockImplementation(async () => ({ ...currentInput }))
  vi.mocked(api.savePayrollDetermination).mockImplementation(async (_month, _code, value) => {
    currentInput = { ...value.input }
    return { input: currentInput, facts: value.facts && { ...value.facts, revision: 1 } }
  })
  vi.mocked(api.calculatePayroll).mockImplementation(async () => {
    row = {
      ...row,
      statusCode: 'READY',
      revision: 2,
      calculation: {
        ...row.calculation,
        input: currentInput,
        performance: currentInput.performanceOverride,
        grossPay: 4770,
        netPay: 4770,
        issues: [],
        sourceFingerprint: 'determined',
      },
    }
    return [row]
  })
})
afterEach(() => {
  wrapper?.unmount()
  toast.closeAll()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})
async function openList(attachTo?: HTMLElement) {
  wrapper = mount(PayrollView, {
    attachTo,
    global: {
      plugins: [ElementPlus],
      stubs: {
        SupplyPageTitle: true,
        PayrollPreparationPanel: true,
        PayrollSettlementDialog: true,
        PayrollBatchDialog: true,
        ElDropdown: defineComponent({
          setup:
            (_, { slots }) =>
            () =>
              h('div', [slots.default?.(), slots.dropdown?.()]),
        }),
        ElDropdownMenu: defineComponent({
          setup:
            (_, { slots }) =>
            () =>
              h('div', slots.default?.()),
        }),
        ElDropdownItem: defineComponent({
          setup:
            (_, { slots, attrs }) =>
            () =>
              h('button', attrs, slots.default?.()),
        }),
        ElTable: Table,
        ElTableColumn: Column,
        ElPagination: Pagination,
        ElDialog: Dialog,
        ElDrawer: Dialog,
      },
    },
  })
  await flushPromises()
}
async function openDetermination() {
  await openList()
  await button('核定薪酬').trigger('click')
  await flushPromises()
}
describe('工资列表汇总', () => {
  it('薪酬操作记录不直接显示内部操作人标识和ISO时间', async () => {
    vi.mocked(api.getPayrollHistory).mockResolvedValue([
      {
        action: 'CONFIRM',
        actorId: 'SYSTEM',
        reason: '测试',
        occurredTime: '2026-10-19T06:02:28.392666Z',
      },
    ])
    await openList()
    await button('明细').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('操作人：系统同步')
    expect(wrapper.get('.el-timeline-item__timestamp').text()).toBe('2026-10-19 14:02:28')
    expect(wrapper.text()).not.toContain('392666Z')
  })
  it('使用全部筛选结果汇总，不把当前页金额或待核定工资算进合计', async () => {
    vi.mocked(api.getPayrollSummary).mockResolvedValue({
      total: 44,
      completeCount: 41,
      pendingCount: 3,
      grossPay: 123456.78,
      netPay: 120000.12,
      statusCounts: { REVIEW: 3, READY: 40, CONFIRMED: 1 },
    })
    await openList()
    const summary = wrapper.get('.payroll-summary').text().replace(/\s+/g, ' ')
    expect(summary).toContain('44')
    expect(wrapper.get('.summary-complete .summary-value').text().replace(/\s/g, '')).toBe('41人')
    expect(wrapper.get('.summary-pending-card .summary-value').text().replace(/\s/g, '')).toBe(
      '3人',
    )
    expect(summary).toContain('123,456.78')
    expect(summary).toContain('120,000.12')
    expect(wrapper.find('[role="tab"][aria-label="待处理（3）"]').exists()).toBe(true)
    expect(wrapper.find('[role="tab"][aria-label="待确认（40）"]').exists()).toBe(true)
    expect(wrapper.find('[role="tab"][aria-label="待发放（1）"]').exists()).toBe(true)
    expect(
      wrapper.find('button[aria-label="查看汇总口径：合计仅含当前筛选下的完整结果"]').exists(),
    ).toBe(true)
    expect(api.getPayrollSummary).toHaveBeenCalledWith(
      expect.objectContaining({ month: expect.any(String) }),
      abortSignal,
    )
  })
  it('没有完整工资时合计显示空缺，并仅加载薪酬相关字典', async () => {
    await openList()
    const summary = wrapper.get('.payroll-summary').text().replace(/\s+/g, ' ')
    expect(wrapper.get('.summary-complete .summary-value').text().replace(/\s/g, '')).toBe('0人')
    expect(wrapper.get('.summary-pending-card .summary-value').text().replace(/\s/g, '')).toBe(
      '1人',
    )
    expect(summary.match(/-/g)).toHaveLength(2)
    expect(summary).not.toContain('0.00')
    expect(JSON.stringify(vi.mocked(loadBusinessDictionaries).mock.calls)).not.toContain(
      'COST_PREMISES_TYPE',
    )
    expect(loadBusinessDictionaries).toHaveBeenCalled()
  })
  it('列表保留原有工资构成、实际发放及确认限制，详情和操作入口继续可用', async () => {
    row.paymentBlockReason = '当月考勤尚未确认'
    await openList()
    expect(wrapper.find('.payroll-list-header .el-switch').exists()).toBe(false)
    expect(wrapper.findAll('.summary-card')).toHaveLength(5)
    const table = wrapper.get('.table-viewport')
    expect(table.find('[label="应付工资"]').exists()).toBe(true)
    expect(table.find('[label="状态"]').exists()).toBe(true)
    for (const label of [
      '员工编号',
      '底薪',
      '绩效',
      '补贴',
      '提成',
      '补发补扣',
      '其他扣款',
      '应发工资',
      '应付工资',
      '实际发放',
    ])
      expect(table.find(`[label="${label}"]`).exists()).toBe(true)
    expect(table.text()).toContain('当月考勤尚未确认')
    expect(table.text()).toContain('待处理')
    expect(table.text()).toContain('4,000.00')
    expect(table.text()).toContain('750.00')
    await button('明细').trigger('click')
    await flushPromises()
    const checks = wrapper.findAll('.business-detail-fields > div')
    expect(
      checks
        .find((field) => field.find('dt').text() === '确认发放限制')
        ?.find('dd')
        .text(),
    ).toBe('当月考勤尚未确认')
    expect(checks.some((field) => field.find('dt').text() === '实际发放（元）')).toBe(true)
  })
  it('工资绩效明细展示保存的结清回款人、回款单号与整单金额', async () => {
    row.calculation.performanceDetail = {
      processBudget: null,
      processDeduction: null,
      processPay: null,
      collectionBudget: 750,
      collectionTarget: 5000,
      collections: 10000,
      collectionPay: 750,
      total: 750,
      days: [],
      issues: [],
      sources: [{
        sourceId: 'FULL:1',
        orderNo: 'SO-1',
        date: '2026-09-03',
        amount: 10000,
        kind: 'FULLY_PAID',
        settlementPaymentNo: 'RC-2',
        paymentOwnerCode: 'E2',
        paymentOwnerName: '结清人员乙',
      }],
    }
    await openList()
    await button('明细').trigger('click')
    await flushPromises()
    const payer = wrapper.get('[label="回款人"]')
    expect(wrapper.text()).toContain('整单回款归首次整单结清时的最后一位有效回款人')
    expect(payer.text()).toBe('结清人员乙')
    expect(wrapper.get('[label="结清回款单号"]').text()).toBe('RC-2')
    expect(wrapper.get('[label="业绩所属月份"]').text()).toBe('2026-09')
    expect(wrapper.get('[label="金额（元）"]').text()).toContain('10,000.00')
  })
  it('退货结清仅有订单快照也展示业绩所属月份和凭据，区分所列回款单到账日', async () => {
    row.month = '2026-12'
    row.statusCode = 'CONFIRMED'
    row.calculation.settledOrders = [{
      sourceId: 'FULL:1', orderNo: 'SO-1', kind: 'FULLY_PAID', amount: 41,
      date: '2026-12-01', actualCashDate: '2026-09-21', settlementMethod: '退货结清',
      returnNos: 'TH-1', reversalNos: 'FR-1', refundNos: 'FP-1',
    }]
    await openList()
    await button('明细').trigger('click')
    await flushPromises()
    expect(wrapper.get('[label="业绩所属月份"]').text()).toBe('2026-12')
    expect(wrapper.text()).toContain('以下回款人和金额取自已确认的工资快照')
    const cashDate = wrapper.get('[label="所列回款单到账日"]')
    expect(cashDate.attributes('prop')).toBe('actualCashDate')
    expect(Number(cashDate.attributes('min-width'))).toBeGreaterThanOrEqual(160)
    expect(wrapper.get('[label="结清方式"]').text()).toBe('退货结清')
    expect(wrapper.get('[label="关联退货单"]').text()).toBe('TH-1')
    expect(wrapper.get('[label="已核销红冲单"]').text()).toBe('FR-1')
    expect(wrapper.get('[label="关联退款单"]').text()).toBe('FP-1')
  })
  it('汇总接口失败时保留已查询到的工资明细，显示汇总错误，不伪造为零', async () => {
    vi.mocked(api.getPayrollSummary).mockRejectedValueOnce({
      code: 'SERVICE_UNAVAILABLE',
      message: 'service unavailable',
    })
    await openList()
    expect(wrapper.get('.table-viewport').text()).toContain(row.employeeName)
    expect(wrapper.text()).toContain('薪酬汇总暂不可用')
    expect(wrapper.get('.summary-gross').text()).not.toContain('0.00')
    expect(button('核定薪酬').exists()).toBe(true)
  })
  it('列表接口失败时显示明确的加载错误，保留独立取得的汇总，不伪装成没有记录', async () => {
    vi.mocked(api.getPayroll).mockRejectedValueOnce({ code: 'SERVICE_UNAVAILABLE' })
    await openList()
    expect(wrapper.text()).toContain('薪酬列表加载失败')
    expect(wrapper.get('.table-viewport > div').attributes('empty-text')).toBe(
      '薪酬列表暂不可用，请重试',
    )
    expect(wrapper.get('.summary-people .summary-value').text()).toContain('1')
  })
  it('姓名和编号是独立条件，列表、总计、导出保持一致，重置清空两个字段', async () => {
    vi.mocked(api.exportPayrollReport).mockResolvedValue({ records: [], facts: [] })
    await openList(document.body)
    await wrapper.get('input[aria-label="员工姓名"]').setValue(' 测试 ')
    await wrapper.get('input[aria-label="员工编号"]').setValue(' EMP-1 ')
    await button('查询').trigger('click')
    await flushPromises()
    for (const request of [api.getPayroll, api.getPayrollSummary]) {
      expect(request).toHaveBeenLastCalledWith(
        expect.objectContaining({ employeeName: '测试', employeeCode: 'EMP-1' }),
        abortSignal,
      )
      expect(vi.mocked(request).mock.calls.at(-1)?.[0]).not.toHaveProperty('keyword')
    }
    await button('导出').trigger('click')
    await flushPromises()
    expect(api.exportPayrollReport).toHaveBeenLastCalledWith(
      expect.objectContaining({ employeeName: '测试', employeeCode: 'EMP-1' }),
      abortSignal,
    )
    await button('重置').trigger('click')
    await flushPromises()
    expect(api.getPayroll).toHaveBeenLastCalledWith(
      expect.objectContaining({ employeeName: undefined, employeeCode: undefined }),
      abortSignal,
    )
  })
  it('勾选一人后顶部导出一次请求且只包含该工资单', async () => {
    row.month = exportMonth
    row.employeeName = '李怀伦'
    row.statusCode = 'READY'
    row.calculation = { ...row.calculation, baseSalary: 3600, performance: 1640, allowance: 750,
      commission: 203.64, grossPay: 6193.64, netPay: 6193.64, issues: [] }
    const other = { ...row, id: 'other-payroll', employeeCode: 'OTHER', employeeName: '其他员工',
      statusCode: 'REVIEW', calculation: { ...row.calculation, commission: null, grossPay: null, netPay: null,
        issues: ['其他员工的提成依据待核对'] } }
    mockExportRows([other, row])
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [row])
    await flushPromises()
    await button('导出已选（1）').trigger('click')
    await flushPromises()
    expect(api.exportPayrollReport).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ payrollIds: [row.id] }), abortSignal)
    const month = vi.mocked(api.exportPayrollReport).mock.calls[0]![0].month
    expect(exportPayrollRecords).toHaveBeenCalledExactlyOnceWith([row], `项目业绩汇总_${month}_已选1人`, [performance(row)])
    expect(api.exportPayroll).not.toHaveBeenCalled()
    expect(vi.mocked(exportPayrollRecords).mock.calls[0]![0][0]!.calculation.commission).toBe(203.64)
    expect(api.calculatePayroll).not.toHaveBeenCalled()
  })
  it('历史提成试算只读取所选工资，不能调用重算或保存工资', async () => {
    row.month = exportMonth
    mockExportRows([row])
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [row])
    await flushPromises()
    await button('提成试算差异').trigger('click')
    await flushPromises()
    expect(api.exportPayrollCommissionReport).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ payrollIds: [row.id] }), abortSignal)
    expect(exportCommissionReviewWorkbook).toHaveBeenCalledWith([row], [commissionReview(row)])
    expect(api.calculatePayroll).not.toHaveBeenCalled()
    expect(api.savePayrollDetermination).not.toHaveBeenCalled()
  })
  it('试算接口返回勾选范围外的工资时拒绝生成报表', async () => {
    row.month = exportMonth
    const unexpected = { ...row, id: 'unexpected' }
    vi.mocked(api.exportPayrollCommissionReport).mockResolvedValue({
      records: [row, unexpected], facts: [row, unexpected].map(commissionReview),
    })
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [row])
    await flushPromises()
    await button('提成试算差异').trigger('click')
    await flushPromises()
    expect(api.exportPayrollCommissionReport).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payrollIds: [row.id] }), abortSignal,
    )
    expect(exportCommissionReviewWorkbook).not.toHaveBeenCalled()
  })
  it('勾选记录缺失时停止导出，不扩大为全部人员', async () => {
    row.month = exportMonth
    vi.mocked(api.exportPayrollReport).mockResolvedValue({ records: [], facts: [] })
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [row])
    await flushPromises()
    await button('导出已选（1）').trigger('click')
    await flushPromises()
    expect(exportPayrollRecords).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('所选工资单已变更，请刷新后重新导出')
  })
  it('勾选多人后按已选顺序排好返回的工资和业绩', async () => {
    row.month = exportMonth
    const selected = { ...row, id: 'selected-second', employeeCode: 'SELECTED-2' }
    vi.mocked(api.exportPayrollReport).mockResolvedValue({
      records: [selected, row], facts: [performance(selected), performance(row)],
    })
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [row, selected])
    await flushPromises()
    await button('导出已选（2）').trigger('click')
    await flushPromises()
    expect(api.exportPayrollReport).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ payrollIds: [row.id, selected.id] }), abortSignal)
    expect(vi.mocked(exportPayrollRecords).mock.calls[0]![0]).toEqual([row, selected])
  })
  it('没有勾选时导出全部筛选结果，不能局限在当前页', async () => {
    row.month = exportMonth
    const other = { ...row, id: 'next-page-payroll', employeeCode: 'NEXT-PAGE' }
    mockExportRows([row, other])
    await openList()
    await button('导出').trigger('click')
    await flushPromises()
    expect(vi.mocked(api.exportPayrollReport).mock.calls.at(-1)?.[0]).not.toHaveProperty('payrollIds')
    const month = vi.mocked(api.exportPayrollReport).mock.calls[0]![0].month
    expect(exportPayrollRecords).toHaveBeenCalledExactlyOnceWith([row, other], `项目业绩汇总_${month}`, [performance(row), performance(other)])
  })
  it('状态标签保留键盘切换、选中态及相同的状态查询条件', async () => {
    await openList()
    await wrapper.get('.payroll-stage-tab').trigger('keydown', { key: 'ArrowRight' })
    await flushPromises()
    expect(api.getPayroll).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: 'REVIEW' }),
      abortSignal,
    )
    expect(wrapper.get('[aria-label="待处理（1）"]').attributes('aria-selected')).toBe('true')
    await wrapper.get('[aria-label="待处理（1）"]').trigger('keydown', { key: 'Home' })
    await flushPromises()
    expect(api.getPayroll).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusCode: undefined }),
      abortSignal,
    )
  })
  it.each([null, '当月考勤尚未确认'] as const)(
    '列表直接展示确认工资，限制由点击后的弹窗解释 %s',
    async (reason) => {
      row.statusCode = 'READY'
      row.month = '2026-08'
      row.paymentBlockReason = reason
      await openList()
      expect(
        wrapper
          .get('.row-actions')
          .findAll('button')
          .some((entry) => entry.text() === '确认工资'),
      ).toBe(true)
      expect(button('确认工资').attributes('disabled')).toBeUndefined()
    },
  )
})
describe('薪酬工作台批量读', () => {
  const totals = {
    total: 98,
    completeCount: 98,
    pendingCount: 0,
    grossPay: 98000,
    netPay: 95000,
    statusCounts: { READY: 98 },
  }
  function mockBatches(count: number) {
    const rows = Array.from({ length: count }, (_, index) => ({
      ...row,
      month: exportMonth,
      id: `payroll-${index + 1}`,
      employeeName: `员工 ${index + 1}`,
      employeeCode: `E${index + 1}`,
      revision: index + 1,
    }))
    const byId = new Map(rows.map((record) => [record.id, record]))
    vi.mocked(api.getPayrollWorkspace).mockResolvedValue({
      total: count, begin: 0, step: 20, items: rows.slice(0, 20), summary: totals,
    })
    vi.mocked(api.getPayrollExportSelection).mockResolvedValue(rows.map(
      ({ id, month, employeeCode, revision }) => ({ id, month, employeeCode, revision }),
    ))
    vi.mocked(api.exportPayroll).mockImplementation(async (query) =>
      query.payrollIds!.map((id) => byId.get(id)!).reverse(),
    )
    vi.mocked(api.exportPayrollReport).mockImplementation(async (query) => {
      const records = query.payrollIds?.map((id) => byId.get(id)!) ?? rows
      return { records, facts: records.map(performance).reverse() }
    })
    vi.mocked(api.exportPayrollCommissionReport).mockImplementation(async (query) => {
      const records = query.payrollIds?.map((id) => byId.get(id)!) ?? rows
      return { records, facts: records.map(commissionReview).reverse() }
    })
    return rows
  }
  it('组合首屏列表和汇总，翻页不重复请求汇总或规则，忽略迟到的旧页', async () => {
    const second = deferred<api.PayrollWorkspace>()
    const third = deferred<api.PayrollWorkspace>()
    vi.mocked(api.getPayrollWorkspace).mockImplementation((query) => {
      if (query.begin === 20) return second.promise
      if (query.begin === 40) return third.promise
      return Promise.resolve({ total: 98, begin: 0, step: 20, items: [row], summary: totals })
    })
    await openList()
    const pagination = wrapper.findComponent(Pagination)
    expect(api.getPayrollWorkspace).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ begin: 0, step: 20, includeSummary: true }), abortSignal,
    )
    pagination.vm.$emit('update:current-page', 2)
    pagination.vm.$emit('update:current-page', 3)
    pagination.vm.$emit('update:current-page', 3)
    expect(vi.mocked(api.getPayrollWorkspace).mock.calls[1]?.[1]?.aborted).toBe(true)
    expect(vi.mocked(api.getPayrollWorkspace).mock.calls.map(([query]) => [query.begin, query.includeSummary]))
      .toEqual([[0, true], [20, false], [40, false]])
    third.resolve({ total: 98, begin: 40, step: 20, items: [{ ...row, employeeName: '第三页员工' }] })
    await flushPromises()
    second.resolve({ total: 98, begin: 20, step: 20, items: [{ ...row, employeeName: '过期第二页员工' }] })
    await flushPromises()
    expect(wrapper.get('.table-viewport').text()).toContain('第三页员工')
    expect(wrapper.get('.table-viewport').text()).not.toContain('过期第二页员工')
    expect(wrapper.get('.summary-people').text()).toContain('98')
    expect(api.getPayroll).not.toHaveBeenCalled()
    expect(api.getPayrollSummary).not.toHaveBeenCalled()
    expect(getPayrollRuleReviews).toHaveBeenCalledTimes(1)
    await wrapper.get('input[aria-label="员工姓名"]').setValue('查询员工')
    await wrapper.get('.filter-card form').trigger('submit')
    await flushPromises()
    expect(api.getPayrollWorkspace).toHaveBeenLastCalledWith(
      expect.objectContaining({ employeeName: '查询员工', begin: 0, includeSummary: true }), abortSignal,
    )
  })
  it('工作台查询被拒绝时保留错误，不改走旧接口', async () => {
    vi.mocked(api.getPayrollWorkspace).mockRejectedValue(new ApiError({ code: 'IAM_FORBIDDEN' }, 403))
    await openList()
    expect(wrapper.text()).toContain('薪酬列表加载失败')
    expect(api.getPayroll).not.toHaveBeenCalled()
    expect(api.getPayrollSummary).not.toHaveBeenCalled()
  })
  it('列表仅读取精简字段也能展示薪酬身份、已发金额和发放状态', async () => {
    const monthlyRow: api.PayrollListRecord = {
      id: row.id, month: exportMonth, departmentId: row.departmentId, departmentName: row.departmentName,
      cityName: row.cityName, employeeCode: row.employeeCode, employeeName: row.employeeName,
      updatedTime: row.updatedTime, revision: row.revision, statusCode: 'CONFIRMED',
      payrollRole: 'SALES', actualPaid: 1250.75, hasPayments: true,
      calculation: {
        baseSalary: 4000, performance: 800, commission: 0, allowance: 750, deduction: 0,
        grossPay: 5550, netPay: 5550, issues: [],
      },
    }
    vi.mocked(api.getPayrollWorkspace).mockResolvedValue({
      total: 1, begin: 0, step: 20, items: [monthlyRow], summary: totals,
    })
    await openList()
    const table = wrapper.get('.table-viewport')
    expect(table.get('[label="薪酬身份"]').text()).toBe('销售')
    expect(table.get('[label="实际发放"]').text()).toBe('1,250.75')
    expect(table.get('[label="状态"]').text()).toContain('部分发放')
    expect(table.text()).not.toContain('撤回确认')
    expect(api.getPayrollDetail).not.toHaveBeenCalled()
  })
  it('独立加载详情，操作记录失败仍显示真实工资详情', async () => {
    mockBatches(1)
    vi.mocked(api.getPayrollHistory).mockRejectedValue(new Error('操作记录获取超时'))
    await openList()
    await button('明细').trigger('click')
    await flushPromises()
    expect(api.getPayrollDetail).toHaveBeenCalledExactlyOnceWith('payroll-1')
    expect(wrapper.get('.payslip-heading').text()).toContain(row.employeeName)
    expect(wrapper.text()).toContain('操作记录获取超时')
  })
  it('98 人工资与业绩只发一次请求，按顺序生成一份报表', async () => {
    const rows = mockBatches(98)
    const response = deferred<api.PayrollReportExport>()
    vi.mocked(api.exportPayrollReport).mockReturnValueOnce(response.promise)
    await openList()
    await button('导出').trigger('click')
    await flushPromises()
    expect(wrapper.get('.payroll-list-header .payroll-export-progress').text())
      .toBe('正在读取工资和业绩数据')
    expect(wrapper.get('.payroll-summary').text()).toContain('98')
    expect(wrapper.get('.table-viewport').text()).toContain('员工 1')
    expect(exportPayrollRecords).not.toHaveBeenCalled()
    response.resolve({ records: rows, facts: rows.map(performance).reverse() })
    await flushPromises()
    expect(api.getPayrollExportSelection).not.toHaveBeenCalled()
    expect(api.exportPayroll).not.toHaveBeenCalled()
    expect(api.exportPayrollReport).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ month: exportMonth }), abortSignal,
    )
    expect(exportPayrollRecords).toHaveBeenCalledExactlyOnceWith(
      rows, `项目业绩汇总_${exportMonth}`, rows.map(performance),
    )
  })
  it('后端批量查询持续失败时显示原因，且浏览器不自动重发整份报表', async () => {
    mockBatches(41)
    vi.mocked(api.exportPayrollReport).mockRejectedValueOnce(new ApiError({
      code: 'HR_PAYROLL_REPORT_SOURCE_UNAVAILABLE', message: '整单付清回款数据读取失败，本次未生成报表',
    }, 503))
    await openList()
    await button('导出').trigger('click')
    await flushPromises()
    expect(api.exportPayrollReport).toHaveBeenCalledTimes(1)
    expect(api.exportPayroll).not.toHaveBeenCalled()
    expect(exportPayrollRecords).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('本次未生成报表')
  })
  it('勾选工资单的快照版本变动时终止，避免用新工资搭配旧选择', async () => {
    const [chosen] = mockBatches(1)
    const altered = { ...chosen!, revision: chosen!.revision + 1 }
    vi.mocked(api.exportPayrollReport).mockResolvedValueOnce({ records: [altered], facts: [performance(altered)] })
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [chosen])
    await flushPromises()
    await button('导出已选（1）').trigger('click')
    await flushPromises()
    expect(api.getPayrollExportSelection).not.toHaveBeenCalled()
    expect(api.exportPayrollReport).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payrollIds: [chosen!.id] }), abortSignal,
    )
    expect(exportPayrollRecords).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('所选工资单已变更，请刷新后重新导出')
  })
  it('后端返回勾选范围以外的工资时拒绝下载', async () => {
    const [chosen] = mockBatches(2)
    const other = { ...chosen!, id: 'extra-payroll' }
    vi.mocked(api.exportPayrollReport).mockResolvedValueOnce({
      records: [chosen!, other], facts: [performance(chosen!), performance(other)],
    })
    await openList()
    wrapper.findComponent(Table).vm.$emit('selection-change', [chosen])
    await flushPromises()
    await button('导出已选（1）').trigger('click')
    await flushPromises()
    expect(api.exportPayrollReport).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ payrollIds: [chosen!.id] }), abortSignal,
    )
    expect(exportPayrollRecords).not.toHaveBeenCalled()
  })
  it('拒绝组合响应中业绩与工资版本不一致的结果', async () => {
    const rows = mockBatches(21)
    vi.mocked(api.exportPayrollReport).mockResolvedValueOnce({
      records: rows,
      facts: rows.map((record, index) => performance(index === 0
        ? { ...record, revision: record.revision + 1 }
        : record,
      )),
    })
    await openList()
    await button('导出').trigger('click')
    await flushPromises()
    expect(api.exportPayrollReport).toHaveBeenCalledTimes(1)
    expect(api.getPayrollExportSelection).not.toHaveBeenCalled()
    expect(exportPayrollRecords).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('业绩来源与工资单不一致')
  })
  it('跨批提成试算只请求一次，核对来源快照后才生成报表', async () => {
    const rows = mockBatches(21)
    const facts = rows.map(commissionReview)
    vi.mocked(api.exportPayrollCommissionReport).mockResolvedValueOnce({
      records: rows, facts: [...facts.slice(0, 20), { ...facts[20]!, sourceFingerprint: 'stale' }],
    })
    await openList()
    await button('提成试算差异').trigger('click')
    await flushPromises()
    expect(api.exportPayrollCommissionReport).toHaveBeenCalledTimes(1)
    expect(exportCommissionReviewWorkbook).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('业绩来源与工资单不一致')

    await button('提成试算差异').trigger('click')
    await flushPromises()
    expect(api.exportPayrollCommissionReport).toHaveBeenCalledTimes(2)
    expect(exportCommissionReviewWorkbook).toHaveBeenCalledExactlyOnceWith(rows, facts)
    expect(api.getPayrollExportSelection).not.toHaveBeenCalled()
    expect(api.calculatePayroll).not.toHaveBeenCalled()
  })
})
describe('当月核定完整交互', () => {
  it('要求一次说明，提交部门和零绩效后自动重算，并展示确认入口与核定依据', async () => {
    await openDetermination()
    await button('保存并重新核算').trigger('click')
    expect(wrapper.text()).toContain('请填写核定说明')
    expect(api.savePayrollDetermination).not.toHaveBeenCalled()
    await wrapper
      .findAll('button')
      .find((b) => b.text().includes('任职部门调整'))
      ?.trigger('click')
    const tree = wrapper
      .findAllComponents({ name: 'ElTreeSelect' })
      .find((c) => c.find('[aria-label="核定部门"]').exists())!
    tree.vm.$emit('update:modelValue', 20)
    expect(tree.props('data')[0].children[0].id).toBe(20)
    await wrapper.get('input[aria-label="核定绩效"]').setValue('0')
    await wrapper
      .get('textarea[aria-label="核定说明"]')
      .setValue('测试核定，本月所属测试城市，绩效核定为零')
    await button('保存并重新核算').trigger('click')
    await flushPromises()
    expect(api.savePayrollDetermination).toHaveBeenCalledWith(
      '2026-09',
      'TEST-SALES',
      expect.objectContaining({
        input: expect.objectContaining({
          departmentOverrideId: 20,
          performanceOverride: 0,
          revision: 0,
        }),
      }),
    )
    expect(api.calculatePayroll).toHaveBeenCalledWith('2026-09', ['TEST-SALES'])
    expect(wrapper.text()).toContain('本月已采用人工核定')
    expect(wrapper.text()).toContain('核算检查已通过')
    expect(button('确认薪酬')).toBeDefined()
  })
  it('保存成功但来源服务失败时保留核定，提示重算失败且不显示确认入口', async () => {
    const warning = vi.spyOn(toast, 'warning')
    vi.mocked(api.calculatePayroll).mockRejectedValue(new Error('来源服务不可用'))
    await openDetermination()
    await wrapper.get('textarea[aria-label="核定说明"]').setValue('测试核定说明')
    await button('保存并重新核算').trigger('click')
    await flushPromises()
    expect(api.savePayrollDetermination).toHaveBeenCalledTimes(1)
    expect(warning).toHaveBeenCalledWith(expect.stringContaining('核定已保存，但重新核算失败'))
    expect(button('确认薪酬')).toBeUndefined()
  })
  it('核定版本冲突时保留填写内容，不触发重算', async () => {
    vi.mocked(api.savePayrollDetermination).mockRejectedValue(
      new Error('该月核定已被更新，请刷新后重试'),
    )
    await openDetermination()
    await wrapper.get('textarea[aria-label="核定说明"]').setValue('暂存的核定说明')
    await button('保存并重新核算').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('该月核定已被更新')
    expect(
      (wrapper.get('textarea[aria-label="核定说明"]').element as HTMLTextAreaElement).value,
    ).toBe('暂存的核定说明')
    expect(api.calculatePayroll).not.toHaveBeenCalled()
  })
})

it('恢复规则计算清除金额和部门覆盖，保留独立扣款及版本', async () => {
  currentInput = {
    ...currentInput,
    revision: 3,
    baseOverride: 4000,
    performanceOverride: 100,
    allowanceOverride: 0,
    departmentOverrideId: 20,
    deduction: 50,
    reason: '旧核定',
  }
  await openList()
  await button('核定薪酬').trigger('click')
  await flushPromises()
  await button('清除核定覆盖，恢复规则计算').trigger('click')
  await button('保存并重新核算').trigger('click')
  await flushPromises()
  expect(api.savePayrollDetermination).toHaveBeenCalledWith(
    '2026-09',
    'TEST-SALES',
    expect.objectContaining({
      input: expect.objectContaining({
        revision: 3,
        baseOverride: null,
        performanceOverride: null,
        allowanceOverride: null,
        departmentOverrideId: null,
        deduction: 50,
        reason: '恢复员工薪资档案与规则计算',
      }),
    }),
  )
})

function headquartersSnapshot() {
  const definition = newPayrollScheme()
  definition.role = 'HEADQUARTERS'
  definition.performanceMode = 'FIXED'
  row.calculation.scheme = {
    scheme: {
      id: 'S',
      schemeId: 'S',
      version: 1,
      revision: 1,
      status: 'PUBLISHED',
      definition,
      reason: '',
      createdBy: '',
      publishedBy: '',
      updatedTime: '',
      publishedTime: '',
    },
    salaryTier: '',
    achievement: null,
    performanceBase: 4000,
    metrics: [],
    managerCoefficient: null,
    protectedDays: 0,
    assessedDays: 30,
    explanations: [],
  }
}
it('同一核定面板提交个人月度完成率、提成与所有金额，只填写一份原因', async () => {
  headquartersSnapshot()
  await openDetermination()
  expect(wrapper.get('input[aria-label="核定底薪"]').attributes('aria-disabled')).toBe('false')
  expect(wrapper.get('input[aria-label="核定绩效"]').attributes('aria-disabled')).toBe('false')
  expect(wrapper.text()).toContain('仅核定 测试销售 在 2026-09 的工资')
  await wrapper.get('textarea[aria-label="核定说明"]').setValue('本人的九月核定依据')
  await button('保存并重新核算').trigger('click')
  expect(wrapper.text()).toContain('请填写该员工本月绩效完成率')
  expect(api.savePayrollDetermination).not.toHaveBeenCalled()
  await wrapper.get('input[aria-label="本月绩效完成率"]').setValue('85.5')
  await wrapper.get('input[aria-label="提成调整金额"]').setValue('100')
  await wrapper.get('input[aria-label="核定底薪"]').setValue('4000')
  await wrapper.get('input[aria-label="核定绩效"]').setValue('3200')
  await wrapper.get('input[aria-label="核定补贴"]').setValue('750')
  await wrapper.get('input[aria-label="核定扣款"]').setValue('50')
  await button('保存并重新核算').trigger('click')
  await flushPromises()
  expect(api.savePayrollDetermination).toHaveBeenCalledWith(
    '2026-09',
    'TEST-SALES',
    expect.objectContaining({
      input: expect.objectContaining({
        baseOverride: 4000,
        performanceOverride: 3200,
        allowanceOverride: 750,
        deduction: 50,
        reason: '本人的九月核定依据',
      }),
      facts: expect.objectContaining({
        performanceCompletionPercent: 85.5,
        commissionAdjustment: 100,
        reason: '本人的九月核定依据',
      }),
    }),
  )
  expect(api.calculatePayroll).toHaveBeenCalledWith('2026-09', ['TEST-SALES'])
})
it('切换同部门员工时读取各自的完成率，不复用上一人的核定值', async () => {
  headquartersSnapshot()
  vi.mocked(getPayrollSchemeFacts).mockImplementation(async (_month, employee) => ({
    revision: 1,
    performanceBase: null,
    metrics: [],
    reason: '',
    performanceCompletionPercent: employee === 'TEST-SALES' ? 80 : 110,
  }))
  await openDetermination()
  expect(
    (wrapper.get('input[aria-label="本月绩效完成率"]').element as HTMLInputElement).value,
  ).toBe('80.0000')
  wrapper.unmount()
  row = { ...row, employeeCode: 'TEST-B', employeeName: '同部门员工B' }
  await openDetermination()
  expect(
    (wrapper.get('input[aria-label="本月绩效完成率"]').element as HTMLInputElement).value,
  ).toBe('110.0000')
  expect(getPayrollSchemeFacts).toHaveBeenLastCalledWith('2026-09', 'TEST-B')
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe('薪酬核定的人员隔离与未保存保护', () => {
  it('同一页面关闭A再打开B，A迟到的金额及完成率不能覆盖B或提交到B', async () => {
    headquartersSnapshot()
    const second = {
      ...row,
      id: 'payroll-B',
      month: '2026-08',
      employeeCode: 'TEST-B',
      employeeName: '同部门员工B',
    }
    vi.mocked(api.getPayroll).mockResolvedValue({
      total: 2,
      begin: 0,
      step: 20,
      items: [row, second],
    })
    const firstInput = deferred<PayrollInput>()
    const firstFacts = deferred<PayrollSchemeFactsView>()
    vi.mocked(api.getPayrollInput).mockImplementation(async (_month, code) =>
      code === 'TEST-SALES'
        ? firstInput.promise
        : { ...currentInput, revision: 2, performanceOverride: 2200, reason: 'B原核定' },
    )
    vi.mocked(getPayrollSchemeFacts).mockImplementation(async (_month, code) =>
      code === 'TEST-SALES'
        ? firstFacts.promise
        : {
            revision: 2,
            performanceBase: null,
            performanceCompletionPercent: 110,
            metrics: [],
            reason: 'B原核定',
          },
    )
    vi.mocked(api.calculatePayroll).mockResolvedValue([{ ...second, statusCode: 'READY' }])
    await openList()
    await wrapper
      .findAll('button')
      .filter((b) => b.text() === '核定薪酬')[0]!
      .trigger('click')
    await flushPromises()
    await button('取消').trigger('click')
    await flushPromises()
    await wrapper
      .findAll('button')
      .filter((b) => b.text() === '核定薪酬')[1]!
      .trigger('click')
    await flushPromises()
    expect(wrapper.get('input[aria-label="核定绩效"]').element).toHaveProperty('value', '2200.00')
    firstInput.resolve({ ...currentInput, performanceOverride: 800, reason: 'A迟到的核定' })
    firstFacts.resolve({
      revision: 0,
      performanceBase: null,
      performanceCompletionPercent: 80,
      metrics: [],
      reason: 'A迟到的核定',
    })
    await flushPromises()
    expect(wrapper.get('input[aria-label="核定绩效"]').element).toHaveProperty('value', '2200.00')
    expect(wrapper.get('input[aria-label="本月绩效完成率"]').element).toHaveProperty(
      'value',
      '110.0000',
    )
    await wrapper.get('textarea[aria-label="核定说明"]').setValue('B本人的核定')
    await button('保存并重新核算').trigger('click')
    await flushPromises()
    expect(api.savePayrollDetermination).toHaveBeenCalledWith(
      '2026-08',
      'TEST-B',
      expect.objectContaining({
        input: expect.objectContaining({
          revision: 2,
          performanceOverride: 2200,
          reason: 'B本人的核定',
        }),
        facts: expect.objectContaining({ performanceCompletionPercent: 110 }),
      }),
    )
    expect(api.calculatePayroll).toHaveBeenCalledWith('2026-08', ['TEST-B'])
  })

  it('已关闭请求迟到失败时，不关闭后来打开的核定弹窗或显示旧错误', async () => {
    const first = deferred<PayrollInput>()
    vi.mocked(api.getPayrollInput)
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValueOnce({ ...currentInput, performanceOverride: 1500 })
    const error = vi.spyOn(toast, 'error')
    await openList()
    await button('核定薪酬').trigger('click')
    await flushPromises()
    await button('取消').trigger('click')
    await flushPromises()
    await button('核定薪酬').trigger('click')
    await flushPromises()
    first.reject(new Error('上次已关闭请求失败'))
    await flushPromises()
    expect(wrapper.get('input[aria-label="核定绩效"]').element).toHaveProperty('value', '1500.00')
    expect(error).not.toHaveBeenCalled()
    expect(wrapper.text()).not.toContain('上次已关闭请求失败')
  })

  it('关闭、切换页面和刷新保护核定输入，取消离开后保留修改', async () => {
    await openDetermination()
    const pristineReload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(pristineReload)
    expect(pristineReload.defaultPrevented).toBe(false)
    await wrapper.get('textarea[aria-label="核定说明"]').setValue('尚未保存的依据')
    await button('取消').trigger('click')
    await flushPromises()
    expect(wrapper.get('textarea[aria-label="核定说明"]').element).toHaveProperty(
      'value',
      '尚未保存的依据',
    )
    expect(await routeGuards.leave[0]!()).toBe(false)
    expect(await routeGuards.update[0]!()).toBe(false)
    const reload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(reload)
    expect(reload.defaultPrevented).toBe(true)
    vi.mocked(ElMessageBox.confirm).mockResolvedValueOnce(confirmed)
    await button('取消').trigger('click')
    await flushPromises()
    expect(wrapper.find('textarea[aria-label="核定说明"]').exists()).toBe(false)
    expect(api.savePayrollDetermination).not.toHaveBeenCalled()
  })

  it('保存时禁止取消、离开和重复提交，重算绑定原员工与月份', async () => {
    const pending = deferred<Awaited<ReturnType<typeof api.savePayrollDetermination>>>()
    vi.mocked(api.savePayrollDetermination).mockImplementationOnce(() => pending.promise)
    const original = { ...row }
    vi.mocked(api.calculatePayroll).mockResolvedValue([{ ...original, statusCode: 'READY' }])
    await openDetermination()
    await wrapper.get('textarea[aria-label="核定说明"]').setValue('原员工的核定依据')
    await button('保存并重新核算').trigger('click')
    expect(button('取消').attributes('disabled')).toBeDefined()
    expect(await routeGuards.leave[0]!()).toBe(false)
    expect(await routeGuards.update[0]!()).toBe(false)
    await button('保存并重新核算').trigger('click')
    expect(api.savePayrollDetermination).toHaveBeenCalledTimes(1)
    const reload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(reload)
    expect(reload.defaultPrevented).toBe(true)
    row.id = 'changed-row'
    row.employeeCode = 'CHANGED-EMPLOYEE'
    row.month = '2026-10'
    pending.resolve({ input: { ...currentInput, revision: 1 }, facts: null })
    await flushPromises()
    expect(api.calculatePayroll).toHaveBeenCalledWith(original.month, [original.employeeCode])
    expect(await routeGuards.leave[0]!()).toBe(true)
  })
})
