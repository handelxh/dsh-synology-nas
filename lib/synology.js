/**
 * DSM Web API client used by the host half.
 *
 * Everything is plain `node:http`/`node:https`: the NAS usually sits on a LAN
 * with a self-signed certificate, and Node's global fetch would neither let us
 * skip certificate verification nor ignore `HTTPS_PROXY` from the environment.
 */

import http from 'node:http'
import https from 'node:https'

export class SynologyError extends Error {
  /**
   * @param {string} message human readable message
   * @param {{ code?: string, status?: number, api?: string, method?: string, cause?: unknown }} [details]
   */
  constructor(message, details = {}) {
    super(message, details.cause === undefined ? undefined : { cause: details.cause })
    this.name = 'SynologyError'
    this.code = details.code
    this.status = details.status
    this.api = details.api
    this.method = details.method
  }
}

/** DSM auth error codes → guidance. */
const AUTH_ERRORS = {
  400: '账号或密码错误（DSM 400）',
  401: '账号被禁用或不允许登录（DSM 401）',
  402: '账号权限不足（DSM 402）',
  403: '需要两步验证码，请在设置里填写 OTP 后重试（DSM 403）',
  404: '两步验证码错误（DSM 404）',
  406: '账号被强制要求两步验证（DSM 406）',
  407: 'IP 被封禁（DSM 407）',
  408: '密码已过期（DSM 408）',
  409: '密码必须修改（DSM 409）',
}

/** DSM API error codes → guidance. */
const API_ERRORS = {
  100: '未知错误',
  101: '参数错误',
  102: 'API 不存在（该 DSM 版本不支持）',
  103: '方法不存在',
  104: 'API 版本不支持',
  105: '权限不足（该账号没有此 API 的权限）',
  106: '会话超时',
  107: '重复登录',
  108: '缺少必要参数',
  109: '参数类型错误',
  110: '未知错误',
  111: '文件系统只读',
  112: '需要管理员权限',
  113: '接口已禁用',
  114: '文件不存在',
  115: '目录不存在',
  116: '文件已存在',
  117: '磁盘空间不足',
  118: '操作不允许',
  119: '会话无效或已过期',
}

/**
 * Normalize a user-supplied endpoint. A bare host gets `http://<host>:5000`
 * (DSM's default HTTP port); an explicit scheme keeps its own port.
 * @param {string} raw endpoint typed by the user
 * @returns {string} absolute base URL without a trailing slash
 */
export function normalizeEndpoint(raw) {
  const value = String(raw ?? '').trim()
  if (value === '') return ''
  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `http://${value}`)
  } catch {
    throw new SynologyError(`NAS 地址格式不对：${value}`, { code: 'bad_endpoint' })
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SynologyError(`只支持 http/https 地址：${value}`, { code: 'bad_endpoint' })
  }
  if (url.port === '') url.port = url.protocol === 'https:' ? '5001' : '5000'
  url.pathname = url.pathname.replace(/\/+$/, '')
  url.search = ''
  url.hash = ''
  return url.toString().replace(/\/+$/, '')
}

/**
 * @param {URL} url request URL
 * @param {{ method?: string, headers?: Record<string, string>, body?: string, timeoutMs?: number, rejectUnauthorized?: boolean }} options
 * @returns {Promise<{ status: number, body: string }>}
 */
function request(url, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
    timeoutMs = 15000,
    rejectUnauthorized = false,
  } = options
  const transport = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = transport.request(url, { method, headers, rejectUnauthorized }, (res) => {
      /** @type {Buffer[]} */
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') })
      })
    })
    req.on('error', (error) => {
      reject(new SynologyError(`连接 NAS 失败：${error.message}`, { code: 'network', cause: error }))
    })
    req.setTimeout(timeoutMs, () => {
      req.destroy(new SynologyError(`连接 NAS 超时（${timeoutMs}ms）`, { code: 'timeout' }))
    })
    if (body !== undefined) req.write(body)
    req.end()
  })
}

/**
 * @param {string} text response body
 * @param {string} api api name for error context
 * @returns {any} parsed data payload
 */
function parseCgi(text, api) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new SynologyError(`NAS 返回了非 JSON 响应（${api}），请检查地址是否为 DSM 登录页`, { code: 'bad_response', api })
  }
  if (parsed && parsed.success === true) return parsed.data
  const code = typeof parsed?.error?.code === 'number' ? parsed.error.code : undefined
  const hint = code === undefined ? '未知错误' : (API_ERRORS[code] ?? `错误码 ${code}`)
  throw new SynologyError(`${api} 调用失败：${hint}`, { code: code === undefined ? 'api_error' : `api_${code}`, api })
}

export class SynologyClient {
  /**
   * @param {{
   *   endpoint: string,
   *   username: string,
   *   password: string,
   *   otp?: string,
   *   timeoutMs?: number,
   *   rejectUnauthorized?: boolean,
   *   session?: string,
   * }} config
   */
  constructor(config) {
    this.endpoint = normalizeEndpoint(config.endpoint)
    if (this.endpoint === '') throw new SynologyError('尚未配置 NAS 地址', { code: 'not_configured' })
    this.username = String(config.username ?? '').trim()
    this.password = String(config.password ?? '')
    this.otp = String(config.otp ?? '').trim()
    this.timeoutMs = Number(config.timeoutMs) > 0 ? Math.round(Number(config.timeoutMs)) : 15000
    this.rejectUnauthorized = config.rejectUnauthorized === true
    this.session = typeof config.session === 'string' && config.session !== '' ? config.session : 'DSH'
    /** @type {string | undefined} */
    this.sid = undefined
  }

  get configured() {
    return this.endpoint !== '' && this.username !== '' && this.password !== ''
  }

  /**
   * POST /webapi/auth.cgi — SYNO.API.Auth v6 login.
   * @returns {Promise<{ sid: string }>}
   */
  async login() {
    if (this.username === '' || this.password === '') {
      throw new SynologyError('尚未配置 NAS 账号或密码', { code: 'not_configured' })
    }
    const params = new URLSearchParams({
      api: 'SYNO.API.Auth',
      version: '6',
      method: 'login',
      account: this.username,
      passwd: this.password,
      session: this.session,
      format: 'sid',
    })
    if (this.otp !== '') params.set('otp_code', this.otp)
    const url = new URL('/webapi/auth.cgi', this.endpoint)
    const body = params.toString()
    const response = await request(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(body) },
      body,
      timeoutMs: this.timeoutMs,
      rejectUnauthorized: this.rejectUnauthorized,
    })
    let parsed
    try {
      parsed = JSON.parse(response.body)
    } catch {
      throw new SynologyError('DSM 登录接口未返回 JSON，请确认地址和端口（DSM 网页端口 5000/5001）', { code: 'bad_response', api: 'SYNO.API.Auth' })
    }
    if (parsed?.success !== true) {
      const code = typeof parsed?.error?.code === 'number' ? parsed.error.code : undefined
      const message = code === undefined ? '登录失败（未知错误）' : (AUTH_ERRORS[code] ?? `登录失败（DSM ${code}）`)
      throw new SynologyError(message, { code: code === undefined ? 'auth_failed' : `auth_${code}`, api: 'SYNO.API.Auth' })
    }
    const sid = parsed?.data?.sid
    if (typeof sid !== 'string' || sid === '') {
      throw new SynologyError('DSM 登录成功但未返回会话 ID', { code: 'bad_response', api: 'SYNO.API.Auth' })
    }
    this.sid = sid
    return { sid }
  }

  /** Best-effort logout; never throws. */
  async logout() {
    if (this.sid === undefined) return
    const params = new URLSearchParams({
      api: 'SYNO.API.Auth',
      version: '6',
      method: 'logout',
      session: this.session,
      _sid: this.sid,
    })
    try {
      await request(new URL(`/webapi/auth.cgi?${params.toString()}`, this.endpoint), {
        timeoutMs: Math.min(this.timeoutMs, 5000),
        rejectUnauthorized: this.rejectUnauthorized,
      })
    } catch {
      // A failed logout must never mask the operation's own result.
    } finally {
      this.sid = undefined
    }
  }

  async ensureSession() {
    if (this.sid === undefined) await this.login()
  }

  /**
   * Call one DSM API method through `/webapi/entry.cgi`.
   * A 119 (stale sid) is retried once with a fresh login.
   * @param {string} api api name, e.g. SYNO.Core.System
   * @param {string} method method name
   * @param {Record<string, string | number | boolean>} [params]
   * @param {{ version?: number | string, base?: string }} [options]
   * @returns {Promise<any>} `data` payload
   */
  async call(api, method, params = {}, options = {}) {
    const version = String(options.version ?? 1)
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await this.ensureSession()
      const query = new URLSearchParams({ api, version, method })
      for (const [key, value] of Object.entries(params)) {
        if (value === undefined || value === null || value === '') continue
        query.set(key, String(value))
      }
      query.set('_sid', this.sid ?? '')
      const response = await request(new URL(`/webapi/entry.cgi?${query.toString()}`, this.endpoint), {
        timeoutMs: this.timeoutMs,
        rejectUnauthorized: this.rejectUnauthorized,
      })
      let parsed
      try {
        parsed = JSON.parse(response.body)
      } catch {
        throw new SynologyError(`NAS 返回了非 JSON 响应（${api}.${method}）`, { code: 'bad_response', api, method })
      }
      if (parsed?.success === true) return parsed.data
      const code = typeof parsed?.error?.code === 'number' ? parsed.error.code : undefined
      if (code === 119 && attempt === 0) {
        this.sid = undefined
        if (this.otp === '') {
          // A stale session may need a fresh login only; retry silently.
        }
        continue
      }
      const hint = code === undefined ? '未知错误' : (API_ERRORS[code] ?? `错误码 ${code}`)
      throw new SynologyError(`${api}.${method} 调用失败：${hint}`, {
        code: code === undefined ? 'api_error' : `api_${code}`,
        api,
        method,
      })
    }
    throw new SynologyError(`${api}.${method} 会话反复失效`, { code: 'session', api, method })
  }

  /** Describe available API versions (`SYNO.API.Info`). */
  async describe(apis) {
    const data = await this.call('SYNO.API.Info', 'query', { query: apis.join(',') })
    return data
  }
}

/** Remove undefined entries so tool results stay compact. */
export function compact(value) {
  if (Array.isArray(value)) return value.map(compact)
  if (value && typeof value === 'object') {
    /** @type {Record<string, unknown>} */
    const out = {}
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue
      out[key] = compact(entry)
    }
    return out
  }
  return value
}
