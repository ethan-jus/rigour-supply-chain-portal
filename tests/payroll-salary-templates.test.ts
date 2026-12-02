import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import ElementPlus from 'element-plus'
import PayrollSalaryTemplatePanel from '@/views/supply-chain/hr/components/PayrollSalaryTemplatePanel.vue'
import PayrollSalaryEditor from '@/views/supply-chain/hr/components/PayrollSalaryEditor.vue'
import PayrollPersonalPolicyEditor from '@/views/supply-chain/hr/components/PayrollPersonalPolicyEditor.vue'
import {
  getHrEmployees,
  hrOrganizationApi,
  type HrAssignment,
  type HrEmployeeRecord,
} from '@/api/core/hr'
import type { PayrollSalaryTemplate } from '@/api/core/payroll-scheme/salary-templates'
import type { PayrollComponentVersionView } from '@/api/core/payroll-scheme/models/PayrollComponentVersionView'
import { businessMonth } from '@/utils/business-date'
import { newPayrollScheme } from '@/utils/payroll-scheme'

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: client }))
vi.mock('@/api/core/hr', () => ({
  getHrEmployees: vi.fn(),
  hrOrganizationApi: { assignments: vi.fn() },
}))

const dialog = defineComponent({
  props: ['modelValue'],
  setup:
    (props, { slots }) =>
    () =>
      props.modelValue ? h('div', { role: 'dialog' }, [slots.default?.(), slots.footer?.()]) : null,
})

const department = (id: number, departmentName: string, parentId: number | null = null) => ({
  id,
  departmentName,
  parentId,
  sortOrder: 0,
  statusCode: 'ACTIVE',
})
const templates: PayrollSalaryTemplate[] = [
  {
    id: 'template-1',
    departmentId: 34,
    name: '无锡销售',
    role: 'SALES',
    version: 1,
    baseSalary: { mode: 'FIXED', fixedAmount: 4200, tiers: [], firstMonthTier: 'BRONZE' },
    performanceBase: 1200,
    proration: { base: 'NONE', performance: 'NONE', allowance: 'NONE' },
  },
]
const allowancePlan = (
  id: string,
  departmentId = 34,
  effectiveFrom = '2000-01-01',
  effectiveTo = '9999-12-31',
): PayrollComponentVersionView => ({
  id,
  ruleId: id,
  ruleCode: id,
  version: 1,
  reason: '',
  createdBy: '',
  createdTime: '',
  definition: {
    name: id,
    kind: 'ALLOWANCE',
    role: 'SALES',
    departmentIds: [departmentId],
    effectiveFrom,
    effectiveTo,
    salary: null,
    performance: null,
    commission: null,
    calendar: null,
    allowance: { items: [{ code: 'TRANSPORT', name: '交通补贴', amount: 750 }], proration: 'NONE' },
    employeeCodes: [],
  },
})
const preview = {
  rows: [
    {
      employeeCode: 'EMP01',
      employeeName: '缺薪资员工',
      status: 'CREATE',
      message: null,
      currentVersionId: null,
    },
    {
      employeeCode: 'EMP02',
      employeeName: '已有薪资员工',
      status: 'UPDATE',
      message: null,
      currentVersionId: 'current-salary-2',
      currentBaseSalary: { ...templates[0]!.baseSalary, fixedAmount: 3800 },
      currentPerformanceBase: 1000,
    },
    {
      employeeCode: 'EMP03',
      employeeName: '不可应用员工',
      status: 'BLOCKED',
      message: '已有已确认工资',
      currentVersionId: 'current-salary-3',
    },
  ],
}

function mountPanel(defaultDepartmentId: number | null = 34) {
  return mount(PayrollSalaryTemplatePanel, {
    props: {
      modelValue: true,
      defaultDepartmentId,
      departments: [
        department(12, '苏州战区'),
        department(34, '无锡市', 12),
        department(35, '宁波市'),
      ],
    },
    global: { plugins: [ElementPlus], stubs: { ElDialog: dialog } },
  })
}

function button(wrapper: VueWrapper, label: string) {
  const item = wrapper.findAll('button').find((candidate) => candidate.text() === label)
  if (!item) throw new Error(`未找到按钮 ${label}`)
  return item
}

function setupPreview() {
  client.post.mockImplementation(async (url) =>
    url.endsWith('/preview') ? preview : { created: 1, updated: 0 },
  )
}

beforeEach(() => {
  client.get
    .mockReset()
    .mockImplementation(async (url) => (url.endsWith('/components') ? [] : templates))
  client.post.mockReset()
  HTMLElement.prototype.scrollIntoView = vi.fn()
})

describe('批量设置薪资标准', () => {
  it('保留超过一批的全部预检名单，最多提交 100 人', async () => {
    const rows = Array.from({ length: 101 }, (_, index) => ({
      employeeCode: `EMP${index + 1}`,
      employeeName: `员工 ${index + 1}`,
      status: 'CREATE',
      message: null,
      currentVersionId: null,
    }))
    client.post.mockResolvedValueOnce({ rows }).mockResolvedValueOnce({ created: 100, updated: 0 })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('可新建 101 人')
    expect(wrapper.text()).toContain('已选 100 人')
    expect(wrapper.text()).toContain('每批最多应用 100 人')
    await button(wrapper, '确认应用').trigger('click')
    await flushPromises()
    const selections = client.post.mock.calls[1]?.[1].selections
    expect(selections).toHaveLength(100)
    expect(selections.at(-1)).toEqual({ employeeCode: 'EMP100', expectedVersionId: null })
    wrapper.unmount()
  })

  it('按选中的精确城市部门加载模板，预检后只默认勾选缺标准的人员', async () => {
    setupPreview()
    const wrapper = mountPanel()
    await flushPromises()
    expect(client.get).toHaveBeenCalledExactlyOnceWith('/hr/payroll/salary-templates', {
      params: { departmentId: 34 },
      stayOnUnauthorized: true,
      errorFeedback: 'inline',
    })
    expect(client.post).not.toHaveBeenCalled()
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[0]?.slice(0, 2)).toEqual([
      '/hr/payroll/salary-templates/template-1/preview',
      { month: businessMonth(new Date()) },
    ])
    expect(wrapper.text()).toContain('已有已确认工资')
    expect(wrapper.text()).toContain('已选 1 人（含调整 0 人）')
    expect(wrapper.html()).toMatch(
      /勾选不可应用员工（EMP03）[^>]*disabled|disabled[^>]*勾选不可应用员工（EMP03）/,
    )
    await button(wrapper, '确认应用').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[1]?.slice(0, 2)).toEqual([
      '/hr/payroll/salary-templates/template-1/apply',
      {
        month: businessMonth(new Date()),
        requestId: expect.any(String),
        selections: [{ employeeCode: 'EMP01', expectedVersionId: null }],
      },
    ])
    expect(wrapper.text()).toContain('已新建 1 人的薪资标准，已调整 0 人')
    expect(wrapper.emitted('applied')).toHaveLength(1)
    wrapper.unmount()
  })

  it('显式勾选调整时提交预检版本，日期切换后须重新预检', async () => {
    setupPreview()
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    await button(wrapper, '勾选可调整').trigger('click')
    expect(wrapper.text()).toContain('已选 2 人（含调整 1 人）')
    await button(wrapper, '确认应用').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[1]?.[1].selections).toEqual([
      { employeeCode: 'EMP01', expectedVersionId: null },
      { employeeCode: 'EMP02', expectedVersionId: 'current-salary-2' },
    ])
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    wrapper.getComponent({ name: 'ElDatePicker' }).vm.$emit('update:modelValue', '2027-01')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('确认应用')
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls.at(-1)?.[1]).toEqual({ month: '2027-01' })
    wrapper.unmount()
  })

  it('提交失败保留预检与同批请求号，变更部门后清除旧数据', async () => {
    const wrapper = mountPanel()
    client.post.mockImplementation(async (url) => {
      if (url.endsWith('/preview')) return preview
      throw new Error('请求超时')
    })
    await flushPromises()
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    await button(wrapper, '确认应用').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('请求超时')
    expect(wrapper.text()).toContain('已选 1 人')
    await button(wrapper, '确认应用').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[1]?.[1]).toEqual(client.post.mock.calls[2]?.[1])
    expect(wrapper.emitted('applied')).toBeUndefined()
    client.get.mockResolvedValueOnce([])
    wrapper.getComponent({ name: 'ElTreeSelect' }).vm.$emit('update:modelValue', 35)
    await flushPromises()
    expect(client.get.mock.calls.at(-1)?.[1]).toMatchObject({ params: { departmentId: 35 } })
    expect(wrapper.text()).not.toContain('缺薪资员工')
    expect(wrapper.text()).not.toContain('确认应用')
    expect(wrapper.text()).toContain('此部门还没有薪资标准模板')
    wrapper.unmount()
  })

  it('新建和发布新版本只保存通用薪资字段，模板新版需要重新预检', async () => {
    const original = templates[0]!
    client.get.mockResolvedValueOnce([])
    client.post.mockResolvedValueOnce(original).mockResolvedValueOnce({
      ...original,
      id: 'template-2',
      version: 2,
      name: '无锡销售新标准',
    })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, '新建模板').trigger('click')
    const editor = wrapper.getComponent(PayrollSalaryEditor)
    expect(editor.props('templateOnly')).toBe(true)
    expect(editor.findComponent(PayrollPersonalPolicyEditor).exists()).toBe(false)
    editor.vm.$emit('update:modelValue', {
      ...editor.props('modelValue'),
      name: original.name,
      baseSalary: original.baseSalary,
      performanceBase: original.performanceBase,
      personalPolicy: { allowanceVersionId: 'individual-allowance' },
    })
    await wrapper.vm.$nextTick()
    await button(wrapper, '保存模板').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[0]?.slice(0, 2)).toEqual([
      '/hr/payroll/salary-templates',
      {
        departmentId: 34,
        name: original.name,
        role: 'SALES',
        baseSalary: original.baseSalary,
        performanceBase: original.performanceBase,
        proration: original.proration,
        allowanceVersionId: null,
        previousId: undefined,
      },
    ])
    await button(wrapper, '发布模板新版本').trigger('click')
    const nextEditor = wrapper.getComponent(PayrollSalaryEditor)
    expect(nextEditor.props('modelValue').baseSalary.fixedAmount).toBe(4200)
    const mode = nextEditor.getComponent({ name: 'ElSelect' })
    mode.vm.$emit('update:modelValue', 'TIERS')
    mode.vm.$emit('change', 'TIERS')
    await wrapper.vm.$nextTick()
    expect(nextEditor.props('modelValue').baseSalary.tiers).toHaveLength(3)
    mode.vm.$emit('update:modelValue', 'FIXED')
    nextEditor.vm.$emit('update:modelValue', {
      ...nextEditor.props('modelValue'),
      name: '无锡销售新标准',
    })
    await wrapper.vm.$nextTick()
    await button(wrapper, '保存模板').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[1]?.[1]).toMatchObject({
      previousId: 'template-1',
      name: '无锡销售新标准',
    })
    expect(wrapper.text()).not.toContain('确认应用')
    client.post.mockResolvedValueOnce({ rows: [] })
    await button(wrapper, '预检人员').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[2]?.[0]).toBe('/hr/payroll/salary-templates/template-2/preview')
    expect(button(wrapper, '确认应用').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('仅列出所选部门和月份可用的补贴版本，保存关联且支持新版恢复部门补贴', async () => {
    const existing = templates[0]!
    const allowed = allowancePlan('无锡本月补贴')
    client.get.mockImplementation(async (url) =>
      url.endsWith('/components')
        ? [
            allowed,
            allowancePlan('宁波补贴', 35),
            allowancePlan('未来补贴', 34, '2099-01-01'),
            allowancePlan('到期补贴', 34, '1999-01-01', '1999-12-31'),
          ]
        : [existing],
    )
    client.post
      .mockResolvedValueOnce({ ...existing, id: 'template-2', allowanceVersionId: allowed.id })
      .mockResolvedValueOnce({ ...existing, id: 'template-3', allowanceVersionId: null })
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('沿用部门销售补贴')
    await button(wrapper, '发布模板新版本').trigger('click')
    await flushPromises()
    const select = () =>
      wrapper
        .findAllComponents({ name: 'ElSelect' })
        .find((item) => item.props('placeholder') === '沿用部门销售补贴')!
    expect(
      select()
        .findAllComponents({ name: 'ElOption' })
        .map((item) => item.props('value')),
    ).toEqual([allowed.id])
    select().vm.$emit('update:modelValue', allowed.id)
    await wrapper.vm.$nextTick()
    await button(wrapper, '保存模板').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[0]?.[1]).toMatchObject({ allowanceVersionId: allowed.id })
    expect(wrapper.text()).toContain('无锡本月补贴')
    expect(wrapper.text()).toContain('员工已有个人补贴时优先使用个人方案')
    await button(wrapper, '发布模板新版本').trigger('click')
    await wrapper.vm.$nextTick()
    expect(select().props('modelValue')).toBe(allowed.id)
    select().vm.$emit('update:modelValue', null)
    await wrapper.vm.$nextTick()
    await button(wrapper, '保存模板').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[1]?.[1]).toMatchObject({ allowanceVersionId: null })
    wrapper.unmount()
  })

  it('模板已关联的旧版本自动显示生效的新版本，保存时保留同一规则的原关联', async () => {
    const bound = allowancePlan('已关联旧补贴')
    const latest = {
      ...bound,
      id: '当前补贴',
      version: 2,
      definition: { ...bound.definition, name: '当前补贴' },
    }
    const existing = { ...templates[0]!, allowanceVersionId: bound.id }
    client.get.mockImplementation(async (url) =>
      url.endsWith('/components') ? [latest, bound] : [existing],
    )
    client.post.mockResolvedValueOnce(existing)
    const wrapper = mountPanel()
    await flushPromises()
    expect(wrapper.text()).toContain('当前补贴 · 750.00元/月')
    expect(wrapper.text()).not.toContain('已关联旧补贴')
    expect(wrapper.text()).not.toContain('所选月份需核对')
    await button(wrapper, '发布模板新版本').trigger('click')
    const select = wrapper
      .findAllComponents({ name: 'ElSelect' })
      .find((item) => item.props('placeholder') === '沿用部门销售补贴')!
    expect(select.props('modelValue')).toBe(latest.id)
    expect(
      select
        .findAllComponents({ name: 'ElOption' })
        .map((option) => [option.props('value'), option.props('disabled')]),
    ).toEqual([[latest.id, false]])
    await button(wrapper, '保存模板').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[0]?.[1]).toMatchObject({ allowanceVersionId: bound.id })
    wrapper.unmount()
  })

  it('切换为非销售身份时清除已选补贴方案', async () => {
    const allowed = allowancePlan('销售补贴')
    const existing = templates[0]!
    client.get.mockImplementation(async (url) => (url.endsWith('/components') ? [allowed] : []))
    client.post.mockResolvedValueOnce({ ...existing, role: 'HEADQUARTERS' })
    const wrapper = mountPanel()
    await flushPromises()
    await button(wrapper, '新建模板').trigger('click')
    await flushPromises()
    const selects = wrapper.findAllComponents({ name: 'ElSelect' })
    selects
      .find((item) => item.props('placeholder') === '沿用部门销售补贴')!
      .vm.$emit('update:modelValue', allowed.id)
    const role = selects.find((item) =>
      item
        .findAllComponents({ name: 'ElOption' })
        .some((option) => option.props('value') === 'HEADQUARTERS'),
    )!
    role.vm.$emit('update:modelValue', 'HEADQUARTERS')
    role.vm.$emit('change', 'HEADQUARTERS')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).not.toContain('关联补贴方案')
    const editor = wrapper.getComponent(PayrollSalaryEditor)
    editor.vm.$emit('update:modelValue', {
      ...editor.props('modelValue'),
      name: '总部模板',
      baseSalary: existing.baseSalary,
      performanceBase: existing.performanceBase,
    })
    await wrapper.vm.$nextTick()
    await button(wrapper, '保存模板').trigger('click')
    await flushPromises()
    expect(client.post.mock.calls[0]?.[1]).toMatchObject({
      role: 'HEADQUARTERS',
      allowanceVersionId: null,
    })
    wrapper.unmount()
  })
})

describe('单人薪资标准从模板填入', () => {
  function setupEmployee(
    history: HrAssignment[],
    personalAllowance: string | null = 'employee-only',
    plan = allowancePlan('无锡本月补贴'),
    otherPlans: PayrollComponentVersionView[] = [],
  ) {
    const form = newPayrollScheme()
    form.effectiveFrom = '2026-12-01'
    form.personalPolicy = {
      exemptDays: ['2026-12-14'],
      allowanceVersionId: personalAllowance,
      probationUntil: '2027-03-01',
      probationBasePercent: 80,
      postProbationBasePercent: 100,
      protectionUntil: null,
      salaryChangeDate: null,
      baseAfterChange: null,
      performanceAfterChange: null,
    }
    vi.mocked(getHrEmployees).mockResolvedValue({
      begin: 0,
      step: 2,
      total: 1,
      items: [
        {
          id: 'id01',
          employeeCode: 'EMP01',
          entryDate: '2026-12-04',
          leaveDate: null,
        } as HrEmployeeRecord,
      ],
    })
    vi.mocked(hrOrganizationApi.assignments).mockResolvedValue(history)
    client.get.mockImplementation(async (url) =>
      url.endsWith('/components')
        ? [plan, ...otherPlans]
        : templates.map((template) => ({ ...template, allowanceVersionId: plan.id })),
    )
    const wrapper = mount(PayrollSalaryEditor, {
      props: { modelValue: form, employeeCode: 'EMP01' },
      global: { plugins: [ElementPlus], stubs: { HrDateCalendar: true } },
    })
    return { form, wrapper }
  }

  const assignment: HrAssignment = {
    id: 1,
    departmentId: 34,
    departmentName: '无锡市',
    positionCode: 'SALES',
    positionName: '业务员',
    effectiveFrom: '2026-12-06T05:10:00+08:00',
    payrollEffectiveFrom: '2026-12-04',
    effectiveTo: null,
  }

  it('使用入职任职查本部门模板，保留个人补贴和日期，不自动提交', async () => {
    const { form, wrapper } = setupEmployee([assignment])
    const personal = structuredClone(form.personalPolicy)
    await flushPromises()
    const select = wrapper.getComponent({ name: 'ElSelect' })
    expect(select.props('noDataText')).toBe('该部门暂无此身份的模板')
    expect(client.get.mock.calls.some(([url]) => url.endsWith('/salary-templates'))).toBe(false)
    select.vm.$emit('visible-change', true)
    await flushPromises()
    expect(client.get.mock.calls.at(-1)?.[1]).toMatchObject({ params: { departmentId: 34 } })
    select.vm.$emit('update:modelValue', 'template-1')
    await wrapper.vm.$nextTick()
    expect(form.baseSalary).toEqual(templates[0]!.baseSalary)
    expect(form.performanceBase).toBe(1200)
    expect(form.personalPolicy).toEqual({
      ...personal,
      probationBasePercent: 100,
      postProbationBasePercent: 100,
    })
    expect(form.effectiveFrom).toBe('2026-12-01')
    expect(client.post).not.toHaveBeenCalled()
    form.baseSalary.fixedAmount = 4300
    expect(templates[0]!.baseSalary.fixedAmount).toBe(4200)
    wrapper.unmount()
  })

  it('仅在没有个人方案时带入模板规则，并显示所选月份的生效版本', async () => {
    const bound = allowancePlan('无锡本月补贴')
    const { form, wrapper } = setupEmployee([assignment], null, bound, [
      { ...bound, id: '后续补贴新版', version: 2 },
    ])
    const personal = structuredClone(form.personalPolicy)
    await flushPromises()
    const select = wrapper.getComponent({ name: 'ElSelect' })
    select.vm.$emit('visible-change', true)
    await flushPromises()
    select.vm.$emit('update:modelValue', 'template-1')
    await wrapper.vm.$nextTick()
    expect(form.personalPolicy).toEqual({
      ...personal,
      allowanceVersionId: '无锡本月补贴',
      probationBasePercent: 100,
      postProbationBasePercent: 100,
    })
    const allowanceSelect = wrapper
      .findAllComponents({ name: 'ElSelect' })
      .find((item) => item.props('placeholder') === '未单独关联时，沿用适用的部门补贴规则')
    expect(allowanceSelect?.props('modelValue')).toBe('后续补贴新版')
    expect(form.performanceBase).toBe(1200)
    expect(client.post).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('当模板关联方案不适用于生效月时保留原单人表单', async () => {
    const { form, wrapper } = setupEmployee(
      [assignment],
      null,
      allowancePlan('下月补贴', 34, '2027-01-01'),
    )
    const personal = structuredClone(form.personalPolicy)
    await flushPromises()
    const select = wrapper.getComponent({ name: 'ElSelect' })
    select.vm.$emit('visible-change', true)
    await flushPromises()
    select.vm.$emit('update:modelValue', 'template-1')
    await wrapper.vm.$nextTick()
    expect(wrapper.text()).toContain('模板补贴方案在所选月份不可用')
    expect(form.personalPolicy).toEqual(personal)
    expect(form.baseSalary.mode).toBe('TIERS')
    expect(client.post).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('当月跨部门时保留单人编辑，省略模板填入选项', async () => {
    const { wrapper } = setupEmployee([
      { ...assignment, effectiveTo: '2026-12-23T12:00:00+08:00' },
      {
        ...assignment,
        id: 2,
        departmentId: 35,
        departmentName: '宁波市',
        effectiveFrom: '2026-12-23T12:00:00+08:00',
        payrollEffectiveFrom: null,
      },
    ])
    await flushPromises()
    expect(wrapper.text()).not.toContain('从本部门模板填入')
    expect(wrapper.findComponent(PayrollPersonalPolicyEditor).exists()).toBe(true)
    expect(client.get.mock.calls.some(([url]) => url.endsWith('/salary-templates'))).toBe(false)
    wrapper.unmount()
  })
})
