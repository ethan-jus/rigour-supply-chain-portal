import { mount } from '@vue/test-utils'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import RegionalScreen from '@/views/regional-screen/RegionalScreen.vue'
import {
  readDisplay,
  rangeFor,
  formatRange,
  formatAxisValue,
  computeNiceAxis,
  type Reader,
  type DisplayData,
} from '@/views/regional-screen/screen'

vi.mock('@/views/regional-screen/ColumnChart.vue', () => ({
  default: {
    props: [
      'subtitle',
      'captions',
      'storeCoverage',
      'unreported',
      'leaders',
      'values',
      'title',
      'unit',
      'axisMax',
      'axisStep',
    ],
    template:
      '<div class="chart" :data-empty="unreported" :data-subtitle="subtitle" :data-region="captions[0].name" :data-coverage="storeCoverage" :data-unit="unit" :data-leaders="leaders.join()" :data-max="axisMax" :data-step="axisStep">{{title}}</div>',
  },
}))

const ready: DisplayData = {
  state: 'READY',
  peopleCoverage: 'READY',
  matchedSales: 80,
  totalSales: 80,
  orderCoverage: 'READY',
  captions: ['一', '二', '三', '四', '五'].map((n) => ({
    name: n + '组',
    leader: '负责人' + n,
    cities: ['示例市'],
  })),
  observedAt: '2026-12-22T01:00:00Z',
  from: '2026-12-01',
  to: '2026-12-22',
  syncedAt: '2026-12-22T02:15:00Z',
  partial: false,
  heights: [
    [0, 10, 100, 20, 30],
    [44, 67, 0, 0, 100],
    [100, 5, 25, 30, 45],
    [1, 60, 50, 12, 100],
  ],
  axisMax: [2000, 1000, 300, 240],
  axisStep: [500, 250, 100, 60],
}

const render = (read: Reader) => mount(RegionalScreen, { props: { read, example: false } })

describe('区域公共大屏', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps selected windows in one cycle including year boundaries', () => {
    expect(rangeFor({ period: 'quarter' }, '2026-06-30', '2020-01-01').from).toBe('2026-04-01')
    expect(rangeFor({ period: 'all' }, '2026-06-30', '2020-01-01').from).toBe('2020-01-01')
    expect(formatRange({ from: '2025-12-01', to: '2026-01-15' })).toBe('2025.12.01 — 2026.01.15')
  })

  it('formats pure numeric axis labels and computes balanced desensitized ticks', () => {
    expect(formatAxisValue(0)).toBe('0')
    expect(formatAxisValue(2000)).toBe('2,000')
    expect(formatAxisValue(300)).toBe('300')
    expect(formatAxisValue(0.09000000000000001)).toBe('0.09')
    expect(computeNiceAxis(1760, true)).toEqual({ max: 2000, step: 500 })
    expect(computeNiceAxis(890, true)).toEqual({ max: 1000, step: 250 })
    expect(computeNiceAxis(265, false)).toEqual({ max: 300, step: 100 })
    expect(computeNiceAxis(224, false)).toEqual({ max: 240, step: 60 })
    expect(computeNiceAxis(1, true)).toEqual({ max: 3, step: 1 })
  })

  it('reads an anonymous device endpoint without sending portal credentials or accepting malformed charts', async () => {
    const mock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ code: 'OK', data: { ...ready, heights: [[1, 2, 3]] } }),
    })
    vi.stubGlobal('fetch', mock)
    await expect(readDisplay({ period: 'month' }, new AbortController().signal)).rejects.toThrow()
    expect(mock).toHaveBeenCalledWith(
      '/api/v1/analytics/regional-display?period=month&metric=people-v3',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store', redirect: 'error' }),
    )
  })

  it('validates optional desensitized axis bounds returned by the backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ code: 'OK', data: ready }),
      }),
    )
    const ok = await readDisplay({ period: 'month' }, new AbortController().signal)
    expect(ok.state).toBe('READY')
    if (ok.state === 'READY') {
      expect(ok.axisMax).toEqual([2000, 1000, 300, 240])
      expect(ok.axisStep).toEqual([500, 250, 100, 60])
    }

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          code: 'OK',
          data: { ...ready, axisMax: [2000, 1000, 300], axisStep: [500, 250, 100, 60] },
        }),
      }),
    )
    await expect(readDisplay({ period: 'month' }, new AbortController().signal)).rejects.toThrow()

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          code: 'OK',
          data: { ...ready, axisMax: [2000, 1000, 300, 240], axisStep: [500, 250, 500, 60] },
        }),
      }),
    )
    await expect(readDisplay({ period: 'month' }, new AbortController().signal)).rejects.toThrow()
  })

  it('pairs, refreshes all four together, exposes streamlined period dock, and removes data when disabled', async () => {
    const read = vi
      .fn<Reader>()
      .mockResolvedValueOnce({ state: 'PAIRING', code: 'ABCDEF1234567890ABCD' })
      .mockResolvedValueOnce(ready)
      .mockResolvedValue({ state: 'REVOKED' })
    const screen = render(read)
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.text()).toContain('ABCD EF12 3456 7890 ABCD')
    expect(screen.find('nav').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    const charts = screen.findAll('.chart')
    expect(charts).toHaveLength(4)
    expect(charts[1].text()).toBe('合作门店')
    expect(charts[0].attributes('data-unit')).toBe('人')
    expect(charts[0].text()).toBe('企微客户')
    expect(screen.findAll('.region-owners span')).toHaveLength(5)
    expect(screen.text().match(/负责人一/g)).toHaveLength(1)
    expect(charts[1].attributes('data-unit')).toBe('家')
    expect(charts[1].attributes('data-subtitle')).toBe('ACTIVE STORES')
    expect(screen.get('footer').text()).toBe('数据更新于 12-22 10:15')
    expect(charts[0].attributes('data-max')).toBe('2000')
    expect(charts[3].attributes('data-step')).toBe('60')
    // 顶部移除冗余「自定义」Tab：4 个预设按钮 + 1 个日期区间按钮
    const navButtons = screen.findAll('nav button')
    expect(navButtons).toHaveLength(5)
    expect(navButtons.map((b) => b.text())).not.toContain('自定义')
    expect(screen.text()).not.toContain('示例')
    await vi.advanceTimersByTimeAsync(30000)
    expect(screen.findAll('.chart')).toHaveLength(0)
    expect(screen.text()).toContain('设备已停用')
    screen.unmount()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('企微按人统计，简称仅用于大屏，保留原名与覆盖范围', async () => {
    const captions = ['西北战区', '北方战区', '中部战区', '江浙战区', '粤沪战区'].map(
      (name, i) => ({ ...ready.captions[i], name }),
    )
    const screen = render(async () => ({
      ...ready,
      captions,
      peopleCoverage: 'PARTIAL',
      matchedSales: 70,
      partial: true,
    }))
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.get('h1').text()).toBe('五大区域经营对比')
    expect(screen.findAll('.region-owners b').map((b) => b.text())).toEqual([
      '西北',
      '北方',
      '中部',
      '江浙',
      '粤沪',
    ])
    expect(screen.get('.region-owners span').attributes('title')).toContain('西北战区')
    expect(screen.findAll('.chart').every((c) => c.attributes('data-region') === '西北')).toBe(true)
    expect(screen.get('.chart').attributes('data-subtitle')).toBe('WECOM CUSTOMERS')
    expect(screen.get('.chart').attributes('data-coverage')).toBe('PARTIAL')
    expect(screen.get('footer').text()).toBe('数据更新于 12-22 10:15')
    expect(captions[0].name).toBe('西北战区')
    screen.unmount()
  })

  it('合作门店缺数据时不在大屏展示内部核对信息', async () => {
    for (const orderCoverage of ['PARTIAL', 'UNLINKED'] as const) {
      const screen = render(async () => ({ ...ready, orderCoverage, partial: true }))
      await vi.advanceTimersByTimeAsync(0)
      const second = screen.findAll('.chart')[1]
      expect(second.attributes('data-coverage')).toBe(orderCoverage)
      expect(screen.get('footer').text()).toBe('数据更新于 12-22 10:15')
      expect(screen.text()).not.toContain('待核对')
      if (orderCoverage === 'UNLINKED') expect(second.attributes('data-empty')).toBe('暂无数据')
      screen.unmount()
    }
  })

  it('uses server leaders even when rounded columns tie and never ranks lifetime totals', async () => {
    const screen = render(async () => ({
      ...ready,
      heights: [[88, 88, 0, 0, 0], ...ready.heights.slice(1)],
      leaders: [[1], [], [], []],
    }))
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.find('.chart').attributes('data-leaders')).toBe('1')
    expect(screen.get('footer').text()).toBe('数据更新于 12-22 10:15')
    await screen.findAll('nav button')[3].trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.find('.chart').attributes('data-leaders')).toBe('')
    expect(screen.text()).not.toContain('TOP 1')
    screen.unmount()
  })

  it('clears stale results offline and restores on reconnect', async () => {
    const read = vi
      .fn<Reader>()
      .mockResolvedValueOnce(ready)
      .mockRejectedValue(new Error('offline'))
    const screen = render(read)
    await vi.advanceTimersByTimeAsync(30000)
    expect(screen.get('footer').text()).toBe('数据更新于 12-22 10:15')
    expect(screen.findAll('.chart')).toHaveLength(4)
    await vi.advanceTimersByTimeAsync(90001)
    expect(screen.findAll('.chart')).toHaveLength(0)
    read.mockResolvedValue(ready)
    window.dispatchEvent(new Event('online'))
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.findAll('.chart')).toHaveLength(4)
    screen.unmount()
  })

  it('does not apply a previous response after the period changed', async () => {
    let finish!: (data: DisplayData) => void
    const read = vi
      .fn<Reader>()
      .mockResolvedValueOnce(ready)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      )
      .mockResolvedValue({ ...ready, from: '2026-01-01' })
    const screen = render(read)
    await vi.advanceTimersByTimeAsync(0)
    await screen.findAll('nav button')[1].trigger('click')
    await screen.findAll('nav button')[2].trigger('click')
    finish({ ...ready, from: '2026-10-01' })
    await vi.advanceTimersByTimeAsync(0)
    expect(screen.get('.range').text()).toContain('2026.01.01')
    expect(read.mock.calls[1][1].aborted).toBe(true)
    screen.unmount()
  })

  it('按钮和手动复制均只取当前无空格配对码，换码后清除旧提示', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    const read = vi
      .fn<Reader>()
      .mockResolvedValueOnce({ state: 'PAIRING', code: 'ABCDEF1234567890ABCD' })
      .mockResolvedValue({ state: 'PAIRING', code: '11223344556677889900' })
    const page = render(read)
    await vi.advanceTimersByTimeAsync(0)
    await page.get('.connection button').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(writeText).toHaveBeenCalledWith('ABCDEF1234567890ABCD')
    expect(page.text()).toContain('已复制配对码')
    await vi.advanceTimersByTimeAsync(5000)
    expect(page.text()).not.toContain('已复制')
    const setData = vi.fn()
    await page.get('strong').trigger('copy', { clipboardData: { setData } })
    expect(setData).toHaveBeenCalledWith('text/plain', '11223344556677889900')
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    expect(page.get('strong').element.dispatchEvent(menu)).toBe(true)
    page.unmount()
  })

  it('HTTP 页面无剪贴板时可以手动复制，撤销后不保留配对码', async () => {
    vi.stubGlobal('navigator', {})
    const page = render(
      vi
        .fn<Reader>()
        .mockResolvedValueOnce({ state: 'PAIRING', code: 'ABCDEF1234567890ABCD' })
        .mockResolvedValue({ state: 'REVOKED' }),
    )
    await vi.advanceTimersByTimeAsync(0)
    await page.get('.connection button').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(page.text()).toContain('长按或选中')
    await vi.advanceTimersByTimeAsync(5000)
    expect(page.find('.connection strong').exists()).toBe(false)
    expect(page.text()).not.toContain('复制')
    page.unmount()
  })
})
