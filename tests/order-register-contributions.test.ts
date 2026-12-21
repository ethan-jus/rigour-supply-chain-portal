import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PaymentContributions from '@/views/supply-chain/order/components/PaymentContributions.vue'

const global = { stubs: {
  ElPopover: { template: '<div><slot name="reference"/><slot/></div>' },
  ElIcon: true,
} }

describe('回款人贡献', () => {
  it('同一人多笔只合并姓名，金额和时间逐笔显示', () => {
    const wrapper = mount(PaymentContributions, { global, props: {
      entries: [
        { ownerName: '甲', amount: 156, paymentTime: '2026-07-31T12:51:03Z', basis: 'ORDER_OWNER' },
        { ownerName: '乙', amount: 200, departmentName: '兰州', basis: 'CUSTOMER_SNAPSHOT' },
        { ownerName: '乙', amount: 34, basis: 'RECORDED' },
      ],
    } })
    expect(wrapper.get('button').text()).toBe('甲、乙')
    expect(wrapper.findAll('li')).toHaveLength(3)
    expect(wrapper.text()).toContain('¥390.00')
    expect(wrapper.text()).toContain('20:51:03')
    expect(wrapper.text()).toContain('沿用原订单业务员')
    expect(wrapper.text()).toContain('兰州')
  })

  it('部分和全额红冲均保留明细，汇总只累计净收', () => {
    const wrapper = mount(PaymentContributions, { global, props: {
      entries: [
        { ownerName: '甲', amount: 117, reversedAmount: 195, basis: 'RECORDED' },
        { ownerName: '甲', amount: 0, reversedAmount: 273, basis: 'RECORDED' },
      ],
    } })
    expect(wrapper.get('.summary').text()).toContain('¥117.00')
    expect(wrapper.text()).toContain('原收 ¥312.00，已退 ¥195.00，净收 ¥117.00')
    expect(wrapper.text()).toContain('原收 ¥273.00，已退 ¥273.00，净收 ¥0.00')
  })

  it('没有明细时兼容旧版姓名，且不提供无效入口', () => {
    const wrapper = mount(PaymentContributions, { global, props: { names: ['旧姓名'] } })
    expect(wrapper.text()).toBe('旧姓名')
    expect(wrapper.find('button').exists()).toBe(false)
  })
})
