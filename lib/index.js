/**
 * dsh-synology-nas host half.
 *
 * Registers read-only Synology tools, resolves the DSM password from the DSH
 * credential store, and mounts the Remote gateway that backs the settings page.
 */

import z from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { SynologyClient, SynologyError, normalizeEndpoint } from './synology.js'
import { TOOLS } from './tools.js'
import { SynologyGateway } from './gateway.js'

/**
 * Credential keys are plain POSIX-style identifiers at runtime; the branded
 * helper in @deepseek-ai/dsh-credentials is a type-only convenience and that
 * package is not part of every plugin module graph, so build the key here.
 * @param {string} key
 * @returns {string}
 */
const credentialRef = (key) => key

export const name = 'dsh-synology-nas'
export const inject = ['tools']

export const Config = z.object({
  endpoint: z.string().default('').description('NAS 地址，例如 192.168.1.10 或 https://nas.example.com:5001'),
  username: z.string().default('').description('DSM 账号'),
  credentialKey: z
    .string()
    .default('SYNOLOGY_NAS_PASSWORD')
    .description('DSH 凭据库里保存 DSM 密码的 key（设置页保存时写入这个 key）'),
  otp: z.string().default('').description('两步验证码（仅本次会话有效，可留空）'),
  allowInvalidCert: z.boolean().default(true).description('HTTPS 使用自签证书时保持开启'),
  timeoutMs: z.number().default(15000).description('单次 DSM 请求超时（毫秒）'),
  sshProbe: z.boolean().default(false).description('通过 SSH 执行 docker ps 读取容器（DSM Docker API 可能看不到 CLI 创建的容器；需 NAS 开启 SSH）'),
})

const asText = (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {z.infer<typeof Config>} config
 */
export function apply(ctx, config) {
  const state = {
    endpoint: String(config.endpoint ?? ''),
    username: String(config.username ?? ''),
    credentialKey: String(config.credentialKey ?? 'SYNOLOGY_NAS_PASSWORD'),
    otp: String(config.otp ?? ''),
    allowInvalidCert: config.allowInvalidCert !== false,
    timeoutMs: Number(config.timeoutMs) > 0 ? Math.round(Number(config.timeoutMs)) : 15000,
    sshProbe: config.sshProbe === true,
  }

  /** Current live connection, created lazily and reused across tool calls. */
  let connection
  let cachedPassword

  const credentials = () => {
    const service = ctx.get('credentials')
    if (!service) throw new SynologyError('DSH 凭据服务不可用，无法读取 NAS 密码', { code: 'no_credentials' })
    return service
  }

  const passwordRef = () => credentialRef(state.credentialKey)

  const resolvePassword = async () => {
    if (cachedPassword !== undefined) return cachedPassword
    const hit = await credentials().resolve(passwordRef())
    cachedPassword = hit?.value ?? ''
    return cachedPassword
  }

  const hasPassword = async () => {
    try {
      const info = await credentials().describe(passwordRef())
      return Boolean(info?.configured)
    } catch {
      return false
    }
  }

  const setPassword = async (value) => {
    await credentials().set(passwordRef(), value)
    cachedPassword = value
    connection = undefined
  }

  const clearPassword = async () => {
    await credentials().unset(passwordRef())
    cachedPassword = ''
    connection = undefined
  }

  const getSettings = () => ({ ...state })

  const update = async (patch) => {
    const entry = ctx.fiber?.entry
    const editor = ctx.get('configEditor')
    if (entry !== undefined && editor !== undefined) {
      await editor.edit(entry, (current) => ({ ...current, ...patch }))
      Object.assign(state, patch)
      connection = undefined
      return
    }
    // Bundle-inserted entries may not expose a patchable profile row; the
    // settings service still persists plugin-owned fields in that case.
    const settings = ctx.get('settings')
    if (settings && typeof settings.update === 'function') {
      await settings.update('dsh-synology-nas', patch)
      Object.assign(state, patch)
      connection = undefined
      return
    }
    throw new SynologyError('当前 profile 不支持保存插件配置（缺少 configEditor 与 settings）', { code: 'no_editor' })
  }

  const owner = {
    getSettings,
    hasPassword,
    resolvePassword,
    setPassword,
    clearPassword,
    update,
    setTransientOtp(value) {
      state.otp = String(value ?? '')
      connection = undefined
    },
  }

  const connect = async () => {
    if (connection !== undefined) return connection
    const password = await resolvePassword()
    const client = new SynologyClient({
      endpoint: normalizeEndpoint(state.endpoint),
      username: state.username,
      password,
      otp: state.otp,
      timeoutMs: state.timeoutMs,
      rejectUnauthorized: !state.allowInvalidCert,
    })
    connection = client
    return client
  }

  const describeError = (error) => {
    if (error instanceof SynologyError) {
      const hints = []
      if (error.code === 'auth_403' || error.code === 'auth_406') hints.push('在设置页填写两步验证码后重试。')
      if (error.code === 'auth_400') hints.push('检查 DSM 账号密码（凭据库里的值），注意不要触发 IP 封禁。')
      if (error.code === 'api_105' || error.code === 'api_112') hints.push('该账号权限不足，换管理员账号或降低查询范围。')
      if (error.code === 'network') hints.push('确认 NAS 地址/端口（HTTP 5000，HTTPS 5001）与网络连通性。')
      if (error.code === 'not_configured') hints.push('先在 设置 → 插件 → 群晖 NAS 里填写地址与账号密码。')
      return `错误：${error.message}${hints.length ? `\n提示：${hints.join(' ')}` : ''}`
    }
    return `错误：${error?.message ?? String(error)}`
  }

  for (const tool of TOOLS) {
    ctx.effect(
      () =>
        ctx.tools.register(
          defineTool({
            name: tool.name,
            description: tool.description,
            parameters: tool.parameters,
            output: { schema: { type: 'string' }, render: asText },
            async execute(args) {
              let client
              try {
                client = await connect()
                return await tool.run(client, args ?? {})
              } catch (error) {
                // A stale session is worth one clean retry after a fresh login.
                if (error instanceof SynologyError && error.code === 'session' && client !== undefined) {
                  connection = undefined
                  try {
                    client = await connect()
                    return await tool.run(client, args ?? {})
                  } catch (retryError) {
                    return describeError(retryError)
                  }
                }
                return describeError(error)
              }
            },
          }),
        ),
      `dsh-synology-nas: ${tool.name}`,
    )
  }

  ctx.plugin(SynologyGateway, { owner })
}
