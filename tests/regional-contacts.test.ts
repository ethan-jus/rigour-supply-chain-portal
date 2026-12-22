import { mount, flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import RegionalContacts from '@/views/supply-chain/bi/components/RegionalContacts.vue'
import { businessDate } from '@/utils/business-date'
vi.mock('@/utils/feedback', () => ({
  feedbackDialog: { confirm: vi.fn().mockResolvedValue('confirm') },
}))
const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: api }))
vi.mock('vue-router', () => ({ onBeforeRouteLeave: vi.fn(), onBeforeRouteUpdate: vi.fn() }))
const day = businessDate(new Date())
const cities = [
  { area: '西北', city: '西安', count: 12 },
  { area: '西北', city: '兰州', count: null },
  { area: '华南', city: '广州', count: 0 },
]
it('keeps blanks distinct from zero, saves only valid increments and retains edits on conflict', async () => {
  api.get.mockResolvedValue({ day, cities, revision: 3 })
  api.post.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const page = mount(RegionalContacts)
  await flushPromises()
  expect(page.text()).toContain('12 家')
  expect(page.get('[aria-label="兰州"]').element).toHaveProperty('value', '')
  expect(page.get('[aria-label="广州"]').element).toHaveProperty('value', '0')
  const input = page.get('[aria-label="西安"]')
  await input.setValue('3.6')
  expect(page.get('.primary').attributes('disabled')).toBeDefined()
  await input.setValue('18')
  await page.get('.primary').trigger('click')
  await flushPromises()
  expect(api.post).toHaveBeenCalledWith(
    '/analytics/supply/dashboard/regional-contacts',
    { day, revision: 3, counts: { 西安: 18, 广州: 0 } },
    expect.anything(),
  )
  expect(page.text()).toContain('重新读取后核对')
  expect(input.element).toHaveProperty('value', '18')
  await page.get('.primary').trigger('click')
  await flushPromises()
  expect(page.text()).toContain('已保存')
  expect(page.get('.primary').attributes('disabled')).toBeDefined()
  await page.get('.day button').trigger('click')
  await flushPromises()
  expect(api.get.mock.lastCall?.[1].params.day).not.toBe(day)
  page.unmount()
})
it('maps the supplied 26-row spreadsheet without shifting newer cities into other regions', async () => {
  const names =
    '西安 乌鲁木齐 兰州 北京 石家庄 太原 济南 南京 合肥 沈阳 唐山 邯郸 洛阳 长沙 武汉 重庆 成都 杭州 金华 湖州 苏州 无锡 宁波 深圳 珠海/中山 广州 东莞 上海'.split(
      ' ',
    )
  api.get.mockResolvedValue({
    day,
    revision: 0,
    cities: names.map((city) => ({ area: '测试', city, count: null })),
  })
  const page = mount(RegionalContacts)
  await flushPromises()
  await page.get('[aria-label="西安"]').trigger('paste', {
    clipboardData: { getData: () => Array.from({ length: 26 }, (_, i) => i + 1).join('\r\n') },
  })
  await flushPromises()
  expect(page.get('[aria-label="唐山"]').element).toHaveProperty('value', '')
  expect(page.get('[aria-label="洛阳"]').element).toHaveProperty('value', '11')
  expect(page.get('[aria-label="上海"]').element).toHaveProperty('value', '26')
  page.unmount()
})
