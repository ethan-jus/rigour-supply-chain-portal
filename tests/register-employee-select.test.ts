import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElSelect } from 'element-plus'
import { defineComponent } from 'vue'
import RegisterEmployeeSelect from '@/views/supply-chain/order/components/RegisterEmployeeSelect.vue'
import { usePaymentFilterOptions } from '@/composables/usePaymentFilterOptions'

vi.mock('@/api/core/payment-filter-options', () => ({
  getPaymentFilterOptions: vi.fn(async () => ({
    employees: [
      { employeeCode: 'E01', employeeName: '王平', employmentStatus: 'LEFT', historicalNames: ['王小平'] },
      { employeeCode: 'E02', employeeName: '王平', employmentStatus: 'ACTIVE' },
    ],
  })),
}))

describe('历史人员筛选', () => {
  it('搜索、选中、关闭和重新打开后保留离职人员编码并恢复全部候选', async () => {
    const wrapper = mount(defineComponent({
      components: { RegisterEmployeeSelect },
      setup() {
        const filters = usePaymentFilterOptions('orders')
        void filters.loadOptions()
        return filters
      },
      data: () => ({ selected: '' }),
      template: `<RegisterEmployeeSelect v-model="selected" label="业务员" :options="employeeOptions"
        :loading="employeeLoading" :search="searchEmployees" />`,
    }), { attachTo: document.body, global: { plugins: [ElementPlus] } })
    try {
      await flushPromises()
      const input = wrapper.get('input')
      await wrapper.get('.el-select__wrapper').trigger('click')
      await input.setValue('离职')
      await flushPromises()
      const rows = () => document.querySelectorAll<HTMLElement>('.el-select-dropdown__item')
      expect(rows()).toHaveLength(1)
      expect(rows()[0]!.textContent).toContain('离职')
      expect(rows()[0]!.textContent).toContain('王小平')
      rows()[0]!.click()
      await flushPromises()
      expect(wrapper.getComponent(ElSelect).props('modelValue')).toBe('E01')
      expect(wrapper.text()).toContain('王平（离职）')
      await wrapper.get('.el-select__wrapper').trigger('click')
      await flushPromises()
      expect(rows()).toHaveLength(2)
      await input.setValue('E02')
      await flushPromises()
      expect(rows()).toHaveLength(1)
      expect(rows()[0]!.textContent).toContain('E02')
      await input.setValue('')
      await flushPromises()
      expect(wrapper.getComponent(ElSelect).props('modelValue')).toBe('')
    } finally {
      wrapper.unmount()
    }
  })
})
