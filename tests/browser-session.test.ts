import { afterEach, describe, expect, it, vi } from 'vitest'
import { readBrowserSession, submitBrowserLogin, logoutBrowserSession } from '@/auth/browser-session'
import { beginOidcLogin, takeOidcLandingPath } from '@/auth/oidc'

const session = { authenticated: false, csrfParameter: '_csrf', csrfToken: 'masked-token' }
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('Web 同源认证边界', () => {
  it('携带 CSRF 和同源会话 cookie 登录，不使用密码换取 Token', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(session)).mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetcher)
    await submitBrowserLogin({ username: 'user', password: 'password' })
    expect(fetcher.mock.calls[0]![0]).toBe('/auth/scdp/session')
    const [url, options] = fetcher.mock.calls[1]!
    expect(url).toBe('/auth/scdp/login')
    expect(options.credentials).toBe('same-origin')
    expect(options.redirect).toBe('error')
    expect(options.body.get('_csrf')).toBe('masked-token')
    expect(options.body.get('grant_type')).toBeNull()
    expect(options.body.get('tenantCode')).toBeNull()
  })
  it('缺少 AbortSignal.timeout 时仍能登录并保留请求超时', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('AbortSignal', {})
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(session))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetcher)

    await submitBrowserLogin({ username: 'user', password: 'password' })
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/auth/scdp/session', '/auth/scdp/login'])
    const signal = fetcher.mock.calls[1]![1].signal
    expect(signal.aborted).toBe(false)
    vi.advanceTimersByTime(10_000)
    expect(signal.aborted).toBe(true)
  })
  it('即使没有内存 Token，退出仍携带 CSRF 撤销服务器会话', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(session)).mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetcher)
    await logoutBrowserSession()
    const [url, options] = fetcher.mock.calls[1]!
    expect(url).toBe('/auth/scdp/logout')
    expect(options.body.get('_csrf')).toBe('masked-token')
    expect(options.credentials).toBe('same-origin')
  })
  it.each([[401, '不正确'], [403, '已过期'], [500, '暂时不可用']])('失败状态 %s 给出可理解的提示', async (status, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(session)).mockResolvedValueOnce(new Response(null, { status })))
    await expect(submitBrowserLogin({ username: 'u', password: 'p' })).rejects.toThrow(message)
  })
  it.each([
    [{ code: 'CREDENTIAL_LOCKED', message: '账号已锁定，将于北京时间 12月15日 20:01:09 自动解锁。' }, '12月15日 20:01:09'],
    [{ code: 'INVALID_CREDENTIALS', message: '密码错误，还可尝试 2 次。' }, '还可尝试 2 次'],
    [{ code: 'CREDENTIAL_LOCKED', message: '密码连续输错次数过多，账号已暂时锁定 15 分钟，请稍后重试或联系企业管理员重置。' }, '已暂时锁定 15 分钟'],
    [{ code: 'PRINCIPAL_UNAVAILABLE', message: '当前账号已停用或不可用，请联系企业管理员。' }, '已停用或不可用'],
  ])('401 返回具体失败原因时优先展示服务端提示', async (payload, expected) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json(session)).mockResolvedValueOnce(Response.json(payload, { status: 401 })))
    await expect(submitBrowserLogin({ username: 'u', password: 'p' })).rejects.toThrow(expected)
  })
  it('网络连接失败时不提示密码错误', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(readBrowserSession()).rejects.toThrow('网络连接失败')
  })
  it('未知代理路径返回的 HTML 不能当作成功会话', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Web</html>')))
    await expect(readBrowserSession()).rejects.toThrow('暂时不可用')
  })
  it('授权只走 Web 地址并保留 state、nonce 和 S256，不附加旧强制重登参数', async () => {
    const assign = vi.fn()
    vi.stubGlobal('window', { location: { origin: 'https://scdp.example', assign } })
    vi.stubEnv('VITE_OIDC_ISSUER', 'https://iam.example')
    vi.stubEnv('VITE_OIDC_CLIENT_ID', 'scdp-browser')
    await beginOidcLogin()
    const url = new URL(assign.mock.calls[0]![0])
    expect(url.origin).toBe('https://scdp.example')
    expect(url.pathname).toBe('/auth/oauth2/authorize')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('state')).toBeTruthy()
    expect(url.searchParams.get('nonce')).toBeTruthy()
    expect(url.searchParams.has('prompt')).toBe(false)
    expect(takeOidcLandingPath()).toBe('/supply-chain')
  })
  it.each(['http://localhost:5100', 'http://192.0.2.10:5100', 'https://scdp.example'])('同一构建在 %s 使用当前入口回调', async origin => {
    const assign = vi.fn()
    vi.stubGlobal('window', { location: { origin, assign } })
    vi.stubEnv('MODE', 'desktop')
    vi.stubEnv('VITE_OIDC_ISSUER', 'http://127.0.0.1:26881')
    vi.stubEnv('VITE_OIDC_CLIENT_ID', 'scdp-browser')
    // 部署环境即使残留旧配置，也不能改变当前站点的回调。
    vi.stubEnv('VITE_OIDC_REDIRECT_URI', 'http://localhost:9999/oidc/callback')
    await beginOidcLogin()
    const url = new URL(assign.mock.calls[0]![0])
    expect(url.origin).toBe(origin)
    expect(url.searchParams.get('redirect_uri')).toBe(origin + '/oidc/callback')
  })
  it.each(['/supply-chain/hr/employees?keyword=test', 'https://evil.example/', '//evil.example/', '/login', '/supply-chain\\evil'])('恢复地址 %s 只接受供应链站内地址且使用后清除', async path => {
    vi.stubGlobal('window', { location: { origin: 'https://scdp.example', assign: vi.fn() } })
    vi.stubEnv('VITE_OIDC_ISSUER', 'https://iam.example')
    vi.stubEnv('VITE_OIDC_CLIENT_ID', 'scdp-browser')
    await beginOidcLogin(path)
    expect(takeOidcLandingPath()).toBe(path === '/supply-chain/hr/employees?keyword=test' ? path : '/supply-chain')
    expect(takeOidcLandingPath()).toBe('/supply-chain')
  })
})
