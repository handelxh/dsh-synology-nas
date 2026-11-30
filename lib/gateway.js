/**
 * Host-side Remote gateway for the browser settings page.
 *
 * The page calls these methods through the authenticated /api connection RPC
 * channel under the `sg` namespace:
 *   connection.rpc.call('/api', 'sg/<method>', { args })
 * Method parameters must be plain identifiers (the gateway's source-mode
 * validation rejects defaults, destructuring and rest parameters).
 */

import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { SynologyClient, normalizeEndpoint, SynologyError } from './synology.js'
import { collectOverview } from './overview.js'
import { analyzeHealth } from './health.js'
import { probeDockerViaSsh } from './docker.js'
import { readOpenVpnClients } from './openvpn.js'

/** Attach one Remote marker to a prototype method without decorator syntax. */
function markRemote(prototype, method, exportName = method) {
  Remote(exportName)(prototype[method], {
    kind: 'method',
    name: method,
    static: false,
    private: false,
    addInitializer(initializer) {
      initializer.call(Object.create(prototype))
    },
  })
}

export class SynologyGateway extends TypertRemoteService {
  /**
   * @param {object} ctx cordis context
   * @param {{
   *   owner: {
   *     getSettings: () => Record<string, any>,
   *     hasPassword: () => Promise<boolean>,
   *     update: (patch: Record<string, any>) => Promise<void>,
   *     setPassword: (value: string) => Promise<void>,
   *     clearPassword: () => Promise<void>,
   *   },
   * }} config
   */
  constructor(ctx, config) {
    super(ctx, 'sg')
    this.owner = config.owner
  }

  /** Current settings view; the password is never returned, only its presence. */
  async status() {
    const settings = this.owner.getSettings()
    const hasPassword = await this.owner.hasPassword()
    return {
      configured: Boolean(settings.endpoint && settings.username && hasPassword),
      endpoint: settings.endpoint || '',
      username: settings.username || '',
      credentialKey: settings.credentialKey || '',
      hasPassword,
      allowInvalidCert: settings.allowInvalidCert !== false,
      timeoutMs: settings.timeoutMs ?? 15000,
      sshProbe: settings.sshProbe === true,
    }
  }

  /**
   * Toggle the optional SSH Docker probe (accurate for containers created with
   * `docker run` over SSH/CLI, which DSM's own Docker API can hide).
   */
  async setSshProbe(enabled) {
    await this.owner.update({ sshProbe: Boolean(enabled) })
    return this.status()
  }

  /**
   * Persist endpoint/username/timeout and (optionally) the password into the
   * DSH credential store. An empty password keeps the stored one.
   */
  async save(endpoint, username, password, otp, credentialKey, allowInvalidCert, timeoutMs) {
    const cleanEndpoint = normalizeEndpoint(String(endpoint ?? '').trim())
    const cleanUsername = String(username ?? '').trim()
    const cleanKey = String(credentialKey ?? '').trim()
    if (cleanEndpoint === '') throw new SynologyError('请填写 NAS 地址', { code: 'bad_endpoint' })
    if (cleanUsername === '') throw new SynologyError('请填写 DSM 账号', { code: 'bad_username' })
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(cleanKey)) {
      throw new SynologyError('凭据名称只能包含字母、数字和下划线，且不能以数字开头', { code: 'bad_credential' })
    }
    const otpText = String(otp ?? '').trim()
    const timeout = Number(timeoutMs) >= 1000 ? Math.round(Number(timeoutMs)) : 15000
    const patch = {
      endpoint: cleanEndpoint,
      username: cleanUsername,
      credentialKey: cleanKey,
      allowInvalidCert: Boolean(allowInvalidCert),
      timeoutMs: timeout,
    }
    const passwordText = String(password ?? '').trim()
    if (passwordText !== '') await this.owner.setPassword(passwordText)
    await this.owner.update(patch)
    if (otpText !== '') {
      // The OTP is short-lived; keep it only for the current process.
      this.owner.setTransientOtp(otpText)
    }
    return this.status()
  }

  /**
   * Verify a candidate configuration (or the saved one) without persisting.
   * `credentialKey` is accepted for symmetry with `save` and ignored here.
   */
  async test(endpoint, username, password, otp, credentialKey, allowInvalidCert, timeoutMs) {
    const settings = this.owner.getSettings()
    const passwordText = String(password ?? '').trim() !== ''
      ? String(password ?? '').trim()
      : await this.owner.resolvePassword()
    const client = new SynologyClient({
      endpoint: String(endpoint ?? '').trim() || settings.endpoint || '',
      username: String(username ?? '').trim() || settings.username || '',
      password: passwordText,
      otp: String(otp ?? '').trim() !== '' ? String(otp ?? '').trim() : (settings.otp ?? ''),
      allowInvalidCert: allowInvalidCert === undefined ? true : Boolean(allowInvalidCert),
      rejectUnauthorized: allowInvalidCert === undefined ? false : !Boolean(allowInvalidCert),
      timeoutMs: Number(timeoutMs) >= 1000 ? Math.round(Number(timeoutMs)) : (Number(settings.timeoutMs) || 15000),
    })
    const started = Date.now()
    try {
      const info = await client.call('SYNO.Core.System', 'info', {}, { version: 1 })
      return {
        ok: true,
        elapsedMs: Date.now() - started,
        model: info?.model ?? '未知',
        dsm: info?.firmware_ver ?? '未知',
        serial: info?.serial ?? '未知',
      }
    } finally {
      await client.logout()
    }
  }

  /** Read the dashboard payload with the saved settings. */
  async overview() {
    const settings = this.owner.getSettings()
    const password = await this.owner.resolvePassword()
    const client = new SynologyClient({
      endpoint: settings.endpoint || '',
      username: settings.username || '',
      password,
      otp: settings.otp ?? '',
      timeoutMs: Number(settings.timeoutMs) || 15000,
      rejectUnauthorized: settings.allowInvalidCert === false,
    })
    try {
      const data = await collectOverview(client)
      let docker = data.docker
      if (settings.sshProbe === true) {
        try {
          const host = new URL(client.endpoint).hostname
          const rows = await probeDockerViaSsh({ host, username: client.username, password, timeoutMs: 20000 })
          docker = {
            containers: rows.map((row) => ({
              name: row.name,
              image: row.image,
              status: row.status,
              upStatus: row.upStatus,
              ports: row.ports,
            })),
            unavailable: false,
            source: 'ssh',
          }
        } catch (error) {
          docker = { ...docker, sshError: String(error?.message ?? error) }
        }
      }
      return {
        ...data,
        docker,
        anomalies: analyzeHealth({ ...data, docker }),
        endpoint: client.endpoint,
        username: client.username,
      }
    } finally {
      await client.logout()
    }
  }

  /**
   * Connected OpenVPN clients (username, real/virtual address, connect time,
   * traffic). Requires the SSH probe because the status file lives inside the
   * container and DSM's API does not expose it.
   */
  async openvpnClients() {
    const settings = this.owner.getSettings()
    if (settings.sshProbe !== true) {
      throw new SynologyError('请先在设置里开启「通过 SSH 读取容器」，OpenVPN 连接信息只能通过容器读取。', { code: 'ssh_disabled' })
    }
    const password = await this.owner.resolvePassword()
    const endpoint = normalizeEndpoint(String(settings.endpoint ?? '').trim())
    const host = new URL(endpoint).hostname
    const result = await readOpenVpnClients(
      { host, username: String(settings.username ?? ''), password },
      'openvpn',
      { timeoutMs: 20000 },
    )
    return { ...result, checkedAt: new Date().toISOString() }
  }
  /** Clear the connection (keeps the stored password unless asked to remove it). */
  async unbind() {
    await this.owner.update({ endpoint: '', username: '' })
    return this.status()
  }

  /** Remove the stored password as well. */
  async forgetPassword() {
    await this.owner.clearPassword()
    return this.status()
  }
}

markRemote(SynologyGateway.prototype, 'status')
markRemote(SynologyGateway.prototype, 'setSshProbe')
markRemote(SynologyGateway.prototype, 'save')
markRemote(SynologyGateway.prototype, 'test')
markRemote(SynologyGateway.prototype, 'overview')
markRemote(SynologyGateway.prototype, 'openvpnClients')
markRemote(SynologyGateway.prototype, 'unbind')
markRemote(SynologyGateway.prototype, 'forgetPassword')
