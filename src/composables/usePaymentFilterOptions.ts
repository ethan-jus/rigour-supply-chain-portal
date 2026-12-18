import { computed, ref } from 'vue'
import { getPaymentFilterOptions, type RegisterPage, type RegisterEmployee, type PaymentFilterOptions } from '@/api/core/payment-filter-options'
import { departmentTree } from '@/utils/hr-department-tree'
import type { OrderProductFilterSources } from './useOrderProductFilters'

function matchingPeople(rows: RegisterEmployee[], keyword: string) {
  const terms = keyword.trim().toLowerCase().split(/\s+/)
  return rows.filter(row => {
    const text = [row.employeeName, row.employeeCode, ...(row.historicalNames ?? []),
      row.employmentStatus === 'LEFT' ? '离职' : ''].join(' ').toLowerCase()
    return terms.every(term => text.includes(term))
  })
}

/** 回款页不依赖用户具有 HR、CRM 或商品管理权限。 */
export function usePaymentFilterOptions(page: RegisterPage = 'payments') {
  const options = ref<PaymentFilterOptions | null>(null)
  const employeeKeyword = ref('')
  const collectorKeyword = ref('')
  const employeeOptions = computed(() => matchingPeople(options.value?.employees ?? [], employeeKeyword.value))
  const collectorOptions = computed(() => matchingPeople(options.value?.paymentEmployees ?? [], collectorKeyword.value))
  const employeeLoading = ref(false)
  const optionError = ref('')
  let pending: Promise<PaymentFilterOptions> | undefined
  function fetchOptions() {
    if (options.value) return Promise.resolve(options.value)
    if (!pending) pending = getPaymentFilterOptions(page).then(value => {
      optionError.value = ''
      options.value = value
      return value
    }).finally(() => { pending = undefined })
    return pending
  }
  async function loadOptions() {
    employeeLoading.value = true
    try { await fetchOptions() }
    catch (e) { optionError.value = e instanceof Error ? e.message : '筛选条件加载失败' }
    finally { employeeLoading.value = false }
  }
  function searchEmployees(keyword = '') {
    employeeKeyword.value = keyword
    if (!options.value) return loadOptions()
  }
  function searchCollectors(keyword = '') {
    collectorKeyword.value = keyword
    if (!options.value) return loadOptions()
  }
  const productSources: OrderProductFilterSources = {
    async categories(query) {
      const rows = (await fetchOptions()).categories
      return { total: rows.length, items: rows.slice(query.begin, query.begin + query.step) }
    },
    async products(query) {
      const rows = (await fetchOptions()).products.filter(row =>
        (!query.categoryId || String(row.categoryId) === String(query.categoryId))
        && (!query.productIds || query.productIds.map(String).includes(String(row.id)))
        && (!query.productName || row.productName.includes(query.productName))
        && (!query.productCode || row.productCode.toLowerCase().includes(query.productCode.toLowerCase())))
      return { total: rows.length, items: rows.slice(query.begin, query.begin + query.step) }
    },
  }
  return {
    areaTree: computed(() => (options.value?.areas ?? []).map(row => ({ ...row, children: [] }))),
    departmentOptionsTree: computed(() => {
      const tree = departmentTree(options.value?.departments ?? [])
      return tree
    }),
    creatorOptions: computed(() => options.value?.creators ?? []),
    employeeOptions, employeeLoading, optionError, searchEmployees, collectorOptions, searchCollectors,
    loadOptions, productSources,
    areaTreeProps: { value: 'code', label: 'name', children: 'children' },
    departmentTreeProps: { value: 'id', label: 'departmentName', children: 'children' },
    displayProducts: async () => (await fetchOptions()).products,
    departmentLabel: (id?: number | null, name?: string | null) =>
      name?.trim() || options.value?.departments.find(row => String(row.id) === String(id))?.departmentName || (id == null ? '归属待核' : String(id)),
    areaLabel: (code?: string | null, name?: string | null) =>
      name?.trim() || options.value?.areas.find(row => row.code === code)?.name || code || '-',
    employeeLabel: (code?: string | null, name?: string | null) =>
      name?.trim() || options.value?.employees.find(row => row.employeeCode === code)?.employeeName || code || '-',
  }
}
