import { afterEach, it, expect, vi } from 'vitest'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import ElementPlus from 'element-plus'
import UserView from '@/views/supply-chain/settings/UserView.vue'
import CompactPagination from '@/components/supply/CompactPagination.vue'
import OrderRegisterFilterCard from '@/components/supply/OrderRegisterFilterCard.vue'
import DepartmentSidebar from '@/components/supply/DepartmentSidebar.vue'
import { supplyAccessApi, supplySettingsApi } from '@/api/core/supply-settings'
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 'admin' } }) }))
vi.mock('@/stores/supply-authorization', () => ({
  useSupplyAuthorizationStore: () => ({ can: (code: string) => code === 'supply:role:grant' }),
}))
vi.mock('@/composables/useSupplyPermissions', () => ({
  useSupplyPermissions: () => ({ can: () => false }),
}))
vi.mock('@/stores/navigation', () => ({ useNavigationStore: () => ({ getNavigation: () => [] }) }))
vi.mock('@/api/core/supply-settings', () => ({
  supplySettingsApi: { permissionPreview: vi.fn() },
  supplyAccessApi: {
    members: vi.fn().mockResolvedValue({ items: [], total: 0 }),
    memberRoles: vi.fn().mockResolvedValue([]),
    references: vi.fn().mockResolvedValue([
      { key: '1', name: '总部', parentKey: null },
      { key: '2', name: '杭州', parentKey: '1' },
    ]),
  },
}))
let wrapper: VueWrapper
it('用户列表复用部门树并把父部门过滤传给后端', async () => {
  wrapper = mount(UserView, {
    global: {
      plugins: [createPinia(), ElementPlus],
      stubs: {
        MemberCustomersDrawer: true,
        RoleAssignmentEditor: true,
        ScopeReferencePicker: true,
        ElDrawer: true,
        ElDialog: true,
      },
    },
  })
  await flushPromises()
  vi.mocked(supplyAccessApi.members).mockResolvedValue({
    items: [],
    total: 60,
    page: 1,
    pageSize: 20,
  })
  expect(supplyAccessApi.references).toHaveBeenCalledWith('DEPARTMENT')
  wrapper.getComponent(DepartmentSidebar).vm.$emit('update:modelValue', 1)
  await flushPromises()
  expect(supplyAccessApi.members).toHaveBeenLastCalledWith('', 1, 20, 1, expect.any(Object))
  wrapper.getComponent(DepartmentSidebar).vm.$emit('update:modelValue', null)
  await flushPromises()
  expect(supplyAccessApi.members).toHaveBeenLastCalledWith('', 1, 20, undefined, expect.any(Object))
  await wrapper.get('input[aria-label="员工姓名"]').setValue('王凤')
  await wrapper.get('input[aria-label="岗位"]').setValue('业务')
  const role = wrapper
    .findAllComponents({ name: 'ElSelect' })
    .find((s) => s.props('placeholder') === '角色')!
  role.vm.$emit('update:modelValue', 'role-1')
  wrapper.getComponent(OrderRegisterFilterCard).vm.$emit('search')
  await flushPromises()
  expect(supplyAccessApi.members).toHaveBeenLastCalledWith('', 1, 20, undefined, {
    employeeName: '王凤',
    positionName: '业务',
    roleId: 'role-1',
  })
  wrapper.getComponent(CompactPagination).vm.$emit('update:currentPage', 2)
  wrapper.getComponent(CompactPagination).vm.$emit('current-change', 2)
  await flushPromises()
  expect(supplyAccessApi.members).toHaveBeenLastCalledWith(
    '',
    2,
    20,
    undefined,
    expect.objectContaining({ employeeName: '王凤', roleId: 'role-1' }),
  )
  wrapper.getComponent(OrderRegisterFilterCard).vm.$emit('reset')
  await flushPromises()
  expect(supplyAccessApi.members).toHaveBeenLastCalledWith('', 1, 20, undefined, {
    roleId: undefined,
    employeeName: undefined,
    positionName: undefined,
  })
})
it('权限预览按登录成员展示授权根和下级，不显示其他分支', async () => {
  vi.mocked(supplyAccessApi.members).mockResolvedValueOnce({
    items: [{ id: 'leader', username: 'leader', roles: [{ roleId: 'manager' }] }],
    total: 1, page: 1, pageSize: 20,
  } as Awaited<ReturnType<typeof supplyAccessApi.members>>)
  vi.mocked(supplyAccessApi.references).mockResolvedValueOnce([
    { key: '1', name: '授权战区', parentKey: null },
    { key: '2', name: '下级城市', parentKey: '1' },
    { key: '3', name: '其他战区', parentKey: null },
  ] as Awaited<ReturnType<typeof supplyAccessApi.references>>)
  vi.mocked(supplySettingsApi.permissionPreview).mockResolvedValueOnce({
    userId: 'leader', username: 'leader', permissions: ['analytics:dashboard:read'],
    policy: { employeeCode: 'A', functionAllowed: true, clauses: [{
      roleId: 'manager', objectType: 'ANALYTICS', scopeMode: 'DEPARTMENT',
      departments: { mode: 'SPECIFIED', references: ['1'] }, includeDescendants: true,
    }] },
  } as Awaited<ReturnType<typeof supplySettingsApi.permissionPreview>>)
  wrapper = mount(UserView, {
    global: {
      plugins: [createPinia(), ElementPlus],
      stubs: { MemberCustomersDrawer: true, ElDrawer: true, ElDialog: { template: '<section><slot /></section>' } },
    },
  })
  await flushPromises()
  await wrapper.findAll('button').find(button => button.text() === '权限预览')!.trigger('click')
  await flushPromises()
  const dialog = wrapper.findAll('section').find(s => s.attributes('title') === '供应链权限预览')!
  expect(dialog.text()).toContain('授权战区（含下级）')
  expect(dialog.text()).toContain('下级城市')
  expect(dialog.text()).not.toContain('其他战区')
})
afterEach(() => wrapper?.unmount())
