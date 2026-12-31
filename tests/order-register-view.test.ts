import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import ElementPlus, { ElSelect } from 'element-plus'
import { toast } from '@/utils/feedback'

const mocks = vi.hoisted(() => ({
  routeQuery: {} as Record<string, string>,
  getOrders: vi.fn(),
  getMonthly: vi.fn(),
  monthlyBlob: vi.fn(),
  exportCsv: vi.fn(),
  getCreators: vi.fn(),
  getInvoice: vi.fn(),
  getProfiles: vi.fn(),
  applyInvoice: vi.fn(),
  getAllAreas: vi.fn(),
  getEmployees: vi.fn(),
  getDepartments: vi.fn(),
  downloadBlob: vi.fn(),
  push: vi.fn(),
}))

vi.mock('@/api/core/order-register', () => ({
  getOrderRegisterOrders: mocks.getOrders,
  getMonthlyPerformance: mocks.getMonthly,
  exportOrderRegisterCsv: mocks.exportCsv,
  getOrderRegisterCreators: mocks.getCreators,
  getOrderInvoice: mocks.getInvoice,
  getOrderInvoiceProfiles: mocks.getProfiles,
  applyOrderInvoice: mocks.applyInvoice,
}))
vi.mock('@/api/core/crm', () => ({ getAllCrmCustomerAreas: mocks.getAllAreas }))
vi.mock('@/api/core/sales-logistics', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/api/core/sales-logistics')>(),
  getSalesLogisticsCounts: vi.fn().mockResolvedValue({}),
}))
vi.mock('@/api/core/hr', () => ({
  getHrEmployees: mocks.getEmployees,
  hrOrganizationApi: { departments: mocks.getDepartments },
}))
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: () => true }),
}))
vi.mock('@/utils/monthly-performance-export', () => ({
  performanceMonths: () => ['2026-04', '2026-05'],
  monthlyPerformanceBlob: mocks.monthlyBlob,
}))
vi.mock('@/utils/file-download', () => ({
  downloadBlob: mocks.downloadBlob,
  csvFilename: () => '订单列表-20260918.csv',
}))
vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({
      push: mocks.push,
      replace: async ({ query }: { query: Record<string, string> }) => {
        for (const key of Object.keys(mocks.routeQuery)) delete mocks.routeQuery[key]
        Object.assign(mocks.routeQuery, query)
      },
    }),
    useRoute: () => ({ path: '/supply-chain/order/sales-orders', query: mocks.routeQuery }),
  }
})

import OrderListView from '@/views/supply-chain/order/OrderListView.vue'
import { clearBusinessDictionariesForTest, seedBusinessDictionaryForTest } from '@/utils/business-dictionary'

function pageResponse() {
  return {
    total: 3,
    begin: 0,
    step: 20,
    items: [
      {
        id: '1',
        orderNo: 'A001',
        legacyOrderNo: null,
        sourceSystemCode: 'DINGHUOBAO',
        sourceOrderNo: 'A001',
        orderNumberState: null,
        customerId: 'c1',
        customerCode: 'C001',
        customerName: '测试客户',
        regionCode: 'HZ',
        regionName: '杭州',
        ownerEmployeeCode: 'E001',
        ownerEmployeeName: '张三',
        departmentId: 1,
        departmentName: '销售部',
        orderStatusCode: 'SUBMITTED',
        paymentStatusCode: 'UNPAID',
        dataQualityStatusCode: 'COMPLETE',
        invoiceStatusCode: null,
        invoiceStatusName: null,
        originalAmount: 900,
        payableAmount: 1000,
        paidAmount: 200,
        unpaidAmount: 800,
        checkedAmount: 0,
        orderDate: '2026-09-10T08:00:00+08:00',
        shipmentTime: null,
        createdBy: '李四',
        createdTime: '2026-09-10T08:00:00+08:00',
        updatedBy: null,
        updatedTime: null,
        syncedBy: null,
        syncedAt: null,
        revision: 1,
      },
    ],
    totals: {
      originalAmount: 900,
      payableAmount: 1000,
      paidAmount: 200,
      unpaidAmount: 800,
      checkedAmount: 0,
    },
    coverage: null,
  }
}

describe('订单列表页', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearBusinessDictionariesForTest()
    seedBusinessDictionaryForTest('ORDER', 'ORDER_SETTLEMENT_METHOD', [{ code: 'RETURN', name: '租户退货' }])
    seedBusinessDictionaryForTest('ORDER', 'SALES_ORDER_STATUS', [
      { code: 'DRAFT', name: '草稿' }, { code: 'SUBMITTED', name: '进行中' },
      { code: 'COMPLETED', name: '已完成' }, { code: 'CANCELLED', name: '已取消' },
    ])
    mocks.routeQuery = {}
    mocks.getOrders.mockResolvedValue(pageResponse())
    mocks.getAllAreas.mockResolvedValue([])
    mocks.getDepartments.mockResolvedValue([])
    mocks.getEmployees.mockResolvedValue({ items: [] })
    mocks.getCreators.mockResolvedValue([])
    mocks.exportCsv.mockResolvedValue(new Blob(['a,b']))
    mocks.getInvoice.mockResolvedValue(null)
    mocks.getProfiles.mockResolvedValue([])
  })

  it('回款人独立展示、筛选和导出，重置后清空且不冒充下单业务员', async () => {
    const page = pageResponse()
    mocks.getOrders.mockResolvedValue({ ...page, items: page.items.map(row => ({ ...row, paymentOwnerNames: ['李四', '王五'] })) })
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(wrapper.text()).toContain('李四、王五')
    const owner = wrapper.findAllComponents(ElSelect).find(item => item.props('ariaLabel') === '回款人')!
    owner.vm.$emit('update:modelValue', 'LI')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0]).toMatchObject({ paymentOwnerEmployeeCode: 'LI', begin: 0 })
    expect(mocks.getOrders.mock.calls.at(-1)![0].ownerEmployeeCode).toBeUndefined()
    await wrapper.findAll('button').find(button => button.text() === '导出')!.trigger('click')
    await flushPromises()
    expect(mocks.exportCsv.mock.calls.at(-1)![1]).toMatchObject({ paymentOwnerEmployeeCode: 'LI' })
    await wrapper.findAll('button').find(button => button.text() === '重置')!.trigger('click')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].paymentOwnerEmployeeCode).toBeUndefined()
    wrapper.unmount()
  })

  it('月业绩导出使用独立月份范围，生成双表Excel，不被列表筛选或分页截断', async () => {
    const report = { monthFrom: '2026-04', monthTo: '2026-05', generatedAt: '2026-09-22T00:00:00Z', rows: [] }
    mocks.getMonthly.mockResolvedValue(report)
    mocks.monthlyBlob.mockResolvedValue(new Blob(['xlsx']))
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] }, attachTo: document.body })
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text() === '月业绩导出')!.trigger('click')
    await flushPromises()
    const picker = wrapper.findAllComponents({ name: 'ElDatePicker' }).find(p => p.attributes('aria-label') === '业绩月份' || p.props('type') === 'monthrange')!
    picker.vm.$emit('update:modelValue', ['2026-04','2026-05'])
    await flushPromises()
    const button = [...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === '导出 Excel')!
    button.click(); await flushPromises()
    expect(mocks.getMonthly).toHaveBeenCalledWith({ monthFrom: '2026-04', monthTo: '2026-05' })
    expect(mocks.monthlyBlob).toHaveBeenCalledWith(report)
    expect(mocks.downloadBlob).toHaveBeenCalledWith(expect.any(Blob),'月业绩汇总_2026-04_2026-05.xlsx')
    wrapper.unmount(); document.body.innerHTML = ''
  })

  it('从门店进入时首屏只请求该门店，编号不丢精度', async () => {
    mocks.routeQuery = reactive({ storeId: '2477251496037863552' })
    const page = pageResponse()
    mocks.getOrders.mockResolvedValueOnce({ ...page, stores: { '1': { storeId: mocks.routeQuery.storeId, storeName: '新门店西店' } } })
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenCalledTimes(1)
    expect(mocks.getOrders.mock.calls[0][0]).toMatchObject({ begin: 0, storeId: mocks.routeQuery.storeId, customerName: undefined })
    expect(wrapper.get('.located-record-filter').text()).toContain('新门店西店')
    expect(wrapper.get('.located-record-filter').attributes('title')).toContain(mocks.routeQuery.storeId)
    await wrapper.get('.return-to-list').trigger('click')
    await flushPromises()
    expect(mocks.routeQuery.storeId).toBeUndefined()
    expect(mocks.getOrders.mock.calls.at(-1)?.[0]).toMatchObject({ storeId: undefined, customerName: undefined })
    expect(wrapper.find('input[aria-label="客户名称"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('由门店点击订单号，精确命中同店同单才高亮并展开，切店后旧详情和列表同时撤下', async () => {
    mocks.routeQuery = reactive({ storeId: '99', orderNo: 'A001' })
    const linked = { ...pageResponse(), total: 1, stores: { '1': { storeId: '99', storeName: '测试新店' } } }
    mocks.getOrders.mockResolvedValue(linked)
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus], stubs: {
      OrderRegisterDetailDrawer: { props: ['orderId', 'modelValue'], template: '<div v-if="modelValue" class="open-order">{{orderId}}</div>' },
    } } })
    await flushPromises()
    expect(wrapper.get('.located-record-row').text()).toContain('A001')
    expect(wrapper.get('.open-order').text()).toBe('1')
    mocks.routeQuery.storeId = '100'
    await flushPromises()
    expect(wrapper.find('.open-order').exists()).toBe(false)
    expect(wrapper.find('.located-record-row').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('测试新店')
    expect(wrapper.text()).toContain('订单列表加载失败')
    wrapper.unmount()
  })

  it('关掉直达订单后页签切回保留高亮且不弹窗，主动再点同一订单才重新展开', async () => {
    const link = { storeId: '99', orderNo: 'A001' }
    mocks.routeQuery = reactive({ ...link })
    const linked = { ...pageResponse(), total: 1, stores: { '1': { storeId: '99', storeName: '测试新店' } } }
    mocks.getOrders.mockResolvedValue(linked)
    const wrapper = mount({
      components: { OrderListView },
      data: () => ({ active: true }),
      template: '<KeepAlive><OrderListView v-if="active" /></KeepAlive>',
    }, { global: { plugins: [ElementPlus], stubs: {
      OrderRegisterDetailDrawer: {
        props: ['orderId', 'modelValue'],
        template: `<button v-if="modelValue" class="open-order" @click="$emit('update:modelValue', false)">{{orderId}}</button>`,
      },
    } } })
    await flushPromises()
    await wrapper.get('.open-order').trigger('click')
    await flushPromises()
    expect(mocks.routeQuery).toEqual({ ...link, detail: 'closed' })
    expect(mocks.getOrders).toHaveBeenCalledTimes(1)
    expect(wrapper.find('.open-order').exists()).toBe(false)
    await wrapper.setData({ active: false })
    await wrapper.setData({ active: true })
    await flushPromises()
    expect(wrapper.get('.located-record-row').text()).toContain(link.orderNo)
    expect(wrapper.find('.open-order').exists()).toBe(false)
    delete mocks.routeQuery.detail
    await flushPromises()
    expect(wrapper.get('.open-order').text()).toBe('1')
    await wrapper.get('.open-order').trigger('click')
    await flushPromises()
    await wrapper.get('.return-to-list').trigger('click')
    await flushPromises()
    expect(mocks.routeQuery.detail).toBeUndefined()
    expect(wrapper.find('.open-order').exists()).toBe(false)
    wrapper.unmount()
  })

  it('默认按下单时间倒序加载，汇总来自服务端 totals', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenCalledTimes(1)
    expect(mocks.getOrders.mock.calls[0][0]).toMatchObject({
      begin: 0,
      step: 20,
      sortBy: 'orderDate',
      sortDirection: 'desc',
    })
    expect(wrapper.text()).toContain('3')
    expect(wrapper.text()).toContain('¥1,000.00')
    expect(wrapper.text()).toContain('订单累计已收')
    expect(wrapper.text()).toContain('待收金额')
    expect(wrapper.text()).toContain('已确认金额')
    wrapper.unmount()
  })

  it('手动排序后重置或取消排序，均恢复按下单时间倒序', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const table = wrapper.findAllComponents({ name: 'ElTable' })[0]!
    table.vm.$emit('sort-change', { prop: 'createdTime', order: 'ascending' })
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: 'createdTime', sortDirection: 'asc' }))
    await wrapper.findAll('button').find(button => button.text() === '重置')!.trigger('click')
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: 'orderDate', sortDirection: 'desc', begin: 0 }))
    table.vm.$emit('sort-change', { prop: null, order: null })
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: 'orderDate', sortDirection: 'desc', begin: 0 }))
    wrapper.unmount()
  })

  it('金额和回款率取全部筛选汇总，移除已确认金额统计', async () => {
    const page = pageResponse()
    mocks.getOrders.mockResolvedValue({ ...page, totals: {
      originalAmount: 400, payableAmount: 350, discountAmount: 50, discountRate: 0.125,
      paidAmount: 120, unpaidAmount: 230, checkedAmount: 20, customerCount: 7,
      periodReceiptAmount: 80, periodConfirmedAmount: 20, periodPendingAmount: 60,
    } })
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const summary = wrapper.find('[aria-label="金额统计"]').text()
    const receipts = wrapper.get('[aria-label="期间到账统计"]').text()
    expect(receipts).toContain('本期到账 ¥80.00')
    expect(receipts).toContain('已确认 ¥20.00')
    expect(receipts).toContain('待确认 ¥60.00')
    expect(summary).not.toContain('已确认金额')
    for (const text of ['订货金额', '¥400.00', '订单金额', '¥350.00', '优惠额', '¥50.00', '优惠率', '12.50%', '订单累计已收', '回款率', '34.29%', '¥120.00', '待收金额', '¥230.00']) {
      expect(summary).toContain(text)
    }
    expect(summary).not.toContain('¥900.00')
    const last = wrapper.findAll('.order-summary__metric')[4]!
    expect(last.text()).toContain('客户数')
    expect(last.text()).toContain('7')
    wrapper.unmount()
  })

  it('收款日期按中国时区包含结束日，查询导出共用且重置清空', async () => {
    const page = pageResponse()
    mocks.getOrders.mockResolvedValue({ ...page, items: [{ ...page.items[0], paymentTime: '2026-09-01T16:00:00Z',
      settlement: { settledAt: '2026-12-10T07:46:15Z', methodCode: 'RETURN', method: '退货结清', performanceMonth: '2026-12' } }] })
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const picker = wrapper.findAllComponents({ name: 'ElDatePicker' }).find(p => p.props('startPlaceholder') === '收款开始日期')!
    picker.vm.$emit('update:modelValue', ['2026-09-01', '2026-09-30'])
    await wrapper.find('form').trigger('submit'); await flushPromises()
    const settled = wrapper.findAllComponents({ name: 'ElDatePicker' }).find(p => p.props('startPlaceholder') === '结清开始日期')!
    settled.vm.$emit('update:modelValue', ['2026-12-01', '2026-12-31'])
    const method = wrapper.findAllComponents(ElSelect).find(p => p.props('placeholder') === '结清方式')!
    method.vm.$emit('update:modelValue', 'RETURN')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('2026-12-10 15:46:15')
    expect(wrapper.text()).toContain('租户退货')
    expect(wrapper.text()).toContain('结清时间')
    expect(wrapper.text()).not.toContain('实际结清时间')
    const dates = { settlementMethodCode: 'RETURN', settledFrom: '2026-11-30T16:00:00.000Z', settledTo: '2026-12-31T16:00:00.000Z', paymentTimeFrom: '2026-08-31T16:00:00.000Z', paymentTimeTo: '2026-09-30T16:00:00.000Z' }
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining(dates))
    expect(wrapper.text()).toContain('2026-09-02 00:00:00')
    expect(wrapper.findAll('.order-summary__label').map(v => v.text())).toEqual(['订单金额','订单累计已收','回款率','待收金额','客户数','订货金额','优惠额','优惠率'])
    expect(wrapper.findAll('.order-party-name').map(v => v.text())).toContain('张三')
    await wrapper.findAll('button').find(b => b.text() === '导出')!.trigger('click'); await flushPromises()
    expect(mocks.exportCsv).toHaveBeenLastCalledWith('orders', expect.objectContaining(dates))
    await wrapper.findAll('button').find(b => b.text() === '重置')!.trigger('click'); await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].paymentTimeFrom).toBeUndefined()
    expect(mocks.getOrders.mock.calls.at(-1)![0].settledFrom).toBeUndefined()
    expect(mocks.getOrders.mock.calls.at(-1)![0].settlementMethodCode).toBeUndefined()
    wrapper.unmount()
  })

  it('缺明细时不显示虚假的订货金额和优惠率', async () => {
    mocks.getOrders.mockResolvedValue({ ...pageResponse(), totals: {
      missingLineOrderCount: 2, payableAmount: 100, paidAmount: 20, unpaidAmount: 80, checkedAmount: 0,
    } })
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(wrapper.text()).toContain('2 笔订单缺少明细')
    expect(wrapper.find('[aria-label="金额统计"]').text()).not.toContain('NaN')
    expect(wrapper.findAll('.order-summary__metric--discount .order-summary__value').map(item => item.text())).toEqual(['-', '-'])
    expect(wrapper.find('[aria-label="金额统计"]').text()).toContain('回款率20.00%')
    wrapper.unmount()
  })

  it('优惠条件和三种金额排序传到后端及导出，清空恢复全部', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const discount = wrapper.findAllComponents(ElSelect).find(item => item.props('ariaLabel') === '优惠情况')!
    discount.vm.$emit('update:modelValue', 'true')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].hasDiscount).toBe(true)
    for (const prop of ['payableAmount', 'discountAmount', 'discountRate']) {
      wrapper.findAllComponents({ name: 'ElTable' })[0]!.vm.$emit('sort-change', { prop, order: 'descending' })
      await flushPromises()
      expect(mocks.getOrders.mock.calls.at(-1)![0]).toMatchObject({ hasDiscount: true, sortBy: prop, sortDirection: 'desc', begin: 0 })
    }
    await wrapper.findAll('button').find(button => button.text() === '导出')!.trigger('click')
    await flushPromises()
    expect(mocks.exportCsv).toHaveBeenLastCalledWith('orders', expect.objectContaining({ hasDiscount: true, sortBy: 'discountRate', sortDirection: 'desc' }))
    discount.vm.$emit('update:modelValue', 'false')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].hasDiscount).toBe(false)
    discount.vm.$emit('update:modelValue', undefined)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].hasDiscount).toBeUndefined()
    wrapper.unmount()
  })

  it('筛选触发查询并重置页码，空条件不会发出', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    await wrapper.find('input[aria-label="客户名称"]').setValue('测试客户')
    await wrapper.find('input[aria-label="客户名称"]').trigger('keyup.enter')
    await flushPromises()
    const lastCall = mocks.getOrders.mock.calls.at(-1)![0]
    expect(lastCall).toMatchObject({ customerName: '测试客户', begin: 0, includeSubDepartments: true })
    expect(lastCall.orderNo).toBeUndefined()
    wrapper.unmount()
  })

  it('订货宝关联条件清空后不变成未关联查询', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const linked = wrapper.findAllComponents(ElSelect).find(item => item.props('ariaLabel') === '订货宝关联单')!
    linked.vm.$emit('update:modelValue', 'true')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].dhbLinked).toBe(true)
    linked.vm.$emit('update:modelValue', undefined)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].dhbLinked).toBeUndefined()
    wrapper.unmount()
  })

  it('清空输入后再查询，旧条件不再带上', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const customer = wrapper.find('input[aria-label="客户名称"]')
    await customer.setValue('测试客户')
    await customer.trigger('keyup.enter')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0]).toMatchObject({ customerName: '测试客户' })

    // 删除输入内容（查询框为空）后再查询：必须真的不带这个条件
    await customer.setValue('')
    await customer.trigger('keyup.enter')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].customerName).toBeUndefined()

    // 空白字符同样视为未填写
    await customer.setValue('   ')
    await customer.trigger('keyup.enter')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].customerName).toBeUndefined()
    wrapper.unmount()
  })

  it('订货宝单号支持查询、清空后重新查询', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const input = wrapper.find('input[aria-label="订货宝单号"]')
    await input.setValue('  20260920.0988  ')
    await input.trigger('keyup.enter')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].dhbOrderNo).toBe('20260920.0988')
    await input.setValue('')
    await input.trigger('keyup.enter')
    await flushPromises()
    expect(mocks.getOrders.mock.calls.at(-1)![0].dhbOrderNo).toBeUndefined()
    wrapper.unmount()
  })

  it('导出与查询同筛选，不带分页参数，文件名带日期', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    await wrapper.find('input[aria-label="订单号"]').setValue('A001')
    await wrapper.find('input[aria-label="订货宝单号"]').setValue('0988')
    const exportButton = wrapper
      .findAll('button')
      .find((node) => node.text() === '导出')
    await exportButton!.trigger('click')
    await flushPromises()
    expect(mocks.exportCsv).toHaveBeenCalledTimes(1)
    const params = mocks.exportCsv.mock.calls[0][1]
    expect(params.orderNo).toBe('A001')
    expect(params.dhbOrderNo).toBe('0988')
    expect(params.begin).toBeUndefined()
    expect(params.step).toBeUndefined()
    expect(mocks.downloadBlob).not.toHaveBeenCalled()
    expect((await import('@/utils/export-center')).showExports.value).toBe(true)
    wrapper.unmount()
  })

  it('重置清空筛选并重新查询', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    await wrapper.find('input[aria-label="客户名称"]').setValue('测试客户')
    const resetButton = wrapper
      .findAll('button')
      .find((node) => node.text() === '重置')
    await resetButton!.trigger('click')
    await flushPromises()
    const lastCall = mocks.getOrders.mock.calls.at(-1)![0]
    expect(lastCall.customerName).toBeUndefined()
    expect((wrapper.find('input[aria-label="客户名称"]').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('存在历史余额覆盖说明时，首次加载和重新查询均不弹出警告', async () => {
    const warning = vi.spyOn(toast, 'warning')
    const message = '切换日前订单缺少历史资金事件，结果不视为完整历史余额'
    mocks.getOrders.mockResolvedValue({
      ...pageResponse(),
      coverage: { historyComplete: false, message },
    })
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    try {
      await flushPromises()
      await wrapper.find('form').trigger('submit')
      await flushPromises()
      expect(mocks.getOrders).toHaveBeenCalledTimes(2)
      expect(warning).not.toHaveBeenCalled()
      expect(wrapper.text()).not.toContain(message)
      expect(wrapper.text()).toContain('测试客户')
    } finally {
      warning.mockRestore()
      wrapper.unmount()
    }
  })

  it('查询条件自然换行，查询重置在右侧，辅助操作移到底部', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const actions = wrapper
      .findAll('.order-register-filter__actions button')
      .map((node) => node.text())
    expect(actions).toEqual(['查询', '重置'])
    expect(wrapper.findAll('.list-table-footer__actions button').map(node => node.text()))
      .toEqual(['导出', '月业绩导出', '列设置', '同步订单'])
    // 所有条件在同一个容器内，首行数量由当前视口宽度决定。
    expect(wrapper.find('.order-register-filter__line--extra').exists()).toBe(false)
    expect(wrapper.find('.order-register-filter__fields').text()).toContain('创建人')
    const dateEditor = wrapper.find('.order-register-filter__fields .el-date-editor')
    expect(dateEditor.exists()).toBe(true)
    expect(wrapper.find('input[placeholder="下单开始日期"]').exists()).toBe(true)
    expect(wrapper.find('input[placeholder="下单结束日期"]').exists()).toBe(true)
    expect(wrapper.findAllComponents({ name: 'ElDatePicker' }).slice(0, 2).map(picker => picker.props('startPlaceholder')))
      .toEqual(['下单开始日期', '收款开始日期'])
    wrapper.unmount()
  })

  it('操作列用紧凑文字按钮展示明细与发票，不再展示回款按钮', async () => {
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const actionButtons = wrapper
      .findAll('.order-register-table button')
      .filter((node) => ['明细', '回款', '发票'].includes(node.text()))
    expect(actionButtons.map((node) => node.text())).toEqual(['明细', '发票'])
    expect(actionButtons.every((node) => node.classes().includes('el-button--small'))).toBe(true)
    expect(actionButtons.every((node) => node.classes().includes('is-link'))).toBe(true)
    wrapper.unmount()
  })

  it('收款日期显示时分秒，点击打开对应订单回款记录，无日期时保持空白', async () => {
    const base = pageResponse()
    mocks.getOrders.mockResolvedValue({
      ...base,
      items: [
        { ...base.items[0], id: '1', orderNo: 'A001', paidAmount: 200, paymentTime: '2026-09-01T10:23:45Z' },
        { ...base.items[0], id: '2', orderNo: 'A002', paidAmount: 0, paymentTime: null },
        { ...base.items[0], id: '3', orderNo: 'A003', paidAmount: 200, paymentTime: null },
      ],
    })

    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()

    const paymentDates = wrapper.findAll('.payment-time-link')
    expect(paymentDates).toHaveLength(1)
    expect(paymentDates[0]!.text()).toBe('2026-09-01 18:23:45')
    await paymentDates[0]!.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/supply-chain/order/sales-payments',
      query: { orderNo: 'A001' },
    })
    wrapper.unmount()
  })

  it('发票入口所有状态可见；已申请点击跳转发票管理页并带订单号', async () => {
    const base = pageResponse()
    mocks.getOrders.mockResolvedValue({
      ...base,
      items: [
        { ...base.items[0], id: '1', orderNo: 'A001', invoiceStatusCode: null, invoiceStatusName: null, paidAmount: 0 },
        { ...base.items[0], id: '2', orderNo: 'A002', invoiceStatusCode: 'PENDING', invoiceStatusName: '待开票', paidAmount: 0 },
        { ...base.items[0], id: '3', orderNo: 'A003', invoiceStatusCode: 'INVOICED', invoiceStatusName: '已开票', paidAmount: 0 },
        { ...base.items[0], id: '4', orderNo: 'A004', invoiceStatusCode: 'REVOKED', invoiceStatusName: '已撤回', paidAmount: 0 },
      ],
    })

    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()

    // 文案统一"发票"；用按钮变体区分：申请（未申请/已撤回）与查看（待开票/已开票）
    const applyButtons = wrapper.findAll(
      '.order-register-table button.order-action--invoice-apply',
    )
    const viewButtons = wrapper.findAll('.order-register-table button.order-action--invoice-view')
    expect(applyButtons).toHaveLength(2)
    expect(viewButtons).toHaveLength(2)
    expect(applyButtons.every((node) => node.text() === '发票')).toBe(true)
    expect(viewButtons.every((node) => node.text() === '发票')).toBe(true)

    await viewButtons[0]!.trigger('click')
    await flushPromises()
    expect(mocks.push).toHaveBeenCalledWith({
      path: '/supply-chain/order/invoices',
      query: { orderNo: 'A002' },
    })
    wrapper.unmount()
  })

  it('点击发票直接打开申请开票弹窗，不进入订单详情', async () => {
    const wrapper = mount(OrderListView, {
      global: { plugins: [ElementPlus] },
      attachTo: document.body,
    })
    await flushPromises()

    const invoiceButton = wrapper.find('.order-register-table button.order-action--invoice-apply')
    expect(invoiceButton.exists()).toBe(true)
    await invoiceButton.trigger('click')
    await flushPromises()

    expect(mocks.getInvoice).toHaveBeenCalledWith('A001')
    expect(document.body.textContent).toContain('申请开票')
    expect(document.body.textContent).toContain('发票抬头')
    // 详情抽屉不应被打开（抽屉专属页签文案不出现）
    expect(document.body.textContent).not.toContain('来源与审计')
    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('订单状态来自字典，资料待完善不替代草稿状态', async () => {
    const base = pageResponse()
    const draft = { ...base.items[0], id: '2', orderStatusCode: 'DRAFT', paymentStatusCode: 'PAID' }
    const completion = {
      ...base.items[0],
      id: '3',
      orderStatusCode: 'DRAFT',
      dataQualityStatusCode: 'NEEDS_REVIEW',
    }
    mocks.getOrders.mockResolvedValue({ ...base, items: [draft, completion] })

    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()

    const text = wrapper.find('.order-register-table').text()
    expect(text).toContain('草稿')
    expect(text).not.toContain('待完善')
    expect(text).not.toContain('DRAFT')
    expect(text).not.toContain('NEEDS_REVIEW')
    wrapper.unmount()
  })
  it.each(['shipment', 'unpaid'])('首页待办 %s 带入可清空的筛选且只请求一次', async task => {
    mocks.routeQuery = { homeTask: task, orderNo: 'FROM-HOME' }
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenCalledTimes(1)
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining({
      orderNo: 'FROM-HOME', orderStatusCode: task === 'shipment' ? 'SUBMITTED' : undefined,
      paymentStatusCode: task === 'unpaid' ? 'UNPAID' : undefined,
    }))
    await wrapper.findAll('button').find(button => button.text() === '重置')!.trigger('click')
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining({ orderNo: undefined, orderStatusCode: undefined, paymentStatusCode: undefined }))
    wrapper.unmount()
  })

  it('订单状态筛选和列表使用租户字典名称', async () => {
    seedBusinessDictionaryForTest('ORDER', 'SALES_ORDER_STATUS', [
      { code: 'SUBMITTED', name: '租户履约中' },
      { code: 'DELETED', name: '已删除' },
      { code: 'AUTO_PAID', name: '已结清' },
      { code: 'AUTO_APPROVED', name: '已审核' },
    ])
    const wrapper = mount(OrderListView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    expect(wrapper.find('.order-register-table').text()).toContain('租户履约中')
    const select = wrapper.findAllComponents(ElSelect).find(item => item.props('placeholder') === '订单状态')!
    expect(select.findAllComponents({ name: 'ElOption' }).map(item => item.props('label'))).toEqual(['租户履约中', '已删除'])
    select.vm.$emit('update:modelValue', 'DELETED')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mocks.getOrders).toHaveBeenLastCalledWith(expect.objectContaining({ orderStatusCode: 'DELETED' }))
    wrapper.unmount()
  })

})
