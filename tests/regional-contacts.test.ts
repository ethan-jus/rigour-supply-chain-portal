import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import RegionalContacts from '@/views/supply-chain/bi/components/RegionalContacts.vue'
import ElementPlus from 'element-plus'
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), hasPermission: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => api }))
const groups = ['甲', '乙', '丙', '丁', '戊'].map((name, i) => ({
  name: name + '组',
  leader: '示例' + name,
  cities: [String(610100 + i)],
}))
const report = {
  configured: true,
  plan: { revision: 1, groups, assignments: {} },
  directory: {
    cities: { 610100: '西安', 610101: '南京', 610102: '杭州', 610103: '武汉', 610104: '深圳' },
    parents: {},
    departments: { 3: '西安战区', 9: '西安一队', 11: '销售组' },
    parentDepartments: { 3: ['610100'], 9: ['610100'] },
    unmatched: [],
    members: [
      {
        id: '7',
        departmentId: '11',
        path: ['3', '9', '11'],
        name: '销售小林',
        department: '西安',
        city: '610100',
        options: ['610100'],
      },
    ],
  },
  counts: {
    national: 3,
    departments: { 3: 3, 9: 2 },
    sales: { 7: 2 },
    cities: { 610100: 2 },
    groups: { 0: 2, 1: 2, 2: 0, 3: 0, 4: 0 },
  },
}
function render() {
  return mount(RegionalContacts, { global: { plugins: [ElementPlus] } })
}
it('全国取独立去重结果，展开城市展示销售，读权限不允许改组', async () => {
  api.get.mockResolvedValue(report)
  api.hasPermission.mockReturnValue(false)
  const page = render()
  await flushPromises()
  expect(page.get('.summary strong').text()).toBe('3 人')
  expect(page.findAll('.cards section')).toHaveLength(5)
  expect(page.get('.cards section').text()).toContain('示例甲')
  expect(page.text()).toContain('西安战区（含下级）')
  expect(page.text()).toContain('西安一队（含下级）')
  expect(page.text()).not.toContain('销售组（含下级）')
  expect(page.get('.seller').text()).toContain('销售小林2 人')
  expect(page.text()).toContain('0 人')
  expect(page.text()).not.toContain('设置经营大区')
  expect(page.findAll('input[type=number]')).toHaveLength(0)
  page.unmount()
})
it('空覆盖不作零，配置只提交分组和版本，不提交人数', async () => {
  api.hasPermission.mockReturnValue(true)
  api.get.mockResolvedValue({
    ...report,
    counts: { departments: {}, sales: {}, cities: {}, groups: {}, national: null },
  })
  api.post.mockResolvedValue(false)
  const page = render()
  await flushPromises()
  expect(page.get('.summary strong').text()).toBe('待同步')
  await page.get('header .el-button--primary').trigger('click')
  await page.get('form').trigger('submit')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(
    '/analytics/supply/dashboard/regional-reach',
    report.plan,
    expect.anything(),
  )
  expect(page.text()).toContain('分组或组织已变化')
  page.unmount()
})
it('加载分组自动加入父部门的子城市，并保留双负责人', async () => {
  api.get.mockResolvedValue({
    ...report,
    directory: {
      ...report.directory,
      cities: { ...report.directory.cities, 620100: '兰州', 620200: '嘉峪关' },
      parents: { 620200: '620100', 620100: '610100' },
    },
  })
  api.hasPermission.mockReturnValue(true)
  const page = render()
  await flushPromises()
  await page.get('header .el-button--primary').trigger('click')
  const input = page.get('input[type=file]')
  const rows = groups.map((g, i) => ({
    ...g,
    leader: i === 2 ? '甲、乙' : g.leader,
    cities: [Object.values(report.directory.cities)[i]],
  }))
  Object.defineProperty(input.element, 'files', {
    value: [{ text: async () => JSON.stringify(rows) }],
  })
  await input.trigger('change')
  await flushPromises()
  expect(page.text()).toContain('随父部门纳入 · 兰州')
  await page.get('form').trigger('submit')
  await flushPromises()
  const submitted = api.post.mock.calls.at(-1)![1]
  expect(submitted.groups[0].cities).toEqual(['610100', '620100', '620200'])
  expect(submitted.groups[2].leader).toEqual('甲、乙')
  rows[1].cities.push('兰州')
  await input.trigger('change')
  await flushPromises()
  expect(page.text()).toContain('以下城市须与父部门同组。兰州')
  expect(page.get('form .el-button--primary').attributes('disabled')).toBeDefined()
  page.unmount()
})

it('同战区合并部门可不选单城，门店和人数分别显示', async () => {
  api.hasPermission.mockReturnValue(true)
  api.get.mockResolvedValue({
    ...report,
    plan: {
      ...report.plan,
      groups: groups.map((g, i) => (i === 4 ? { ...g, cities: [...g.cities, '610105'] } : g)),
    },
    directory: {
      ...report.directory,
      cities: { ...report.directory.cities, 610105: '中山' },
      departments: { ...report.directory.departments, 11: '深圳/中山' },
      members: [{ ...report.directory.members[0], city: null, options: ['610104', '610105'] }],
    },
    counts: {
      ...report.counts,
      cities: { 'dept:11': 2 },
      stores: {
        firstOnly: true,
        national: 1,
        unlinkedCustomers: 1,
        departments: {},
        cities: { 'dept:11': 1 },
        sales: { 7: 1 },
        groups: { 4: 1 },
      },
    },
  })
  const page = render()
  await flushPromises()
  expect(page.text()).toContain('深圳/中山（未拆分）')
  expect(page.text()).toContain('历史首次企微添加时间')
  expect(page.text()).toContain('2 人 · 1 家')
  expect(page.text()).toContain('1 位客户尚未关联')
  expect(page.text()).toContain('合并统计')
  await page.get('header .el-button--primary').trigger('click')
  expect(page.get('button[type=submit]').attributes('disabled')).toBeUndefined()
  page.unmount()
})

it('管理端保留待核销售及订单、回款提示，零客户的销售仍算已同步', async () => {
  const seller = report.directory.members[0]!
  api.get.mockResolvedValue({
    ...report,
    directory: { ...report.directory, members: [seller, { ...seller, id: '8', name: '待核员工' }] },
    counts: { ...report.counts, sales: { 7: 0 }, observedAt: Date.parse('2026-12-22T01:00:00Z') },
    quality: { syncedAt: '2026-12-22T02:15:00Z', ordersIncomplete: true, paymentsIncomplete: true },
  })
  const page = render()
  await flushPromises()
  const summary = page.get('.summary').text()
  expect(summary).toContain('待核员工（西安）')
  expect(summary).not.toContain('销售小林')
  expect(summary).toContain('部分订货编码或区域待核对')
  expect(summary).toContain('部分回款区域待核对')
  expect(summary).toContain('TOP 1 只比较已归属五区的数据')
  expect(summary).not.toContain('暂不排名')
  expect(summary).toContain('10:15:00')
  expect(summary).toContain('09:00:00')
  page.unmount()
})
