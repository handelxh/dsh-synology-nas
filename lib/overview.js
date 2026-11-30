/**
 * Aggregate the read-only dashboard payload for the browser page.
 *
 * Every section is best-effort: a DSM account without admin rights fails some
 * of these APIs, and a partially readable dashboard is more useful than an
 * error page. Failures are listed in `errors` instead of aborting the read.
 * An optional package whose API is not exposed (Download Station on some DSM
 * builds) is reported as `downloadsUnavailable`, not as an error.
 */

import { memoryUsage } from './metrics.js'
import { analyzeHealth } from './health.js'

/** @param {unknown} error */
function apiCode(error) {
  return /** @type {{ code?: string }} */ (error)?.code
}

function unavailableApi(error) {
  const code = apiCode(error)
  return code === 'api_102' || code === 'api_103' || code === 'api_114'
}

/**
 * @param {import('./synology.js').SynologyClient} client
 */
export async function collectOverview(client) {
  /** @type {string[]} */
  const errors = []
  const attempt = async (label, run) => {
    try {
      return await run()
    } catch (error) {
      errors.push(`${label}：${error?.message ?? String(error)}`)
      return null
    }
  }

  const system = await attempt('系统信息', () => client.call('SYNO.Core.System', 'info', {}, { version: 1 }))
  const utilization = await attempt('资源占用', () => client.call('SYNO.Core.System.Utilization', 'get', {}, { version: 1 }))
  const storage = await attempt('存储', () => client.call('SYNO.Storage.CGI.Storage', 'load_info', {}, { version: 1 }))
  const shareData = await attempt('共享文件夹', () => client.call('SYNO.Core.Share', 'list', {}, { version: 1 }))
  const packageData = await attempt('套件', () => client.call('SYNO.Core.Package', 'list', {}, { version: 1 }))

  /** @type {{ total: number, active: number } | null} */
  let downloads = null
  let downloadsUnavailable = false
  try {
    const taskData = await client.call('SYNO.DownloadStation.Task', 'list', { offset: 0, limit: 200 }, { version: 1 })
    const tasks = Array.isArray(taskData?.tasks) ? taskData.tasks : []
    downloads = {
      total: tasks.length,
      active: tasks.filter((task) => String(task?.status ?? '').toLowerCase() === 'downloading').length,
    }
  } catch (error) {
    if (unavailableApi(error)) downloadsUnavailable = true
    else errors.push(`下载任务：${error?.message ?? String(error)}`)
  }

  /** @type {Array<Record<string, any>>} */
  let containers = []
  let dockerUnavailable = false
  let dockerError = ''
  try {
    // DSM rejects this API unless limit/offset are present (error 114).
    const data = await client.call('SYNO.Docker.Container', 'list', { limit: 200, offset: 0 }, { version: 1 })
    containers = (Array.isArray(data?.containers) ? data.containers : []).map((container) => ({
      name: container?.name,
      image: container?.image,
      status: container?.status,
      upStatus: container?.up_status,
    }))
  } catch (error) {
    if (unavailableApi(error)) dockerUnavailable = true
    else dockerError = String(error?.message ?? error)
  }

  const volumes = (Array.isArray(storage?.volumes) ? storage.volumes : []).map((volume) => ({
    id: volume?.id ?? volume?.display_name,
    status: volume?.status,
    fsType: volume?.fs_type,
    raidType: volume?.raid_type ?? volume?.raidType,
    total: volume?.size?.total ?? volume?.total_size,
    used: volume?.size?.used ?? volume?.used_size,
    diskFailureNumber: volume?.disk_failure_number,
    writable: volume?.is_writable,
    inodeFull: volume?.is_inode_full,
    scrubbingStatus: volume?.scrubbingStatus,
  }))
  const pools = (Array.isArray(storage?.storagePools) ? storage.storagePools : []).map((pool) => ({
    id: pool?.id,
    raidType: pool?.raidType,
    raidStatus: pool?.raids?.[0]?.raidStatus,
    diskFailureNumber: pool?.disk_failure_number,
    scrubbingStatus: pool?.scrubbingStatus,
  }))
  const disks = (Array.isArray(storage?.disks) ? storage.disks : []).map((disk) => ({
    id: disk?.id ?? disk?.longName,
    model: disk?.model,
    status: disk?.status,
    smartStatus: disk?.smart_status,
    temp: disk?.temp,
    compatibility: disk?.compatibility,
    exceedBadSectorThr: disk?.exceed_bad_sector_thr,
    belowRemainLifeThr: disk?.below_remain_life_thr,
    sizeTotal: disk?.size_total,
  }))

  const shares = Array.isArray(shareData?.shares) ? shareData.shares.length : null
  const packages = Array.isArray(packageData?.packages)
    ? packageData.packages.map((pkg) => ({ id: pkg?.id, name: pkg?.name ?? pkg?.id, version: pkg?.version }))
    : null

  const payload = {
    system,
    utilization,
    memory: memoryUsage(utilization),
    volumes,
    pools,
    disks,
    shares,
    downloads,
    downloadsUnavailable,
    packages,
    docker: { containers, unavailable: dockerUnavailable, error: dockerError || undefined },
    scrubbingStatus: volumes.find((volume) => volume.scrubbingStatus)?.scrubbingStatus,
    errors,
  }
  return { ...payload, anomalies: analyzeHealth(payload) }
}
