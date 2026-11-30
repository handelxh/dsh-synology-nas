/**
 * Browser half for dsh-synology-nas.
 *
 * Registers the bundle configuration page under Settings → Plugins. The DSM
 * password is write-only: the page reports whether one is stored, never its
 * value. All colors come from the host's --dsw-alias-* tokens.
 */

window.__ModuleLoader__.load({
  id: 'dsh-synology-nas',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-synology-nas'

    const CSS = `
.syn-page { width: 100%; box-sizing: border-box; margin: 0; padding: 12px 0 28px; color: var(--dsw-alias-label-primary); display: flex; flex-direction: column; gap: 14px; font-size: 13px; }
.syn-hero { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 2px 2px 4px; }
.syn-brand { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.syn-mark { width: 42px; height: 42px; border-radius: 10px; overflow: hidden; flex: none; }
.syn-mark svg { display: block; width: 100%; height: 100%; }
.syn-title { margin: 0; font-size: 18px; line-height: 26px; font-weight: 600; }
.syn-sub { margin: 4px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px; }
.syn-status { flex: none; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 999px; border: .5px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; white-space: nowrap; }
.syn-status[data-tone="ok"] { color: var(--dsw-alias-state-success-primary); }
.syn-status[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.syn-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-label-tertiary); flex: none; }
.syn-status[data-tone="ok"] .syn-dot { background: var(--dsw-alias-state-success-primary); }
.syn-status[data-tone="error"] .syn-dot { background: var(--dsw-alias-state-error-primary); }
.syn-card { border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 12%, transparent); border-radius: 12px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 0.7%, var(--dsw-alias-bg-base)); overflow: hidden; }
.syn-card-head { padding: 15px 16px 12px; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); }
.syn-card-title { margin: 0; font-size: 14px; line-height: 20px; font-weight: 600; }
.syn-card-desc { margin: 3px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.syn-form { padding: 12px 16px 10px; }
.syn-row { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 12px; align-items: start; padding: 12px 0; border-bottom: .5px solid var(--dsw-alias-border-l2); }
.syn-row:last-child { border-bottom: 0; }
.syn-label { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 34px; }
.syn-control { min-width: 0; }
.syn-input, .syn-select { width: 100%; height: 34px; box-sizing: border-box; padding: 0 10px; border: .5px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1, transparent); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; outline: none; }
.syn-input::placeholder { color: var(--dsw-alias-label-tertiary); }
.syn-input:focus { border-color: var(--dsw-alias-state-business-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-state-business-primary) 16%, transparent); }
.syn-hint { margin: 5px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.syn-switch-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 34px; cursor: pointer; }
.syn-switch { appearance: none; width: 36px; height: 20px; border-radius: 999px; background: var(--dsw-alias-border-l2, #d9d9d9); position: relative; cursor: pointer; transition: background .15s ease; flex: none; margin: 0; }
.syn-switch::after { content: ""; position: absolute; width: 16px; height: 16px; border-radius: 50%; background: #fff; top: 2px; left: 2px; transition: transform .15s ease; box-shadow: 0 1px 2px rgba(0,0,0,.18); }
.syn-switch:checked { background: var(--dsw-alias-state-business-primary); }
.syn-switch:checked::after { transform: translateX(16px); }
.syn-footer { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 2px 2px 0; }
.syn-btn { height: 32px; padding: 0 14px; border: .5px solid transparent; border-radius: 6px; font: inherit; font-size: 13px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.syn-btn:disabled { cursor: not-allowed; opacity: .55; }
.syn-btn-primary { background: var(--dsw-alias-state-business-primary); color: #fff; }
.syn-btn-ghost { border-color: var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); }
.syn-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.syn-message { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 18px; }
.syn-message[data-kind="ok"] { color: var(--dsw-alias-state-success-primary); }
.syn-message[data-kind="err"] { color: var(--dsw-alias-state-error-primary); }
.syn-alert { border: .5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); padding: 14px 16px; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.syn-alert[data-kind="error"] { color: var(--dsw-alias-state-error-primary); }
@media (max-width: 640px) { .syn-row { grid-template-columns: minmax(0, 1fr); gap: 6px; } .syn-label { line-height: 18px; } }
.syn-dash { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
.syn-kv { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: .5px solid var(--dsw-alias-border-l2); font-size: 12px; }
.syn-kv:last-child { border-bottom: 0; }
.syn-kv b { font-weight: 600; }
.syn-dim { color: var(--dsw-alias-label-tertiary); }
.syn-bar { height: 6px; border-radius: 3px; background: var(--dsw-alias-border-l2); overflow: hidden; margin: 6px 0 2px; }
.syn-bar > i { display: block; height: 100%; background: var(--dsw-alias-state-business-primary); }
.syn-errors { margin: 0; padding-left: 18px; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
.syn-scroll { height: 100%; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding-right: 8px; scrollbar-gutter: stable; }
.syn-scroll > * { flex: 0 0 auto; }
.syn-scroll::-webkit-scrollbar { width: 10px; }
.syn-scroll::-webkit-scrollbar-track { background: transparent; }
.syn-scroll::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-label-primary) 24%, transparent); border-radius: 5px; border: 2px solid transparent; background-clip: padding-box; }
.syn-scroll::-webkit-scrollbar-thumb:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 40%, transparent); background-clip: padding-box; }
.syn-scroll-list { max-height: 240px; overflow-y: auto; scrollbar-width: thin; padding-right: 4px; }
.syn-item-click { cursor: pointer; border-radius: 6px; }
.syn-item-click:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, transparent); }
.syn-caret { flex: none; width: 12px; font-size: 10px; color: var(--dsw-alias-label-tertiary); }
.syn-vpn { padding: 4px 0 10px 18px; border-bottom: .5px solid var(--dsw-alias-border-l2); }
.syn-vpn-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11px; margin: 4px 0 6px; }
.syn-vpn-client { padding: 6px 0; border-top: .5px dashed var(--dsw-alias-border-l2); }
.syn-vpn-top { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: 12px; }
.syn-vpn-top > b { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.syn-vpn-line { font-size: 12px; line-height: 18px; margin-top: 2px; word-break: break-all; }
.syn-vpn-meta { font-size: 11px; color: var(--dsw-alias-label-tertiary); margin-top: 2px; }
.syn-scroll-list::-webkit-scrollbar { width: 8px; }
.syn-scroll-list::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--dsw-alias-label-primary) 22%, transparent); border-radius: 4px; }
.syn-list { display: flex; flex-direction: column; }
.syn-item { display: flex; align-items: baseline; gap: 10px; padding: 5px 0; border-bottom: .5px solid var(--dsw-alias-border-l2); font-size: 12px; line-height: 18px; }
.syn-item:last-child { border-bottom: 0; }
.syn-badge { flex: none; border-radius: 999px; padding: 0 8px; font-size: 11px; line-height: 18px; }
.syn-badge[data-level="critical"] { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 14%, transparent); }
.syn-badge[data-level="warn"] { color: #d99a2b; background: color-mix(in srgb, #d99a2b 16%, transparent); }
.syn-badge[data-level="info"] { color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-2); }
`

    if (typeof document !== 'undefined') {
      const tagId = NS + '/settings.css'
      if (!document.querySelector('style[data-plugin-css="' + tagId + '"]')) {
        const tag = document.createElement('style')
        tag.dataset.plugin = NS
        tag.dataset.pluginCss = tagId
        tag.textContent = CSS
        document.head.appendChild(tag)
      }
    }

    function makeInvoke(connection) {
      return async (method, args = {}) => {
        if (!connection || typeof connection.rpc?.call !== 'function') {
          const error = new Error('连接通道不可用（请刷新页面）')
          error.code = 'no_connection'
          throw error
        }
        const result = await connection.rpc.call('/api', 'sg/' + method, { args })
        if (!result || !result.ok) {
          const error = new Error(result?.error?.message ?? ('sg.' + method + ' 调用失败'))
          error.code = result?.error?.code ?? 'rpc_error'
          throw error
        }
        return result.value
      }
    }

    function Icon() {
      return h('svg', { viewBox: '0 0 48 48', width: 42, height: 42, 'aria-hidden': 'true' },
        h('rect', { x: 0, y: 0, width: 48, height: 48, rx: 10, fill: '#3b7fd4' }),
        h('rect', { x: 12, y: 10, width: 24, height: 9, rx: 2, fill: '#eef4ff' }),
        h('rect', { x: 12, y: 29, width: 24, height: 9, rx: 2, fill: '#eef4ff' }),
        h('circle', { cx: 17, cy: 14.5, r: 1.8, fill: '#3b7fd4' }),
        h('circle', { cx: 17, cy: 33.5, r: 1.8, fill: '#3b7fd4' }),
      )
    }

    function Field(props) {
      return h('div', { className: 'syn-row' },
        h('label', { className: 'syn-label', htmlFor: props.id }, props.label),
        h('div', { className: 'syn-control' },
          props.children,
          props.hint ? h('p', { className: 'syn-hint' }, props.hint) : null,
        ),
      )
    }

    function SettingsPage(props) {
      const invoke = props.invoke
      const [status, setStatus] = React.useState(null)
      const [loadError, setLoadError] = React.useState('')
      const [busy, setBusy] = React.useState('')
      const [message, setMessage] = React.useState(null)
      const [form, setForm] = React.useState({
        endpoint: '', username: '', password: '', otp: '', credentialKey: 'SYNOLOGY_NAS_PASSWORD', allowInvalidCert: true, timeoutMs: 15000, sshProbe: false,
      })

      React.useEffect(() => {
        let alive = true
        invoke('status').then((value) => {
          if (!alive) return
          setStatus(value)
          setForm((current) => ({
            ...current,
            endpoint: value.endpoint || '',
            username: value.username || '',
            credentialKey: value.credentialKey || current.credentialKey,
            allowInvalidCert: value.allowInvalidCert !== false,
            timeoutMs: value.timeoutMs || 15000,
            sshProbe: value.sshProbe === true,
          }))
        }).catch((error) => { if (alive) setLoadError(error?.message ?? String(error)) })
        return () => { alive = false }
      }, [invoke])

      const set = (key, value) => setForm((current) => ({ ...current, [key]: value }))

      const run = async (kind, action) => {
        setBusy(kind)
        setMessage(null)
        try {
          const value = await action()
          setMessage({ kind: 'ok', text: kind === 'test'
            ? `连接成功：${value.model} / DSM ${value.dsm}（${value.elapsedMs}ms）`
            : '已保存' })
          if (value && typeof value === 'object' && 'configured' in value) {
            setStatus(value)
            setForm((current) => ({
              ...current,
              endpoint: value.endpoint || '',
              username: value.username || '',
              credentialKey: value.credentialKey || current.credentialKey,
              password: '',
              allowInvalidCert: value.allowInvalidCert !== false,
              timeoutMs: value.timeoutMs || current.timeoutMs,
              sshProbe: value.sshProbe === true,
            }))
          }
        } catch (error) {
          setMessage({ kind: 'err', text: error?.message ?? String(error) })
        } finally {
          setBusy('')
        }
      }

      // The typert gateway rejects unknown fields, so each call sends exactly its descriptor's parameters.
      const testArgs = () => ({
        endpoint: form.endpoint,
        username: form.username,
        password: form.password,
        otp: form.otp,
        allowInvalidCert: form.allowInvalidCert,
        timeoutMs: form.timeoutMs,
      })
      const saveArgs = () => ({
        endpoint: form.endpoint,
        username: form.username,
        password: form.password,
        otp: form.otp,
        credentialKey: form.credentialKey,
        allowInvalidCert: form.allowInvalidCert,
        timeoutMs: form.timeoutMs,
      })
      const saveDisabled = busy !== '' || form.endpoint.trim() === '' || form.username.trim() === ''
      const tone = status?.configured ? 'ok' : 'idle'

      if (loadError !== '') {
        return h('div', { className: 'syn-page' },
          h('div', { className: 'syn-alert', 'data-kind': 'error' }, '读取配置失败：' + loadError))
      }
      if (!status) {
        return h('div', { className: 'syn-page' }, h('div', { className: 'syn-alert' }, '正在读取配置…'))
      }

      return h('div', { className: 'syn-page syn-scroll' },
        h('header', { className: 'syn-hero' },
          h('div', { className: 'syn-brand' },
            h('div', { className: 'syn-mark' }, h(Icon)),
            h('div', null,
              h('h2', { className: 'syn-title' }, '群晖 NAS'),
              h('p', { className: 'syn-sub' }, '通过 DSM Web API 让模型查询系统状态、存储、共享、文件、下载任务与套件（只读）。'),
            ),
          ),
          h('span', { className: 'syn-status', 'data-tone': tone },
            h('span', { className: 'syn-dot' }),
            status.configured ? '已配置' : '未配置',
          ),
        ),

        h('section', { className: 'syn-card' },
          h('div', { className: 'syn-card-head' },
            h('h3', { className: 'syn-card-title' }, '连接'),
            h('p', { className: 'syn-card-desc' }, '密码保存在 DSH 凭据库，不写入插件配置、日志或对话。'),
          ),
          h('div', { className: 'syn-form' },
            h(Field, { id: NS + '-endpoint', label: 'NAS 地址', hint: '填 IP 或完整地址；裸 IP 默认 http://IP:5000，HTTPS 用 :5001。' },
              h('input', { id: NS + '-endpoint', className: 'syn-input', value: form.endpoint, placeholder: '192.168.1.10 或 nas.local', onChange: (event) => set('endpoint', event.target.value) }),
            ),
            h(Field, { id: NS + '-username', label: 'DSM 账号' },
              h('input', { id: NS + '-username', className: 'syn-input', value: form.username, placeholder: 'admin', autoComplete: 'username', onChange: (event) => set('username', event.target.value) }),
            ),
            h(Field, { id: NS + '-password', label: '密码',
              hint: status.hasPassword ? '已保存密码；留空保持不变，填写则覆盖。' : '尚未保存密码。' },
              h('input', { id: NS + '-password', className: 'syn-input', type: 'password', value: form.password, placeholder: status.hasPassword ? '••••••••（保持不变）' : 'DSM 登录密码', autoComplete: 'new-password', onChange: (event) => set('password', event.target.value) }),
            ),
            h(Field, { id: NS + '-otp', label: '两步验证码',
              hint: '账号开启 2FA 时填写；仅本次会话有效，保存后不落盘。' },
              h('input', { id: NS + '-otp', className: 'syn-input', value: form.otp, placeholder: '6 位数字（可选）', inputMode: 'numeric', onChange: (event) => set('otp', event.target.value) }),
            ),
            h(Field, { id: NS + '-credential', label: '凭据名称',
              hint: 'DSH 凭据库里保存密码的 key；换 key 相当于换一份密码。' },
              h('input', { id: NS + '-credential', className: 'syn-input', value: form.credentialKey, onChange: (event) => set('credentialKey', event.target.value) }),
            ),
            h(Field, { id: NS + '-timeout', label: '超时',
              hint: '单次 DSM 请求超时（毫秒），默认 15000。' },
              h('input', { id: NS + '-timeout', className: 'syn-input', type: 'number', min: 1000, step: 1000, value: form.timeoutMs, onChange: (event) => set('timeoutMs', Number(event.target.value)) }),
            ),
            h(Field, { id: NS + '-cert', label: '自签证书', hint: 'HTTPS 使用群晖自签证书时保持开启。' },
              h('label', { className: 'syn-switch-row' },
                h('span', null, '允许自签证书'),
                h('input', { className: 'syn-switch', type: 'checkbox', checked: form.allowInvalidCert, onChange: (event) => set('allowInvalidCert', event.target.checked) }),
              ),
            ),
            h(Field, { id: NS + '-ssh', label: 'SSH 读取 Docker',
              hint: 'DSM Docker API 可能看不到用 docker CLI/SSH 直接创建的容器。开启后仪表盘改用 SSH 执行 docker ps（需 NAS 开启 SSH，且账号可 sudo）。' },
              h('label', { className: 'syn-switch-row' },
                h('span', null, '通过 SSH 读取容器'),
                h('input', {
                  className: 'syn-switch',
                  type: 'checkbox',
                  checked: form.sshProbe === true,
                  onChange: async (event) => {
                    const enabled = event.target.checked
                    set('sshProbe', enabled)
                    try {
                      const value = await invoke('setSshProbe', { enabled })
                      if (value && typeof value === 'object' && 'configured' in value) setStatus(value)
                      setMessage({ kind: 'ok', text: enabled ? '已开启 SSH 探测' : '已关闭 SSH 探测' })
                    } catch (error) {
                      set('sshProbe', !enabled)
                      setMessage({ kind: 'err', text: error?.message ?? String(error) })
                    }
                  },
                }),
              ),
            ),
          ),
        ),

        h('div', { className: 'syn-footer' },
          h('button', { className: 'syn-btn syn-btn-ghost', disabled: busy !== '', onClick: () => run('test', () => invoke('test', testArgs())) }, busy === 'test' ? '测试中…' : '测试连接'),
          h('button', { className: 'syn-btn syn-btn-primary', disabled: saveDisabled, onClick: () => run('save', () => invoke('save', saveArgs())) }, busy === 'save' ? '保存中…' : '保存'),
          h('button', { className: 'syn-btn syn-btn-ghost', disabled: busy !== '', onClick: () => run('unbind', () => invoke('unbind')) }, '解除绑定'),
          message ? h('span', { className: 'syn-message', 'data-kind': message.kind }, message.text) : null,
        ),

        h('section', { className: 'syn-card' },
          h('div', { className: 'syn-card-head' },
            h('h3', { className: 'syn-card-title' }, '可用工具（只读）'),
            h('p', { className: 'syn-card-desc' }, '模型可直接调用这些工具；连接成功前调用会提示先配置。'),
          ),
          h('div', { className: 'syn-form' },
            ['synology_status', 'synology_storage', 'synology_shares', 'synology_files', 'synology_downloads', 'synology_packages', 'synology_test_connection'].map((tool) =>
              h('div', { key: tool, className: 'syn-row' },
                h('span', { className: 'syn-label' }, tool),
                h('span', { className: 'syn-hint' }, '只读'),
              ),
            ),
          ),
        ),
      )
    }

    const PANEL_ID = 'synology-nas'

    /** @param {number} value */
    function fmtBytes(value) {
      const size = Number(value)
      if (!Number.isFinite(size) || size < 0) return '—'
      const units = ['B', 'KB', 'MB', 'GB', 'TB']
      let index = 0
      let scaled = size
      while (scaled >= 1024 && index < units.length - 1) {
        scaled /= 1024
        index += 1
      }
      return (scaled >= 100 || index === 0 ? Math.round(scaled) : scaled.toFixed(1)) + ' ' + units[index]
    }

    /** @param {string | number} value DSM `up_time` ("197:4:19") or seconds */
    function fmtUptime(value) {
      if (typeof value === 'string' && value.includes(':')) {
        const parts = value.split(':').map((part) => Number(part))
        if (parts.every((part) => Number.isFinite(part))) return `${parts[0]} 天 ${parts[1]} 小时 ${parts[2]} 分`
      }
      const seconds = Number(value)
      if (!Number.isFinite(seconds) || seconds <= 0) return '—'
      const days = Math.floor(seconds / 86400)
      const hours = Math.floor((seconds % 86400) / 3600)
      return days > 0 ? `${days} 天 ${hours} 小时` : `${hours} 小时 ${Math.floor((seconds % 3600) / 60)} 分`
    }

    function NasPanelIcon(props) {
      const size = props && props.size ? props.size : 18
      return h('svg', { width: size, height: size, viewBox: '0 0 48 48', 'aria-hidden': 'true' },
        h('rect', { x: 2, y: 2, width: 44, height: 44, rx: 9, fill: 'none' }),
        h('rect', { x: 7, y: 9, width: 34, height: 13, rx: 2.5, fill: 'currentColor', opacity: 0.9 }),
        h('rect', { x: 7, y: 26, width: 34, height: 13, rx: 2.5, fill: 'currentColor', opacity: 0.55 }),
        h('circle', { cx: 13, cy: 15.5, r: 2, fill: 'var(--dsw-alias-bg-base)' }),
        h('circle', { cx: 13, cy: 32.5, r: 2, fill: 'var(--dsw-alias-bg-base)' }),
      )
    }

    function Kv(props) {
      return h('div', { className: 'syn-kv' },
        h('span', { className: 'syn-dim' }, props.label),
        h('b', null, props.value),
      )
    }

    /** @param {string | undefined} since OpenVPN "Connected Since" timestamp */
    function fmtDuration(since) {
      const text = String(since ?? '').trim()
      if (text === '') return '—'
      const at = Date.parse(text.replace(' ', 'T'))
      if (!Number.isFinite(at)) return text
      const minutes = Math.max(0, Math.floor((Date.now() - at) / 60000))
      const hours = Math.floor(minutes / 60)
      const days = Math.floor(hours / 24)
      if (days > 0) return `${days} 天 ${hours % 24} 小时`
      if (hours > 0) return `${hours} 小时 ${minutes % 60} 分`
      return `${minutes} 分`
    }

    function renderVpnDetail(vpn, reload) {
      if (vpn.loading) return h('div', { className: 'syn-dim' }, '读取 OpenVPN 连接信息…')
      if (vpn.error) {
        return h('div', null,
          h('div', { className: 'syn-alert', 'data-kind': 'error', style: { marginTop: 6 } }, vpn.error),
          h('button', { className: 'syn-btn syn-btn-ghost', style: { marginTop: 6 }, onClick: reload }, '重试'),
        )
      }
      const data = vpn.data
      if (!data) return h('div', null)
      const clients = Array.isArray(data.clients) ? data.clients : []
      const mode = data.networkMode === 'host' ? 'host 网络' : (data.networkMode || '网络未知')
      return h('div', null,
        h('div', { className: 'syn-vpn-head' },
          h('span', { className: 'syn-dim' }, `${mode} · ${clients.length} 个连接${data.updatedAt ? ' · ' + data.updatedAt : ''}`),
          h('button', { className: 'syn-btn syn-btn-ghost', onClick: reload }, '刷新'),
        ),
        clients.length === 0
          ? h('div', { className: 'syn-dim' }, '当前没有已连接的客户端')
          : clients.map((client, index) => h('div', { key: index, className: 'syn-vpn-client' },
              h('div', { className: 'syn-vpn-top' },
                h('b', null, client.username || client.commonName || '?'),
                h('span', { className: 'syn-dim' }, `已连 ${fmtDuration(client.connectedSince)}`),
              ),
              h('div', { className: 'syn-vpn-line' },
                h('span', null, client.realAddress || '—'),
                h('span', { className: 'syn-dim' }, ' → '),
                h('span', null, client.virtualAddress || '—'),
              ),
              h('div', { className: 'syn-vpn-meta' },
                `连接于 ${client.authenticatedAt || client.connectedSince || '—'} · ↓ ${fmtBytes(client.bytesReceived)} ↑ ${fmtBytes(client.bytesSent)}`),
            )),
        h('div', { className: 'syn-dim', style: { fontSize: 11, marginTop: 4 } },
          '账号来自 OpenVPN 认证日志；容器内账号文件里的密码不会被读取。'),
      )
    }

    function NasPage(props) {
      const invoke = props.invoke
      const [view, setView] = React.useState('dashboard')
      const [state, setState] = React.useState({ loading: true, data: null, error: '' })
      const load = React.useCallback(() => {
        setState((current) => ({ ...current, loading: true, error: '' }))
        invoke('overview')
          .then((data) => setState({ loading: false, data, error: '' }))
          .catch((error) => setState({ loading: false, data: null, error: error?.message ?? String(error) }))
      }, [invoke])
      React.useEffect(() => { load() }, [load])

      const [expanded, setExpanded] = React.useState('')
      const [vpn, setVpn] = React.useState({ loading: false, data: null, error: '' })
      const loadVpn = React.useCallback(() => {
        setVpn({ loading: true, data: null, error: '' })
        invoke('openvpnClients')
          .then((data) => setVpn({ loading: false, data, error: '' }))
          .catch((error) => setVpn({ loading: false, data: null, error: error?.message ?? String(error) }))
      }, [invoke])
      const toggleContainer = (name) => {
        if (expanded === name) {
          setExpanded('')
          return
        }
        setExpanded(name)
        if (/openvpn/i.test(name)) loadVpn()
      }

      if (view === 'settings') {
        return h('div', null,
          h('div', { className: 'syn-page', style: { paddingBottom: 0 } },
            h('div', { className: 'syn-footer', style: { justifyContent: 'flex-start', paddingBottom: 4 } },
              h('button', {
                className: 'syn-btn syn-btn-ghost',
                onClick: () => { setView('dashboard'); load() },
              }, '← 返回仪表盘'),
            ),
          ),
          h(SettingsPage, { invoke }),
        )
      }

      const data = state.data
      const system = data && data.system
      const utilization = data && data.utilization
      const cpu = utilization && utilization.cpu
      const memory = data && data.memory
      const memoryPercent = memory && memory.percent

      return h('div', { className: 'syn-page syn-scroll' },
        h('header', { className: 'syn-hero' },
          h('div', { className: 'syn-brand' },
            h('div', { className: 'syn-mark' }, h(Icon)),
            h('div', null,
              h('h2', { className: 'syn-title' }, '群晖 NAS'),
              h('p', { className: 'syn-sub' }, data ? `${data.endpoint} · ${data.username}` : '只读：系统、存储、共享、文件、下载任务与套件'),
            ),
          ),
          h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
            h('span', { className: 'syn-status', 'data-tone': state.error ? 'error' : state.loading ? 'idle' : 'ok' },
              h('span', { className: 'syn-dot' }),
              state.loading ? '读取中…' : state.error ? '连接失败' : '已连接',
            ),
            h('button', { className: 'syn-btn syn-btn-ghost', onClick: () => setView('settings') }, '设置'),
            h('button', { className: 'syn-btn syn-btn-ghost', disabled: state.loading, onClick: load }, state.loading ? '刷新中…' : '刷新'),
          ),
        ),

        state.error
          ? h('div', { className: 'syn-alert', 'data-kind': 'error' }, '读取失败：' + state.error)
          : null,

        data
          ? h('div', { className: 'syn-dash' },
              h('section', { className: 'syn-card', style: { gridColumn: '1 / -1' } },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, '异常分析'),
                  h('p', { className: 'syn-card-desc' }, data.anomalies.length === 0 ? '未发现明显异常' : `发现 ${data.anomalies.length} 项，按严重程度排序`),
                ),
                h('div', { className: 'syn-form' },
                  data.anomalies.length === 0
                    ? h('div', { className: 'syn-dim' }, '容量、SMART、温度、RAID、Docker 与系统告警均未发现问题。')
                    : h('div', { className: 'syn-list' }, data.anomalies.map((item, index) =>
                        h('div', { key: index, className: 'syn-item' },
                          h('span', { className: 'syn-badge', 'data-level': item.level },
                            item.level === 'critical' ? '严重' : item.level === 'warn' ? '注意' : '提示'),
                          h('span', { style: { flex: 1 } }, h('b', null, item.title), h('span', { className: 'syn-dim' }, ' · ' + item.detail)),
                        ))),
                ),
              ),
              h('section', { className: 'syn-card' },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, '系统'),
                  h('p', { className: 'syn-card-desc' }, system ? '来自 SYNO.Core.System' : '该账号无权读取系统信息'),
                ),
                h('div', { className: 'syn-form' },
                  h(Kv, { label: '型号', value: system ? (system.model || '—') : '—' }),
                  h(Kv, { label: 'DSM', value: system ? (system.firmware_ver || '—') : '—' }),
                  h(Kv, { label: '序列号', value: system ? (system.serial || '—') : '—' }),
                  h(Kv, { label: '运行时间', value: system ? fmtUptime(system.up_time ?? system.uptime) : '—' }),
                  h(Kv, { label: '温度', value: system && (system.sys_temp ?? system.temperature) !== undefined ? String(system.sys_temp ?? system.temperature) + '°C' : '—' }),
                ),
              ),
              h('section', { className: 'syn-card' },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, '资源'),
                  h('p', { className: 'syn-card-desc' }, 'CPU 与内存占用'),
                ),
                h('div', { className: 'syn-form' },
                  h(Kv, { label: 'CPU 用户', value: cpu ? String(cpu.user_load ?? '—') + '%' : '—' }),
                  h(Kv, { label: 'CPU 系统', value: cpu ? String(cpu.system_load ?? '—') + '%' : '—' }),
                  h(Kv, { label: '内存', value: memory && memory.totalBytes ? `${fmtBytes(memory.usedBytes)} / ${fmtBytes(memory.totalBytes)}` : '—' }),
                  memoryPercent === undefined ? null : h('div', { className: 'syn-bar' }, h('i', { style: { width: memoryPercent + '%' } })),
                ),
              ),
              h('section', { className: 'syn-card', style: { gridColumn: '1 / -1' } },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, '存储'),
                  h('p', { className: 'syn-card-desc' }, data.volumes.length === 0 ? '没有读到卷信息（可能需要管理员权限）' : `共 ${data.volumes.length} 个卷`),
                ),
                h('div', { className: 'syn-form' },
                  data.volumes.map((volume) => {
                    const total = Number(volume.total)
                    const used = Number(volume.used)
                    const percent = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : undefined
                    return h('div', { key: String(volume.id) },
                      h('div', { className: 'syn-kv' },
                        h('span', null, String(volume.id || '?')),
                        h('b', null, percent === undefined ? '—' : `${percent}%`),
                      ),
                      h('div', { className: 'syn-dim', style: { fontSize: 12 } },
                        `${fmtBytes(used)} / ${fmtBytes(total)} · ${volume.fsType || '?'} ${volume.raidType ? '· ' + volume.raidType : ''} · ${volume.status || '?'}`),
                      percent === undefined ? null : h('div', { className: 'syn-bar' }, h('i', { style: { width: percent + '%' } })),
                    )
                  }),
                ),
              ),
              h('section', { className: 'syn-card' },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, '任务与共享'),
                  h('p', { className: 'syn-card-desc' }, 'Download Station 与共享文件夹'),
                ),
                h('div', { className: 'syn-form' },
                  h(Kv, { label: '共享文件夹', value: data.shares === null ? '—' : String(data.shares) + ' 个' }),
                  h(Kv, { label: '下载任务', value: data.downloadsUnavailable ? '不可用（Download Station 未启用）' : data.downloads === null ? '—' : `${data.downloads.active} 个进行中 / 共 ${data.downloads.total}` }),
                  h(Kv, { label: '已装套件', value: data.packages === null ? '—' : String(data.packages.length) + ' 个' }),
                ),
              ),
              h('section', { className: 'syn-card', style: expanded ? { gridColumn: '1 / -1' } : undefined },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, 'Docker'),
                  h('p', { className: 'syn-card-desc' }, data.docker.unavailable
                    ? '需要管理员账号或 Docker 未启动'
                    : `${data.docker.containers.length} 个容器（${data.docker.source === 'ssh' ? 'SSH 实测' : 'DSM Docker API'}）`),
                ),
                h('div', { className: 'syn-form' },
                  data.docker.unavailable
                    ? h('div', { className: 'syn-dim' }, 'Docker API 不可用（权限不足或套件未启动）')
                    : data.docker.containers.length === 0
                      ? h('div', { className: 'syn-dim' }, '没有容器')
                      : h('div', { className: 'syn-list' }, data.docker.containers.map((container, index) => {
                          const name = container.name || '?'
                          const open = expanded === name
                          const isVpn = /openvpn/i.test(name)
                          const rows = [
                            h('div', {
                              key: 'row-' + index,
                              className: 'syn-item syn-item-click',
                              title: isVpn ? '查看连接信息' : '点击展开',
                              onClick: () => toggleContainer(name),
                            },
                              h('span', { className: 'syn-caret' }, open ? '▾' : '▸'),
                              h('span', { style: { flex: 1 } }, name),
                              h('span', { className: 'syn-dim' }, container.status === 'running' ? '运行中' : (container.status || '未知')),
                            ),
                          ]
                          if (open) {
                            rows.push(h('div', { key: 'detail-' + index, className: 'syn-vpn' },
                              isVpn
                                ? renderVpnDetail(vpn, loadVpn)
                                : h('div', { className: 'syn-dim' }, '该容器没有可展开的连接信息。'),
                            ))
                          }
                          return rows
                        })),
                  h('div', { className: 'syn-dim', style: { fontSize: 11, marginTop: 6 } }, data.docker.sshError
                    ? 'SSH 探测失败：' + data.docker.sshError
                    : data.docker.source === 'ssh'
                      ? '数据来自 NAS 上的 docker ps；点容器可展开，OpenVPN 会显示当前连接。'
                      : 'DSM 接口可能看不到用 docker CLI/SSH 直接创建的容器；可在上方开启“通过 SSH 读取容器”。'),
                ),
              ),
              h('section', { className: 'syn-card', style: { gridColumn: '1 / -1' } },
                h('div', { className: 'syn-card-head' },
                  h('h3', { className: 'syn-card-title' }, '服务与套件'),
                  h('p', { className: 'syn-card-desc' }, data.packages === null ? '没有读到套件（可能需要管理员权限）' : `已安装 ${data.packages.length} 个套件`),
                ),
                h('div', { className: 'syn-form' },
                  data.packages === null
                    ? h('div', { className: 'syn-dim' }, '不可用')
                    : h('div', { className: 'syn-list syn-scroll-list' }, data.packages.map((pkg) =>
                        h('div', { key: pkg.id || pkg.name, className: 'syn-item' },
                          h('span', { style: { flex: 1 } }, pkg.name || pkg.id),
                          h('span', { className: 'syn-dim' }, pkg.version || ''),
                        ))),
                ),
              ),
            )
          : null,

        data && data.errors && data.errors.length > 0
          ? h('section', { className: 'syn-card' },
              h('div', { className: 'syn-card-head' },
                h('h3', { className: 'syn-card-title' }, '部分数据读取失败'),
                h('p', { className: 'syn-card-desc' }, '这些接口需要更高权限；其余部分仍可正常使用。'),
              ),
              h('div', { className: 'syn-form' },
                h('ul', { className: 'syn-errors' }, data.errors.map((message, index) => h('li', { key: index }, message))),
              ),
            )
          : null,
      )
    }

    function apply(ctx) {
      const connection = ctx.get('connection')
      const invoke = makeInvoke(connection)
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: NS,
      }, (props) => h(SettingsPage, { ...props, invoke })))
      ctx.slots.inject('main', () => ctx.slots.register({
        name: 'main',
        key: PANEL_ID,
        locale: NS,
      }, (props) => h(NasPage, { ...props, invoke })))
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
        name: 'sidebar.panellist',
        id: PANEL_ID,
        order: 20,
        label: () => '群晖 NAS',
        locale: NS,
      }, NasPanelIcon))
    }

    return { name: NS, inject: ['slots', 'connection'], apply, SettingsPage, NasPage }

  },
})
