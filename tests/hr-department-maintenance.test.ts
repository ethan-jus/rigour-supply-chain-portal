import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElMessageBox, ElTreeSelect } from 'element-plus'
import { toast } from '@/utils/feedback'
import { createPinia, setActivePinia } from 'pinia'
import { defineComponent, h } from 'vue'
import DepartmentView from '@/views/supply-chain/hr/HrDepartmentManagementView.vue'
import { hrOrganizationApi, type HrDepartment } from '@/api/core/hr'
import {
  departmentTree,
  filterDepartmentTree,
  departmentParentTree,
  departmentScopeTree,
} from '@/utils/hr-department-tree'
const permission = vi.hoisted(() => ({ write: true }))

describe('规则适用部门组织树', () => {
  const departments = [
    { id: 1, parentId: null, name: '公司', sortOrder: 0 },
    { id: 2, parentId: 1, name: '销售部', sortOrder: 0 },
    { id: 3, parentId: 2, name: '武汉市', sortOrder: 0 },
    { id: 4, parentId: 1, name: '财务部', sortOrder: 1 },
  ]
  it('保留真实祖先且不把祖先或其他分支当作已选部门', () => {
    const tree = departmentScopeTree(departments, [3])
    expect(tree[0]?.selected).toBe(false)
    expect(tree[0]?.children).toHaveLength(1)
    expect(tree[0]?.children[0]?.selected).toBe(false)
    expect(tree[0]?.children[0]?.children[0]).toMatchObject({ id: 3, selected: true })
  })
  it('选择父部门不自动扩大到它的全部下级，历史缺失部门仍可辨认', () => {
    const tree = departmentScopeTree(departments, [2, 99])
    expect(tree[0]?.children[0]?.children).toEqual([])
    expect(tree[1]).toMatchObject({ id: 99, selected: true, name: '未匹配部门（99）' })
  })
  it('层级循环明确报错，不构造虚假的上下级关系', () => {
    expect(() =>
      departmentScopeTree([{ ...departments[0]!, parentId: 2 }, departments[1]!], [2]),
    ).toThrow('部门层级存在循环')
  })
})
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: () => permission.write }),
}))
vi.mock('@/api/core/hr', () => ({
  getHrEmployees: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  hrOrganizationApi: { departments: vi.fn(), saveDepartment: vi.fn(), deleteDepartment: vi.fn() },
}))
vi.mock('@/stores/navigation', () => ({ useNavigationStore: () => ({ getNavigation: () => [] }) }))
let rows: HrDepartment[], wrapper: VueWrapper | undefined
const row = (
  id: number,
  name: string,
  parentId: number | null = null,
  sortOrder = 0,
): HrDepartment => ({
  id,
  departmentName: name,
  parentId,
  sortOrder,
  departmentCode: `DEP${id}`,
  statusCode: 'ACTIVE',
  revision: 1,
  leaderName: null,
  contactPhone: null,
  establishedDate: null,
  createdTime: '2026-09-16T02:00:00Z',
  createdBy: 'user-1',
  createdByName: '管理员',
  updatedTime: '2026-09-16T02:00:00Z',
  updatedBy: 'user-1',
  updatedByName: '管理员',
})
const Dialog = defineComponent({
  props: ['modelValue', 'title'],
  setup:
    (p, { slots }) =>
    () =>
      p.modelValue
        ? h('aside', { role: 'dialog' }, [h('h2', p.title), slots.default?.(), slots.footer?.()])
        : null,
})
const button = (name: string) => wrapper!.findAll('button').find((b) => b.text() === name)!
async function render() {
  wrapper = mount(DepartmentView, {
    attachTo: document.body,
    global: { plugins: [createPinia(), ElementPlus], stubs: { ElDialog: Dialog } },
  })
  await flushPromises()
  return wrapper
}
beforeEach(() => {
  vi.restoreAllMocks()
  vi.clearAllMocks()
  setActivePinia(createPinia())
  permission.write = true
  rows = [row(1, '瑞盖'), row(2, '销售部', 1), row(3, '杭州市', 2), row(4, '财务部', 1, 10)]
  vi.mocked(hrOrganizationApi.departments).mockImplementation(async () =>
    rows.map((r) => ({ ...r })),
  )
  vi.spyOn(toast, 'success').mockReturnValue({ close: vi.fn() })
  vi.spyOn(toast, 'warning').mockReturnValue({ close: vi.fn() })
  vi.spyOn(toast, 'error').mockReturnValue({ close: vi.fn() })
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(
    'confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>,
  )
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  document.body.innerHTML = ''
})

describe('部门维护：真实表格与表单交互', () => {
  it('同级先按排序值再按设立日期，父级沿用下级最早日期且过滤时保持该日期', async () => {
    rows = [
      row(1, '总部'),
      row(2, '待设立区', 1, 5),
      { ...row(3, '东区', 1, 5), establishedDate: '2021-07-01' },
      row(4, '西区', 1, 5),
      { ...row(5, '西区一组', 4, 1), establishedDate: '2022-06-01' },
      { ...row(6, '西区二组', 4, 2), establishedDate: '2024-10-01' },
      { ...row(7, '西区一组分部', 5), establishedDate: '2020-03-01' },
      { ...row(8, '优先区', 1, 4), establishedDate: '2025-12-01' },
    ]
    await render()
    const names = wrapper!.findAll('tr.el-table__row').map((r) => r.get('.department-name').text())
    expect(names).toEqual([
      '总部', '优先区', '西区', '西区一组', '西区一组分部', '西区二组', '东区', '待设立区',
    ])
    const byName = (name: string) =>
      wrapper!.findAll('tr.el-table__row').find((r) => r.get('.department-name').text() === name)!
    expect(byName('西区').text()).toContain('2020-03-01')
    expect(byName('西区一组').text()).toContain('2022-06-01')

    await wrapper!.get('input[aria-label="部门名称筛选"]').setValue('西区二组')
    await flushPromises()
    expect(byName('西区').text()).toContain('2020-03-01')
    await byName('西区').get('button[aria-label="查看西区详情，部门编码 DEP4"]').trigger('click')
    await flushPromises()
    expect(wrapper!.get('[role="dialog"]').text()).toMatch(/2020-03-01\s*（取自下级）/)
    wrapper!
      .findAllComponents(Dialog)
      .find((dialog) => dialog.props('title') === '部门详情')!
      .vm.$emit('close')
    await flushPromises()
    await byName('西区')
      .findAll('button')
      .find((b) => b.text() === '编辑')!
      .trigger('click')
    await flushPromises()
    expect(wrapper!.getComponent({ name: 'ElDatePicker' }).props('modelValue')).toBeNull()
  })

  it('展示多级部门并可展开收起，搜索子部门保留祖先链', async () => {
    await render()
    const headers = wrapper!.findAll('.el-table__header th').map((cell) => cell.text())
    const visibleRows = wrapper!.findAll('tr.el-table__row').filter((r) => r.isVisible())
    expect(headers).toEqual(expect.arrayContaining(['设立时间', '排序']))
    expect(visibleRows[0]!.findAll('td')[headers.indexOf('排序')]!.text()).toBe('0')
    const finance = visibleRows.find((r) => r.text().includes('财务部'))!
    expect(finance.findAll('td')[headers.indexOf('排序')]!.text()).toBe('10')
    expect(finance.findAll('td')[headers.indexOf('设立时间')]!.text()).toBe('-')
    expect(visibleRows).toHaveLength(4)
    await button('收起全部').trigger('click')
    await flushPromises()
    expect(wrapper!.findAll('tr.el-table__row').filter((r) => r.isVisible())).toHaveLength(1)
    await button('展开全部').trigger('click')
    await flushPromises()
    expect(wrapper!.findAll('tr.el-table__row').filter((r) => r.isVisible())).toHaveLength(4)
    await wrapper!.get('input[aria-label="部门名称筛选"]').setValue('杭州')
    await flushPromises()
    const content = wrapper!.get('.el-table').text()
    expect(content).toContain('瑞盖')
    expect(content).toContain('销售部')
    expect(content).toContain('杭州市')
    expect(content).not.toContain('财务部')
  })
  it('新增子部门保存后清除筛选，读取服务端列表并展示新节点', async () => {
    vi.mocked(hrOrganizationApi.saveDepartment).mockImplementation(async (_id, c) => {
      const saved = { ...row(5, c.departmentName, c.parentId), ...c, revision: 1 }
      rows.push(saved)
      return saved
    })
    await render()
    await wrapper!.get('input[aria-label="部门名称筛选"]').setValue('杭州')
    await flushPromises()
    const target = wrapper!.findAll('tr.el-table__row').find((r) => r.text().includes('杭州市'))!
    await target
      .findAll('button')
      .find((b) => b.text() === '新增子部门')!
      .trigger('click')
    await wrapper!.get('input[placeholder="例如：销售部、浙江区域、杭州市"]').setValue('西湖销售组')
    await button('确定').trigger('click')
    await flushPromises()
    expect(hrOrganizationApi.saveDepartment).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ parentId: 3, departmentName: '西湖销售组', revision: 0 }),
    )
    expect(
      (wrapper!.get('input[aria-label="部门名称筛选"]').element as HTMLInputElement).value,
    ).toBe('')
    expect(wrapper!.get('.el-table').text()).toContain('西湖销售组')
    expect(wrapper!.find('[role="dialog"]').exists()).toBe(false)
    expect(toast.success).toHaveBeenCalledWith('部门已保存')
  })
  it('从负责人展示联系电话，点击编码查看详情，保存时只提交部门可维护字段', async () => {
    vi.mocked(hrOrganizationApi.saveDepartment).mockImplementation(async (_id, command) => {
      const saved = { ...row(5, command.departmentName), ...command, contactPhone: '13800000001', revision: 1 }
      rows.push(saved)
      return saved
    })
    await render()
    await button('新增').trigger('click')
    await wrapper!.get('input[placeholder="例如：销售部、浙江区域、杭州市"]').setValue('运营部')
    wrapper!
      .findAllComponents({ name: 'ElSelect' })
      .find((c) => c.props('placeholder') === '搜索并选择在职员工')!
      .vm.$emit('update:modelValue', 'EMP1')
    expect(wrapper!.find('input[placeholder="请输入联系电话"]').exists()).toBe(false)
    wrapper!.getComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', '2020-05-06')
    await button('确定').trigger('click')
    await flushPromises()
    const command = vi.mocked(hrOrganizationApi.saveDepartment).mock.calls[0][1]
    expect(command).toMatchObject({
      leaderEmployeeCode: 'EMP1',
      establishedDate: '2020-05-06',
    })
    expect(command).not.toHaveProperty('contactPhone')
    expect(command).not.toHaveProperty('createdBy')
    expect(command).not.toHaveProperty('updatedBy')
    expect(command).not.toHaveProperty('createdTime')
    const readonlyRow = wrapper!
      .findAll('tr.el-table__row')
      .find((r) => r.text().includes('运营部'))!
    expect(readonlyRow.text()).toContain('2020-05-06')
    expect(readonlyRow.text()).toContain('13800000001')
    expect(readonlyRow.findAll('button').some((b) => b.text() === '查看')).toBe(false)
    await readonlyRow
      .get('button[aria-label="查看运营部详情，部门编码 DEP5"]')
      .trigger('click')
    await flushPromises()
    const readonlyDialog = wrapper!.get('[role="dialog"]')
    expect(readonlyDialog.text()).toContain('13800000001')
    expect(readonlyDialog.text()).toContain('2020-05-06')
    expect(readonlyDialog.text()).toContain('管理员')
    expect(readonlyDialog.findAll('input, textarea')).toHaveLength(0)
    wrapper!
      .findAllComponents(Dialog)
      .find((dialog) => dialog.props('title') === '部门详情')!
      .vm.$emit('close')
    await flushPromises()
    const savedRow = wrapper!.findAll('tr.el-table__row').find((r) => r.text().includes('运营部'))!
    await savedRow
      .findAll('button')
      .find((b) => b.text() === '编辑')!
      .trigger('click')
    await flushPromises()
    expect(wrapper!.get('[role="dialog"]').text()).toContain('创建时间')
    expect(wrapper!.get('[role="dialog"]').text()).toContain('管理员')
    expect(
      wrapper!
        .findAllComponents({ name: 'ElSelect' })
        .find((c) => c.props('placeholder') === '搜索并选择在职员工')!
        .props('modelValue'),
    ).toBe('EMP1')
  })
  it('保存失败保留表单和服务端错误，不假报成功', async () => {
    vi.mocked(hrOrganizationApi.saveDepartment).mockRejectedValue({
      code: 'NOT_FOUND',
      message: '资源不存在',
    })
    await render()
    await button('新增').trigger('click')
    await wrapper!.get('input[placeholder="例如：销售部、浙江区域、杭州市"]').setValue('区域部')
    await button('确定').trigger('click')
    await flushPromises()
    expect(wrapper!.get('[role="dialog"]').text()).toContain('资源不存在')
    expect(toast.success).not.toHaveBeenCalled()
  })
  it('保存成功但重读失败：保留真实返回记录并提示已保存，避免重复新增', async () => {
    await render()
    await button('新增').trigger('click')
    vi.mocked(hrOrganizationApi.saveDepartment).mockResolvedValue(row(5, '区域部'))
    vi.mocked(hrOrganizationApi.departments).mockRejectedValue({ message: 'HR 服务暂不可用' })
    await wrapper!.get('input[placeholder="例如：销售部、浙江区域、杭州市"]').setValue('区域部')
    await button('确定').trigger('click')
    await flushPromises()
    expect(wrapper!.text()).toContain('部门已保存，但列表未完成更新')
    expect(wrapper!.get('.el-table').text()).toContain('区域部')
    expect(toast.success).not.toHaveBeenCalled()
    expect(wrapper!.find('[role="dialog"]').exists()).toBe(false)
  })
  it('加载失败展示明确错误，不能显示成正常空列表', async () => {
    vi.mocked(hrOrganizationApi.departments).mockRejectedValue({ message: '资源不存在' })
    await render()
    expect(wrapper!.get('.el-alert').text()).toContain('资源不存在')
    expect(wrapper!.text()).not.toContain('还没有部门')
  })
  it('编辑保留版本；自身和后代不能作为上级', async () => {
    await render()
    const target = wrapper!.findAll('tr.el-table__row').find((r) => r.text().includes('销售部'))!
    await target
      .findAll('button')
      .find((b) => b.text() === '编辑')!
      .trigger('click')
    await flushPromises()
    const data = wrapper!.findComponent(ElTreeSelect).props('data') as ReturnType<
      typeof departmentParentTree
    >
    expect(data[0]!.disabled).toBe(false)
    expect(data[0]!.children[0]).toMatchObject({ id: 2, disabled: true })
    expect(data[0]!.children[0]!.children[0]).toMatchObject({ id: 3, disabled: true })
    vi.mocked(hrOrganizationApi.saveDepartment).mockResolvedValue({
      ...rows[1]!,
      departmentName: '销售中心',
      revision: 2,
    })
    await wrapper!.get('input[placeholder="例如：销售部、浙江区域、杭州市"]').setValue('销售中心')
    await button('确定').trigger('click')
    await flushPromises()
    expect(hrOrganizationApi.saveDepartment).toHaveBeenCalledWith(
      2,
      expect.objectContaining({ revision: 1, parentId: 1 }),
    )
  })
  it('无写权限只显示组织树，不显示维护入口', async () => {
    permission.write = false
    await render()
    expect(button('新增')).toBeUndefined()
    expect(button('编辑')).toBeUndefined()
    expect(button('删除')).toBeUndefined()
    expect(wrapper!.text()).toContain('杭州市')
  })
  it('正常的叶子部门经确认后可以永久删除', async () => {
    rows = [row(3, '合肥')]
    vi.mocked(hrOrganizationApi.deleteDepartment).mockImplementationOnce(async () => { rows = [] })
    await render()
    await button('删除').trigger('click')
    await flushPromises()
    expect(ElMessageBox.confirm).toHaveBeenCalledWith(expect.stringContaining('合肥”（DEP3）'), '删除部门', expect.anything())
    expect(hrOrganizationApi.deleteDepartment).toHaveBeenCalledWith(3, 1)
    expect(wrapper!.text()).not.toContain('合肥')
  })
  it('取消删除时保留原记录', async () => {
    rows = [row(3, '合肥')]
    vi.mocked(ElMessageBox.confirm).mockRejectedValueOnce('cancel')
    await render()
    await button('删除').trigger('click')
    await flushPromises()
    expect(hrOrganizationApi.deleteDepartment).not.toHaveBeenCalled()
    expect(wrapper!.text()).toContain('合肥')
  })
})
describe('部门层级边界', () => {
  it('搜索上级时保留整个匹配分支，并按排序值展示同级', () => {
    const tree = departmentTree([
      row(1, '总部'),
      row(2, '浙江', 1, 10),
      row(3, '杭州', 2),
      row(4, '北京', 1, 1),
    ])
    expect(tree[0]!.children.map((n) => n.id)).toEqual([4, 2])
    expect(filterDepartmentTree(tree, '浙江')[0]!.children[0]!.children[0]!.departmentName).toBe(
      '杭州',
    )
  })
  it('循环层级给出明确错误而不是渲染空树', () => {
    expect(() => departmentTree([row(1, '甲', 2), row(2, '乙', 1)])).toThrow('部门层级存在循环')
  })
})
