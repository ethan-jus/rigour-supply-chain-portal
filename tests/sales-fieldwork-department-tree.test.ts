import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElTreeSelect } from 'element-plus'
import { expect, it, vi } from 'vitest'
import FieldworkDepartmentSelect from '@/views/supply-chain/sales/FieldworkDepartmentSelect.vue'

it('使用部门编号重建三级树，同名城市保留各自父级，父部门可以独立选择', async () => {
  const changed = vi.fn()
  const page = mount(FieldworkDepartmentSelect, {
    props: {
      departments: [
        { id: '4', name: '一组', parentId: '2' },
        { id: '2', name: '城区', parentId: '1' },
        { id: '1', name: '北区', parentId: null },
        { id: '3', name: '城区', parentId: '5' },
        { id: '5', name: '南区', parentId: null },
      ],
    },
    attrs: { onChange: changed, teleported: false },
    global: { plugins: [ElementPlus] },
  })
  try {
    await page.get('.el-select__wrapper').trigger('click')
    await flushPromises()
    const roots = page.findAll('.el-tree > .el-tree-node')
    expect(roots.map((root) => root.get('[role="option"]').text())).toEqual(['北区', '南区'])
    expect(roots[0]!.findAll('[role="option"]').map((n) => n.text())).toEqual([
      '北区',
      '城区',
      '一组',
    ])
    expect(roots[1]!.findAll('[role="option"]').map((n) => n.text())).toEqual(['南区', '城区'])
    await roots[0]!.get('.el-tree-node__content').trigger('click')
    await flushPromises()
    expect(page.emitted('update:modelValue')?.at(-1)).toEqual(['1'])
    expect(changed).toHaveBeenCalledWith('1')
    expect(page.getComponent(ElTreeSelect).props('clearable')).toBe(true)
  } finally {
    page.unmount()
  }
})
