/**
 * Turn one dashboard payload into a short, ordered anomaly list.
 *
 * Only observations the read-only APIs actually returned are judged; a section
 * the account cannot read is never reported as healthy or unhealthy. Levels:
 * `critical` needs attention now, `warn` should be looked at, `info` is a
 * standing condition worth knowing (unsupported disk, scrub never run).
 */

/** @typedef {{ level: 'critical' | 'warn' | 'info', title: string, detail: string }} Anomaly */

/** @param {string} path @param {unknown} value */
const unknown = (value) => value === undefined || value === null

/**
 * @param {{ volumes?: any[], pools?: any[], disks?: any[], system?: any, docker?: any, scrubbingStatus?: string }} input
 * @returns {Anomaly[]}
 */
export function analyzeHealth(input) {
  /** @type {Anomaly[]} */
  const anomalies = []
  const system = input.system
  const volumes = Array.isArray(input.volumes) ? input.volumes : []
  const pools = Array.isArray(input.pools) ? input.pools : []
  const disks = Array.isArray(input.disks) ? input.disks : []

  for (const volume of volumes) {
    const id = String(volume?.id ?? '卷')
    const status = volume?.status
    if (!unknown(status) && status !== 'normal') {
      anomalies.push({ level: 'critical', title: `${id} 状态异常`, detail: `状态为 ${status}` })
    }
    if (volume?.is_writable === false) {
      anomalies.push({ level: 'critical', title: `${id} 不可写`, detail: '卷当前为只读或不可写状态' })
    }
    const total = Number(volume?.total)
    const used = Number(volume?.used)
    if (Number.isFinite(total) && total > 0 && Number.isFinite(used)) {
      const ratio = used / total
      if (ratio >= 0.9) {
        anomalies.push({ level: 'critical', title: `${id} 空间不足`, detail: `已用 ${Math.round(ratio * 100)}%，低于 10% 剩余空间` })
      } else if (ratio >= 0.8) {
        anomalies.push({ level: 'warn', title: `${id} 空间偏高`, detail: `已用 ${Math.round(ratio * 100)}%` })
      }
    }
    if (volume?.is_inode_full === true) {
      anomalies.push({ level: 'warn', title: `${id} inode 用尽`, detail: '文件数量达到 inode 上限' })
    }
    if (Number(volume?.disk_failure_number) > 0) {
      anomalies.push({ level: 'critical', title: `${id} 有掉盘记录`, detail: `disk_failure_number=${volume.disk_failure_number}` })
    }
  }

  for (const pool of pools) {
    const id = String(pool?.id ?? '存储池')
    for (const raid of Array.isArray(pool?.raids) ? pool.raids : []) {
      if (!unknown(raid?.raidStatus) && raid.raidStatus !== 1) {
        anomalies.push({ level: 'critical', title: `${id} RAID 降级`, detail: `raidStatus=${raid.raidStatus}` })
      }
    }
    if (Number(pool?.disk_failure_number) > 0) {
      anomalies.push({ level: 'critical', title: `${id} 有掉盘记录`, detail: `disk_failure_number=${pool.disk_failure_number}` })
    }
  }

  for (const disk of disks) {
    const id = String(disk?.id ?? disk?.longName ?? '磁盘')
    if (!unknown(disk?.smart_status) && disk.smart_status !== 'normal') {
      anomalies.push({ level: 'critical', title: `${id} SMART 异常`, detail: `SMART 状态 ${disk.smart_status}` })
    }
    if (!unknown(disk?.status) && disk.status !== 'normal') {
      anomalies.push({ level: 'critical', title: `${id} 状态异常`, detail: `状态 ${disk.status}` })
    }
    if (disk?.exceed_bad_sector_thr === true) {
      anomalies.push({ level: 'critical', title: `${id} 坏道超阈值`, detail: 'SMART 坏道计数超过厂商阈值' })
    }
    if (disk?.below_remain_life_thr === true) {
      anomalies.push({ level: 'warn', title: `${id} 寿命偏低`, detail: '剩余寿命低于告警阈值' })
    }
    const temp = Number(disk?.temp)
    if (Number.isFinite(temp)) {
      if (temp >= 60) anomalies.push({ level: 'critical', title: `${id} 温度过高`, detail: `${temp}°C` })
      else if (temp >= 50) anomalies.push({ level: 'warn', title: `${id} 温度偏高`, detail: `${temp}°C` })
    }
    if (disk?.compatibility === 'not_in_support') {
      anomalies.push({ level: 'info', title: `${id} 不在兼容列表`, detail: `${disk?.model ?? '型号未知'} 未被群晖官方兼容列表收录` })
    }
  }

  if (system) {
    if (system.sys_tempwarn === true || system.systempwarn === true || system.temperature_warning === true) {
      anomalies.push({ level: 'warn', title: '系统告警标志', detail: 'DSM 报告了系统温度或电源告警' })
    }
    const temp = Number(system.sys_temp)
    if (Number.isFinite(temp) && temp >= 65) {
      anomalies.push({ level: 'warn', title: 'NAS 温度偏高', detail: `系统温度 ${temp}°C` })
    }
  }

  if (input.scrubbingStatus === 'has_not_run_yet') {
    anomalies.push({ level: 'info', title: '从未执行过数据清理', detail: '存储池从未跑过 scrub，无法提前发现静默损坏（单盘无冗余时尤其建议定期跑）' })
  }

  const docker = input.docker
  if (docker && Array.isArray(docker.containers)) {
    const stopped = docker.containers.filter((container) => {
      const status = String(container?.status ?? '').toLowerCase()
      return status !== '' && status !== 'running'
    })
    if (stopped.length > 0) {
      anomalies.push({
        level: 'info',
        title: `${stopped.length} 个 Docker 容器未运行`,
        detail: stopped.map((container) => container?.name).filter(Boolean).join('、') + '（DSM Docker API 可能漏掉用 docker CLI 创建的容器）',
      })
    }
  }

  return anomalies
}
