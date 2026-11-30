/**
 * Read-only Synology tools.
 *
 * Every tool formats its own bounded text answer; the host half wraps the
 * result in one text block. No tool mutates DSM state.
 */

import { collectOverview } from './overview.js'
import { memoryUsage } from './metrics.js'

export { memoryUsage }

const SYSTEM_APIS = ['SYNO.Core.System', 'SYNO.Core.System.Utilization', 'SYNO.Storage.CGI.Storage']

/**
 * @param {unknown} value
 * @returns {string} compact JSON
 */
function json(value) {
  return JSON.stringify(value, null, 2)
}

/**
 * @param {number} bytes
 * @returns {string} human readable size
 */
export function formatBytes(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value < 0) return '未知'
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  let index = 0
  let size = value
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024
    index += 1
  }
  return `${size >= 100 || index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`
}

/**
 * @param {string | number | undefined} value DSM `up_time` ("197:4:19") or seconds
 * @returns {string} readable uptime
 */
export function formatUptime(value) {
  if (typeof value === 'string' && value.includes(':')) {
    const parts = value.split(':').map((part) => Number(part))
    if (parts.every((part) => Number.isFinite(part))) {
      const [days, hours, minutes] = parts
      return `${days} 天 ${hours} 小时 ${minutes} 分`
    }
  }
  const seconds = Number(value)
  if (!Number.isFinite(seconds) || seconds <= 0) return '未知'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  if (days > 0) return `${days} 天 ${hours} 小时`
  const minutes = Math.floor((seconds % 3600) / 60)
  return `${hours} 小时 ${minutes} 分`
}

/**
 * @param {Record<string, any>} info `SYNO.Core.System.info`
 * @returns {number | undefined} system temperature in °C
 */
export function systemTemperature(info) {
  const value = info?.sys_temp ?? info?.temperature
  return typeof value === 'number' ? value : undefined
}


/**
 * @param {string} path
 * @returns {string} normalized absolute DSM path
 */
function assertAbsolutePath(value, label = 'path') {
  const text = String(value ?? '').trim()
  if (!text.startsWith('/')) {
    throw new Error(`${label} 必须是 DSM 绝对路径（以 / 开头），例如 /volume1/photo`)
  }
  return text
}

/**
 * @typedef {{
 *   name: string,
 *   description: string,
 *   parameters: Record<string, unknown>,
 *   run: (client: import('./synology.js').SynologyClient, args: Record<string, any>) => Promise<string>,
 * }} ToolDefinition
 */

/** @type {ToolDefinition[]} */
export const TOOLS = [
  {
    name: 'synology_status',
    description: '查询群晖 NAS 基础状态：型号、DSM 版本、序列号、运行时间、CPU/内存占用与实时网络吞吐。只读。',
    parameters: {},
    async run(client) {
      const info = await client.call('SYNO.Core.System', 'info', {}, { version: 1 })
      let utilization
      try {
        utilization = await client.call('SYNO.Core.System.Utilization', 'get', {}, { version: 1 })
      } catch {
        utilization = undefined
      }
      const temperature = systemTemperature(info)
      const lines = [
        `型号：${info?.model ?? info?.model_name ?? '未知'}`,
        `DSM：${info?.firmware_ver ?? info?.version ?? '未知'}`,
        `序列号：${info?.serial ?? '未知'}`,
        `运行时间：${formatUptime(info?.up_time ?? info?.uptime)}`,
        temperature !== undefined ? `系统温度：${temperature}°C` : undefined,
      ].filter(Boolean)
      const cpu = utilization?.cpu
      if (cpu) {
        lines.push(`CPU：${cpu.user_load ?? cpu.user ?? '?'}% 用户 / ${cpu.system_load ?? cpu.system ?? '?'}% 系统`)
        const total = cpu['15min_load'] ?? cpu['1min_load']
        if (total !== undefined) lines.push(`CPU 负载（15 分钟）：${total}`)
      }
      const memory = memoryUsage(utilization)
      if (memory.percent !== undefined) {
        lines.push(`内存：${formatBytes(memory.usedBytes)} / ${formatBytes(memory.totalBytes)}（${memory.percent}%）`)
      }
      const network = utilization?.network
      if (Array.isArray(network) && network.length > 0) {
        const rows = network.map((item) => `${item.device ?? '?'} ↓${formatBytes(item.rx)} ↑${formatBytes(item.tx)}`)
        lines.push(`网络：${rows.join('；')}`)
      }
      return lines.join('\n')
    },
  },
  {
    name: 'synology_storage',
    description: '查询群晖 NAS 存储：存储池/卷的容量与占用、磁盘型号与健康状态、RAID 类型。只读。',
    parameters: {},
    async run(client) {
      const data = await client.call('SYNO.Storage.CGI.Storage', 'load_info', {}, { version: 1 })
      const lines = []
      const volumes = Array.isArray(data?.volumes) ? data.volumes : []
      if (volumes.length === 0) lines.push('（未读到卷信息）')
      for (const volume of volumes) {
        const total = volume?.size?.total ?? volume?.total_size
        const used = volume?.size?.used ?? volume?.used_size
        const percent = total ? Math.round((Number(used) / Number(total)) * 100) : undefined
        lines.push(
          `卷 ${volume?.id ?? volume?.display_name ?? '?'}：${formatBytes(used)} / ${formatBytes(total)}` +
            (percent === undefined ? '' : `（${percent}%）`) +
            `，${volume?.fs_type ?? '?'}，状态 ${volume?.status ?? '?'}` +
            (volume?.raid_type ? `，RAID ${volume.raid_type}` : ''),
        )
      }
      const disks = Array.isArray(data?.disks) ? data.disks : []
      for (const disk of disks) {
        lines.push(
          `磁盘 ${disk?.id ?? '?'}：${disk?.model ?? '?'}，${formatBytes(disk?.size_total ?? disk?.size)}，` +
            `温度 ${disk?.temp ?? '?'}°C，状态 ${disk?.status ?? '?'}` +
            (disk?.smart_status ? `，SMART ${disk.smart_status}` : ''),
        )
      }
      const pools = Array.isArray(data?.pools) ? data.pools : []
      for (const pool of pools) {
        lines.push(`存储池 ${pool?.id ?? '?'}：${pool?.raid_type ?? '?'}，状态 ${pool?.status ?? '?'}`)
      }
      return lines.join('\n')
    },
  },
  {
    name: 'synology_shares',
    description: '列出群晖 NAS 的共享文件夹（名称、路径、描述、是否加密、回收站状态）。只读。',
    parameters: {},
    async run(client) {
      const data = await client.call('SYNO.Core.Share', 'list', { additional: 'description,recycle_bin' }, { version: 1 })
      const shares = Array.isArray(data?.shares) ? data.shares : Array.isArray(data) ? data : []
      if (shares.length === 0) return '（没有读取到共享文件夹，可能是权限不足）'
      return shares
        .map((share) => {
          const name = share?.name ?? '?'
          const path = share?.path ?? `/volume1/${name}`
          const tags = []
          if (share?.is_encrypted || share?.encrypted) tags.push('加密')
          if (share?.recycle_bin_enabled) tags.push('回收站开')
          if (share?.desc || share?.description) tags.push(String(share.desc ?? share.description))
          return `${name}  ${path}${tags.length ? `  [${tags.join(' / ')}]` : ''}`
        })
        .join('\n')
    },
  },
  {
    name: 'synology_files',
    description:
      '浏览与查询群晖文件：action=list 列目录、action=info 查路径属性、action=search 递归搜索文件名、action=md5 计算文件 MD5。只读，路径必须是 DSM 绝对路径（如 /volume1/photo）。',
    parameters: {
      action: {
        type: 'string',
        required: true,
        description: '操作：list（列目录）、info（路径属性）、search（按文件名搜索）、md5（计算 MD5）',
        enum: ['list', 'info', 'search', 'md5'],
      },
      path: {
        type: 'string',
        required: true,
        description: 'DSM 绝对路径；search 时是搜索的起始目录，md5 时是文件路径',
      },
      pattern: {
        type: 'string',
        description: 'search 时的文件名匹配模式，例如 *.pdf 或 2026*',
      },
      limit: {
        type: 'number',
        description: '最多返回条数（list 默认 100，最大 500；search 默认 50，最大 200）',
      },
      offset: {
        type: 'number',
        description: 'list 的起始偏移，默认 0',
      },
      recursive: {
        type: 'boolean',
        description: 'search 是否递归子目录，默认 true',
      },
    },
    async run(client, args) {
      const action = String(args.action ?? 'list')
      if (action === 'list') {
        const limit = Math.min(Math.max(Number(args.limit) || 100, 1), 500)
        const offset = Math.max(Number(args.offset) || 0, 0)
        const data = await client.call(
          'SYNO.FileStation.List',
          'list',
          {
            folder_path: assertAbsolutePath(args.path),
            offset,
            limit,
            additional: 'size,time,type,real_path',
            sort_by: 'name',
          },
          { version: 2 },
        )
        const files = Array.isArray(data?.files) ? data.files : []
        const lines = [`目录 ${args.path}（offset ${offset}，共 ${data?.total ?? files.length} 项）`]
        for (const file of files) {
          const additional = file?.additional ?? {}
          const time = additional?.time?.mtime ? new Date(Number(additional.time.mtime) * 1000).toISOString().slice(0, 16).replace('T', ' ') : ''
          lines.push(
            `${file?.isdir ? '[目录]' : '[文件]'} ${file?.name ?? '?'}` +
              (file?.isdir ? '' : `  ${formatBytes(additional?.size)}`) +
              (time ? `  ${time}` : ''),
          )
        }
        if (files.length === 0) lines.push('（空目录）')
        return lines.join('\n')
      }
      if (action === 'info') {
        const data = await client.call(
          'SYNO.FileStation.List',
          'getinfo',
          { path: assertAbsolutePath(args.path), additional: 'size,time,type,real_path,owner,perm' },
          { version: 2 },
        )
        return json(data?.files?.[0] ?? data)
      }
      if (action === 'search') {
        const pattern = String(args.pattern ?? '').trim()
        if (pattern === '') throw new Error('search 需要 pattern 参数（如 *.pdf）')
        const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 200)
        const recursive = args.recursive !== false
        const start = await client.call(
          'SYNO.FileStation.Search',
          'start',
          {
            folder_path: assertAbsolutePath(args.path),
            pattern,
            recursive: recursive ? 'true' : 'false',
          },
          { version: 1 },
        )
        const taskId = start?.taskid
        if (taskId === undefined) return '搜索任务创建失败（未返回 taskid）'
        const lines = [`搜索 ${args.path} 下匹配 ${pattern} 的文件（任务 ${taskId}）`]
        try {
          const result = await client.call('SYNO.FileStation.Search', 'list', { taskid: taskId, offset: 0, limit }, { version: 1 })
          const files = Array.isArray(result?.files) ? result.files : []
          if (files.length === 0) lines.push('（没有匹配项；大目录可稍后重试）')
          for (const file of files) {
            const additional = file?.additional ?? {}
            lines.push(`${file?.isdir ? '[目录]' : '[文件]'} ${additional?.real_path ?? file?.path ?? file?.name ?? '?'}`)
          }
          lines.push(`共 ${result?.total ?? files.length} 项（最多显示 ${limit} 项）`)
        } finally {
          await client.call('SYNO.FileStation.Search', 'stop', { taskid: taskId }, { version: 1 }).catch(() => {})
        }
        return lines.join('\n')
      }
      if (action === 'md5') {
        const start = await client.call('SYNO.FileStation.MD5', 'start', { path: assertAbsolutePath(args.path) }, { version: 1 })
        const taskId = start?.taskid
        if (taskId === undefined) return 'MD5 任务创建失败（未返回 taskid）'
        const deadline = Date.now() + Math.min(Number(args.timeoutMs) || 120000, 600000)
        while (Date.now() < deadline) {
          const status = await client.call('SYNO.FileStation.MD5', 'status', { taskid: taskId }, { version: 1 })
          if (status?.finished) return `MD5：${status.md5 ?? '未知'}\n路径：${args.path}`
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
        return `MD5 计算超时（任务 ${taskId} 仍在 NAS 上运行）`
      }
      throw new Error(`未知 action：${action}`)
    },
  },
  {
    name: 'synology_downloads',
    description: '查看群晖 Download Station 的下载任务：名称、状态、进度、速度。只读。',
    parameters: {
      limit: { type: 'number', description: '最多返回任务数，默认 50，最大 200' },
    },
    async run(client, args) {
      const limit = Math.min(Math.max(Number(args.limit) || 50, 1), 200)
      let data
      try {
        data = await client.call(
          'SYNO.DownloadStation.Task',
          'list',
          { offset: 0, limit, additional: 'detail,transfer' },
          { version: 1 },
        )
      } catch (error) {
        if (error?.code === 'api_102' || error?.code === 'api_103') {
          return 'Download Station API 不可用：该 DSM 没有开放 SYNO.DownloadStation 接口（套件未启用，或这个账号没有 Download Station 权限）。'
        }
        throw error
      }
      const tasks = Array.isArray(data?.tasks) ? data.tasks : []
      if (tasks.length === 0) return '（没有下载任务）'
      return tasks
        .map((task) => {
          const detail = task?.additional?.detail ?? {}
          const transfer = task?.additional?.transfer ?? {}
          const size = detail?.size !== undefined ? formatBytes(detail.size) : '?'
          const progress = transfer?.size_downloaded !== undefined && detail?.size
            ? `${Math.round((Number(transfer.size_downloaded) / Number(detail.size)) * 100)}%`
            : '?'
          return `${task?.title ?? task?.id ?? '?'}  [${task?.status ?? '?'}]  ${progress}  大小 ${size}`
        })
        .join('\n')
    },
  },
  {
    name: 'synology_docker',
    description: '查看群晖 Docker 容器：名称、镜像、运行状态。需要管理员账号且 Docker 套件已启动；否则返回权限提示。只读。',
    parameters: {},
    async run(client) {
      let data
      try {
        // DSM rejects this API unless limit/offset are supplied (error 114).
        data = await client.call('SYNO.Docker.Container', 'list', { limit: 200, offset: 0 }, { version: 1 })
      } catch (error) {
        if (error?.code === 'api_114' || error?.code === 'api_105' || error?.code === 'api_102') {
          return 'Docker 容器列表不可用：需要管理员账号，且 DSM 的 Docker 套件必须已启动。'
        }
        throw error
      }
      const containers = Array.isArray(data?.containers) ? data.containers : []
      const caveat = '（来源：DSM Docker API；用 docker CLI/SSH 直接创建的容器可能不显示在这份列表里）'
      if (containers.length === 0) return `（没有 Docker 容器）\n${caveat}`
      return containers
        .map((container) => {
          const flag = container?.status === 'running' ? '[运行中]' : '[已停止]'
          const up = container?.up_status ? `  ${container.up_status}` : ''
          return `${flag} ${container?.name ?? '?'}  ${container?.image ?? '?'}${up}`
        })
        .join('\n') + `\n${caveat}`
    },
  },
  {
    name: 'synology_health',
    description: '对群晖 NAS 做一次只读健康检查：汇总容量、SMART、温度、RAID、Docker 容器与系统告警，按 critical / warn / info 列出发现的异常。只读。',
    parameters: {},
    async run(client) {
      const data = await collectOverview(client)
      const anomalies = Array.isArray(data?.anomalies) ? data.anomalies : []
      const lines = []
      if (anomalies.length === 0) {
        lines.push('未发现明显异常。')
      } else {
        const counts = { critical: 0, warn: 0, info: 0 }
        for (const anomaly of anomalies) counts[anomaly.level] = (counts[anomaly.level] ?? 0) + 1
        lines.push(`发现 ${anomalies.length} 项：critical ${counts.critical} / warn ${counts.warn} / info ${counts.info}`)
        for (const anomaly of anomalies) lines.push(`[${anomaly.level}] ${anomaly.title}：${anomaly.detail}`)
      }
      if (Array.isArray(data?.errors) && data.errors.length > 0) lines.push(`\n未读取的部分：${data.errors.join('；')}`)
      return lines.join('\n')
    },
  },
  {
    name: 'synology_packages',
    description: '列出群晖 NAS 已安装的套件（名称、版本、状态）。只读。',
    parameters: {},
    async run(client) {
      const data = await client.call('SYNO.Core.Package', 'list', {}, { version: 1 })
      const packages = Array.isArray(data?.packages) ? data.packages : Array.isArray(data) ? data : []
      if (packages.length === 0) return '（没有读取到套件，可能是权限不足）'
      return packages
        .map((pkg) => `${pkg?.name ?? pkg?.id ?? '?'}  ${pkg?.version ?? '?'}  ${pkg?.status ?? ''}`.trim())
        .join('\n')
    },
  },
  {
    name: 'synology_test_connection',
    description: '测试当前配置的群晖 NAS 连接：登录、读取型号与 DSM 版本并返回耗时。只读。',
    parameters: {},
    async run(client) {
      const started = Date.now()
      const info = await client.call('SYNO.Core.System', 'info', {}, { version: 1 })
      return `连接成功（${Date.now() - started}ms）\n型号：${info?.model ?? '未知'}\nDSM：${info?.firmware_ver ?? '未知'}\n序列号：${info?.serial ?? '未知'}`
    },
  },
]

/** APIs this connector depends on; used by diagnostics. */
export { SYSTEM_APIS }
