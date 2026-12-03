import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import FieldTeamRoster from '@/views/supply-chain/sales/FieldTeamRoster.vue'
import SalesFieldworkDay from '@/views/supply-chain/sales/SalesFieldworkDay.vue'
import { report, employee, track } from './fixtures/fieldwork-mileage'
const { get } = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/api/core/client', () => ({ apiClient: { get } }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ hasPermission: () => true }) }))
vi.mock('@/stores/navigation', () => ({ useNavigationStore: () => ({ hasPath: () => false }) }))
vi.mock('@/utils/amap-js-api', () => ({ isAmapJsConfigured: () => false }))
it('列表区分四次拜访、三家门店、一次有效及两种里程；未计算与缺坐标均不冒充零', async () => {
 const page = mount(FieldTeamRoster, { shallow: true, props: { report, status: '', page: 1, size: 20, avatarStyle: () => ({}) } })
 expect(page.findAll('thead th').map(n => n.text())).toEqual(['业务员','部门','出勤状态','签到 / 签退','拜访数','门店数','有效数','最近事件','轨迹里程','门店里程','操作'])
 const cells=page.findAll('tbody tr')[0].findAll('td')
 expect(cells[3].text()).toBe('4拜访中'); expect(cells[4].text()).toBe('3'); expect(cells[5].text()).toBe('1')
 expect(cells[7].text()).toBe('5.8 km'); expect(cells[8].text()).toBe('444 m')
 expect(page.findAll('tbody tr')[1].text()).toContain('计算中'); expect(page.text()).toContain('坐标不足')
 await page.findAll('.trip-link')[0].trigger('click'); expect(page.emitted('choose')?.[0][0]).toEqual(employee)
 page.unmount()
})
it('行程显示相邻门店直线距离并与全天轨迹里程分别汇总；无GPS时仍能显示门店里程', async () => {
 get.mockImplementation((url: string) => Promise.resolve(url.endsWith('/track') ? { ...track, points: [], legs: [], distanceAvailable: false } : []))
 const page=mount(SalesFieldworkDay, { shallow:true, props:{ person:{...employee, checkedInAt:employee.punches[0].at,checkedOutAt:null}, daily:employee, date:'2026-12-02', workbench:true } })
 await flushPromises()
 expect(page.text()).toContain('门店里程 444 m')
 expect(page.text()).toContain('第 1 家 → 第 2 家 · 直线 111 m')
 expect(page.text()).toContain('第 3 家 → 第 4 家 · 直线 222 m')
 expect(page.text()).not.toContain('2000')
 expect(page.text()).toContain('参考连线（不计里程）')
 page.unmount()
})
