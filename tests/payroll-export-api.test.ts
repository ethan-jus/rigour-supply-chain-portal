import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/api/core/error'
import { exportPayroll, exportPayrollCommissionReport, exportPayrollReport, getPayrollExportSelection, getPayrollWorkspace } from '@/api/core/payroll'

const client = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: client }))
const query = { month: '2026-09', begin: 0, step: 200, departmentId: 26 }
const changed = () => new ApiError({ code: 'IAM_AUTHORIZATION_CHANGED', message: '权限配置已更新，请重试当前操作' }, 409)
beforeEach(() => vi.resetAllMocks())

describe('薪酬工作台批量读取契约', () => {
  it('组合列表传递查询条件、汇总开关和取消信号', async () => {
    const signal = new AbortController().signal
    const filters = { ...query, begin: 20, step: 20, includeSummary: false, employeeName: '查询员工' }
    const result = { total: 98, begin: 20, step: 20, items: [{ id: 'P1' }] }
    client.get.mockResolvedValue(result)
    expect(await getPayrollWorkspace(filters, signal)).toBe(result)
    expect(client.get).toHaveBeenCalledExactlyOnceWith(
      '/hr/payroll/workspace', expect.objectContaining({ params: filters, signal, errorFeedback: 'inline' }),
    )
  })
  it('全集导出只枚举授权范围内的工资单版本，保留已应用筛选条件', async () => {
    const signal = new AbortController().signal
    const filters = {
      ...query, statusCode: 'READY', payrollCategory: 'SALES', employeeCode: 'E1', payrollIds: ['P1', 'P2'],
    }
    const selection = [{ id: 'P1', revision: 3, month: query.month, employeeCode: 'E1' }]
    client.get.mockResolvedValue(selection)
    expect(await getPayrollExportSelection(filters, signal)).toBe(selection)
    expect(client.get).toHaveBeenCalledExactlyOnceWith(
      '/hr/payroll/export-selection',
      expect.objectContaining({ params: filters, paramsSerializer: { indexes: null }, signal, errorFeedback: 'inline' }),
    )
    expect(client.post).not.toHaveBeenCalled()
  })
})

describe('月度薪酬导出的授权快照', () => {
  it('一份报表通过一次 POST 传递筛选和勾选范围，返回工资及同版本业绩', async () => {
    const signal = new AbortController().signal
    const params = { ...query, employeeName: '销售', payrollIds: Array.from({ length: 98 }, (_, i) => `P${i}`) }
    const response = { records: [{ id: 'P1', revision: 3 }], facts: [{ payrollId: 'P1', payrollRevision: 3 }] }
    client.post.mockResolvedValue(response)
    expect(await exportPayrollReport(params, signal)).toBe(response)
    expect(client.post).toHaveBeenCalledExactlyOnceWith('/hr/payroll/report-export', params,
      expect.objectContaining({ signal, errorFeedback: 'inline' }))
    expect(client.get).not.toHaveBeenCalled()
  })

  it('提成试算在同一请求内读取所有选中人员及同一工资快照', async () => {
    const signal = new AbortController().signal
    const params = { ...query, payrollIds: Array.from({ length: 21 }, (_, i) => `P${i}`) }
    const response = { records: [{ id: 'P0', revision: 6 }], facts: [{ payrollId: 'P0', payrollRevision: 6 }] }
    client.post.mockResolvedValue(response)
    expect(await exportPayrollCommissionReport(params, signal)).toBe(response)
    expect(client.post).toHaveBeenCalledExactlyOnceWith('/hr/payroll/commission-review-report', params,
      expect.objectContaining({ signal, errorFeedback: 'inline' }))
  })

  it('200张勾选工资单通过请求体传递，不受URL长度限制', async () => {
    const params = { ...query, payrollIds: Array.from({ length: 200 }, (_, i) => `P${i}`) }
    client.post.mockResolvedValue([])
    await exportPayroll(params)
    expect(client.post).toHaveBeenCalledWith('/hr/payroll/export', params, expect.objectContaining({ errorFeedback: 'inline' }))
    expect(client.get).not.toHaveBeenCalled()
  })
  it('旧服务仅支持GET时保留筛选条件，所选范围继续由页面严格约束', async () => {
    client.post.mockRejectedValue(new ApiError({ code: 'METHOD_NOT_ALLOWED' }, 405))
    client.get.mockResolvedValue([{ id: 'P1' }, { id: 'P2' }])
    await exportPayroll({ ...query, payrollIds: ['P1'] })
    expect(client.get).toHaveBeenCalledWith('/hr/payroll/export', expect.objectContaining({ params: query }))
  })
  it('勾选导出的权限错误与服务错误不能降级成全部导出', async () => {
    for (const status of [403, 500]) {
      client.post.mockReset().mockRejectedValue(new ApiError({ code: 'EXPORT_ERROR' }, status))
      await expect(exportPayroll({ ...query, payrollIds: ['P1'] })).rejects.toMatchObject({ status })
      expect(client.get).not.toHaveBeenCalled()
    }
  })
  it('成功时只请求一次，保留月份和授权内筛选', async () => {
    client.get.mockResolvedValue([{ employeeCode: 'A' }])
    expect(await exportPayroll(query)).toEqual([{ employeeCode: 'A' }])
    expect(client.get).toHaveBeenCalledTimes(1)
    expect(client.get).toHaveBeenCalledWith('/hr/payroll/export', expect.objectContaining({ params: query }))
  })
  it('授权在请求中变化时只重新读取一次，不向页面弹出临时全局错误', async () => {
    client.get.mockRejectedValueOnce(changed()).mockResolvedValueOnce([{ employeeCode: 'B' }])
    expect(await exportPayroll(query)).toEqual([{ employeeCode: 'B' }])
    expect(client.get).toHaveBeenCalledTimes(2)
    expect(client.get.mock.calls.every((call) => call[1].errorFeedback === 'inline')).toBe(true)
  })
  it('持续变化时返回明确错误，不无限重试或返回旧数据', async () => {
    client.get.mockRejectedValue(changed())
    await expect(exportPayroll(query)).rejects.toMatchObject({ code: 'IAM_AUTHORIZATION_CHANGED', status: 409 })
    expect(client.get).toHaveBeenCalledTimes(2)
  })
  it('禁止访问与服务异常不重试', async () => {
    for (const status of [403, 500]) {
      client.get.mockReset().mockRejectedValue(new ApiError({ code: status === 403 ? 'IAM_FORBIDDEN' : 'INTERNAL_ERROR' }, status))
      await expect(exportPayroll(query)).rejects.toMatchObject({ status })
      expect(client.get).toHaveBeenCalledTimes(1)
    }
  })
})
