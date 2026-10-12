import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import ElementPlus, { ElDatePicker, ElPagination, ElSelect, ElTable } from 'element-plus'
import type { AuditGroup } from '@/api/core/payment-voucher-audit'

vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: () => true }),
}))
vi.mock('@/api/core/order-register', () => ({ getPaymentVoucherTransactions: vi.fn() }))
vi.mock('@/api/core/payment-voucher-audit', () => ({
  scanPaymentVouchers: async () => ({
    scannedAt: '2026-10-12T02:00:00Z',
    paymentsScanned: 35,
    paymentsWithEvidence: 35,
    groups: Array.from({ length: 35 }, (_, i): AuditGroup => ({
      key: `group-${i}`,
      kind: 'TRANSACTION',
      transactionNo: `T-${i}`,
      imageKey: null,
      result: 'EXCESS',
      reasons: [],
      allocatedAmount: 156,
      voucherAmount: 78,
      excessAmount: 78,
      unresolvedPayments: 0,
      fingerprint: 'f',
      reviews: [],
      reviewStale: false,
      payments: [
        {
          id: `${i}`,
          paymentNo: `PAY-${i}`,
          orderId: `${i}`,
          orderNo: `SO-${i}`,
          customer: '测试客户',
          salesperson: '测试销售',
          city: i % 2 ? '西安市' : '长沙市',
          amount: 156,
          time: '2026-10-01T00:00:00Z',
          status: 'CHECKED',
          excluded: false,
          primaryTransaction: `T-${i}`,
          attachmentKeys: [],
          evidence: [
            {
              key: `image-${i}`,
              amount: 78,
              transactionNo: `T-${i}`,
              note: null,
              paidTime: new Date(Date.UTC(2026, 7, i + 1)).toISOString(),
            },
          ],
        },
      ],
    })),
  }),
  reviewPaymentVouchers: vi.fn(),
}))

import PaymentVoucherAuditView from '@/views/supply-chain/order/PaymentVoucherAuditView.vue'

describe('voucher audit query controls', () => {
  it('applies date sorting before pagination and resets page when direction changes', async () => {
    const wrapper = mount(PaymentVoucherAuditView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const table = wrapper.findComponent(ElTable)
    const pagination = wrapper.findComponent(ElPagination)
    table.vm.$emit('sort-change', { prop: 'voucherPaidTime', order: 'descending' })
    await flushPromises()
    expect(table.props('data')[0].key).toBe('group-34')
    await wrapper.find('.el-pagination .btn-next').trigger('click')
    await flushPromises()
    expect(table.props('data')[0].key).toBe('group-4')
    table.vm.$emit('sort-change', { prop: 'voucherPaidTime', order: 'ascending' })
    await flushPromises()
    expect(pagination.props('currentPage')).toBe(1)
    expect(table.props('data')[0].key).toBe('group-0')
    wrapper.unmount()
  })

  it('combines city and original payment date, then clears query and sorting on reset', async () => {
    const wrapper = mount(PaymentVoucherAuditView, { global: { plugins: [ElementPlus] } })
    await flushPromises()
    const table = wrapper.findComponent(ElTable)
    const city = wrapper
      .findAllComponents(ElSelect)
      .find((s) => s.props('placeholder') === '全部城市')!
    const date = wrapper
      .findAllComponents(ElDatePicker)
      .find((d) => d.props('startPlaceholder') === '付款开始日期')!
    city.vm.$emit('update:modelValue', '长沙市')
    date.vm.$emit('update:modelValue', ['2026-09-01', '2026-09-04'])
    table.vm.$emit('sort-change', { prop: 'voucherPaidTime', order: 'descending' })
    await flushPromises()
    expect(table.props('data').map((g: AuditGroup) => g.key)).toEqual(['group-34', 'group-32'])
    await wrapper
      .findAll('button')
      .find((b) => b.text() === '重置')!
      .trigger('click')
    await flushPromises()
    expect(city.props('modelValue')).toBe('')
    expect(date.props('modelValue')).toEqual([])
    expect(table.props('data')[0].key).toBe('group-0')
    expect(wrapper.findComponent(ElPagination).props('total')).toBe(35)
    wrapper.unmount()
  })
})
