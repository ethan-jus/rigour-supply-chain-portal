import { ref } from 'vue'

// 大整数 ID 在路由和 API 之间始终使用原字符串。同名记录、分页和排序都不影响定位。
export function validRecordId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) &&
    (value.length < 19 || value <= '9223372036854775807')
}

export function useListLocation<Row>(key: (row: Row) => string | number) {
  const currentId = ref<string | number>('')
  function rowClassName({ row }: { row: Row }) {
    // 商品行可返回数字，门店和来源编号使用字符串。比较时不把长编号转成 JS 数值。
    const id = currentId.value
    return id !== '' && id != null && String(key(row)) === String(id) ? 'located-record-row' : ''
  }
  return { currentId, rowClassName }
}
