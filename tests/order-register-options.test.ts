import { describe, expect, it, vi } from 'vitest'
import { usePaymentFilterOptions } from '@/composables/usePaymentFilterOptions'
import { getPaymentFilterOptions } from '@/api/core/payment-filter-options'

vi.mock('@/api/core/payment-filter-options', () => ({ getPaymentFilterOptions: vi.fn() }))

describe('台账菜单内的筛选', () => {
  it.each(['orders', 'lines', 'payments'] as const)('%s 按姓名、曾用名、离职状态和工号搜索，按编码区分同名人员', async page => {
    const departed = { employeeCode: 'E01', employeeName: '王平', regionCode: null, employmentStatus: 'LEFT', historicalNames: ['王小平'] }
    vi.mocked(getPaymentFilterOptions).mockResolvedValue({
      areas: [], departments: [], creators: [], categories: [], products: [],
      employees: [departed, { ...departed, employeeCode: 'E02', employmentStatus: 'ACTIVE', historicalNames: [] }],
      paymentEmployees: [{ ...departed, employeeCode: 'C01' }],
    })
    const filters = usePaymentFilterOptions(page)
    await filters.loadOptions()
    for (const text of ['王小平', ' e01 ', '离职', '王平 离职']) {
      await filters.searchEmployees(text)
      expect(filters.employeeOptions.value.map(item => item.employeeCode)).toEqual(['E01'])
    }
    await filters.searchCollectors('离职')
    expect(filters.collectorOptions.value.map(item => item.employeeCode)).toEqual(['C01'])
    await filters.searchEmployees('王平')
    expect(filters.employeeOptions.value.map(item => item.employeeCode)).toEqual(['E01', 'E02'])
    await filters.searchEmployees('')
    expect(filters.employeeOptions.value).toHaveLength(2)
  })

  it('商品明细只请求本页选项，历史销售与跨市回款人分别可选', async () => {
    vi.mocked(getPaymentFilterOptions).mockResolvedValue({
      areas: [{ code: 'SZ', name: '苏州' }],
      departments: [{ id: 20, parentId: 1, departmentName: '无锡市部', sortOrder: 0 }],
      employees: [{ employeeCode: 'ZS', employeeName: '张三', regionCode: 'SZ' }],
      paymentEmployees: [{ employeeCode: 'LS', employeeName: '李四', regionCode: null }],
      creators: [], categories: [], products: [{id:'71', productCode:'A',productName:'商品A',categoryId:null,variants:[]}],
    })
    const filters=usePaymentFilterOptions('lines')
    await filters.loadOptions()
    expect(getPaymentFilterOptions).toHaveBeenCalledWith('lines')
    expect(filters.departmentOptionsTree.value.map(row => row.id)).toEqual([20])
    await filters.searchEmployees('张')
    expect(filters.employeeOptions.value.map(row => row.employeeCode)).toEqual(['ZS'])
    await filters.searchCollectors('李')
    expect(filters.collectorOptions.value.map(row => row.employeeCode)).toEqual(['LS'])
    expect((await filters.productSources.products({begin:0,step:20,productCode:'A'})).items).toHaveLength(1)
  })
})
