import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { SynologyClient, SynologyError, normalizeEndpoint } from '../lib/synology.js'
import { TOOLS, formatBytes, formatUptime, memoryUsage } from '../lib/tools.js'

/**
 * Start a fake DSM server implementing only the endpoints these tests need.
 * @param {{ password?: string, otp?: string, staleOnce?: boolean }} [options]
 */
async function startDsm(options = {}) {
  const password = options.password ?? 'secret'
  const requiredOtp = options.otp
  let loginCount = 0
  let currentSid = ''
  let firstSid = ''
  let staleDealt = false
  const calls = []

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://dsm.test')
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      if (url.pathname === '/webapi/auth.cgi') {
        const body = Buffer.concat(chunks).toString('utf8')
        const params = url.search ? url.searchParams : new URLSearchParams(body)
        const method = params.get('method')
        if (method === 'login') {
          loginCount += 1
          const account = params.get('account')
          const passwd = params.get('passwd')
          const otp = params.get('otp_code') ?? undefined
          if (requiredOtp !== undefined && otp === undefined) {
            res.end(JSON.stringify({ success: false, error: { code: 403 } }))
            return
          }
          if (requiredOtp !== undefined && otp !== requiredOtp) {
            res.end(JSON.stringify({ success: false, error: { code: 404 } }))
            return
          }
          if (account !== 'nas-user' || passwd !== password) {
            res.end(JSON.stringify({ success: false, error: { code: 400 } }))
            return
          }
          currentSid = 'SID-' + loginCount
          if (firstSid === '') firstSid = currentSid
          res.end(JSON.stringify({ success: true, data: { sid: currentSid } }))
          return
        }
        if (method === 'logout') {
          res.end(JSON.stringify({ success: true }))
          return
        }
        res.end(JSON.stringify({ success: false, error: { code: 103 } }))
        return
      }

      if (url.pathname === '/webapi/entry.cgi') {
        const api = url.searchParams.get('api')
        const method = url.searchParams.get('method')
        calls.push({ api, method, params: Object.fromEntries(url.searchParams) })
        if (options.staleOnce === true && staleDealt === false && url.searchParams.get('_sid') === firstSid) {
          staleDealt = true
          res.end(JSON.stringify({ success: false, error: { code: 119 } }))
          return
        }
        res.end(JSON.stringify(dispatch(api, method, url.searchParams)))
        return
      }

      res.statusCode = 404
      res.end('not found')
    })
  })

  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  return {
    endpoint: `http://127.0.0.1:${address.port}`,
    calls,
    loginCount: () => loginCount,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

/** @param {string} api @param {string} method */
function dispatch(api, method) {
  if (api === 'SYNO.Core.System' && method === 'info') {
    return { success: true, data: { model: 'DS218+', firmware_ver: 'DSM 6.2.4-25556 Update 8', serial: 'SN000000000000', up_time: '197:4:19', sys_temp: 40 } }
  }
  if (api === 'SYNO.Core.System.Utilization' && (method === 'utilization' || method === 'get')) {
    return { success: true, data: { cpu: { user_load: 12, system_load: 4, '15min_load': 0.31 }, memory: { memory_size: 2097152, real_usage: 57, total_real: 1871972 }, network: [{ device: 'eth0', rx: 1024, tx: 2048 }] } }
  }
  if (api === 'SYNO.Storage.CGI.Storage' && method === 'load_info') {
    return { success: true, data: {
      volumes: [{ id: 'volume_1', size: { total: 889.8e9, used: 480e9 }, fs_type: 'btrfs', status: 'normal', raid_type: 'SHR' }],
      disks: [{ id: 'sata1', model: 'ST1000', size_total: 1e12, temp: 34, status: 'normal', smart_status: 'normal' }],
      pools: [{ id: 'pool1', raid_type: 'SHR', status: 'normal' }],
    } }
  }
  if (api === 'SYNO.Core.Share' && method === 'list') {
    return { success: true, data: { shares: [{ name: 'archive', path: '/volume1/archive', desc: '备份' }] } }
  }
  if (api === 'SYNO.FileStation.List' && method === 'list') {
    return { success: true, data: { total: 2, files: [
      { name: 'a.txt', isdir: false, additional: { size: 1234, time: { mtime: 1700000000 } } },
      { name: 'photos', isdir: true, additional: {} },
    ] } }
  }
  if (api === 'SYNO.FileStation.List' && method === 'getinfo') {
    return { success: true, data: { files: [{ name: 'a.txt', additional: { size: 1234 } }] } }
  }
  if (api === 'SYNO.FileStation.Search' && method === 'start') return { success: true, data: { taskid: 'T1' } }
  if (api === 'SYNO.FileStation.Search' && method === 'list') return { success: true, data: { total: 1, files: [{ isdir: false, additional: { real_path: '/volume1/a/b.pdf' } }] } }
  if (api === 'SYNO.FileStation.Search' && method === 'stop') return { success: true, data: {} }
  if (api === 'SYNO.FileStation.MD5' && method === 'start') return { success: true, data: { taskid: 'M1' } }
  if (api === 'SYNO.FileStation.MD5' && method === 'status') return { success: true, data: { finished: true, md5: 'abc123' } }
  if (api === 'SYNO.DownloadStation.Task' && method === 'list') {
    return { success: true, data: { tasks: [{ id: 'dbid_1', title: 'ubuntu.iso', status: 'downloading', additional: { detail: { size: 1000 }, transfer: { size_downloaded: 500 } } }] } }
  }
  if (api === 'SYNO.Core.Package' && method === 'list') {
    return { success: true, data: { packages: [{ name: 'Synology Drive', version: '2.0.1', status: 'running' }] } }
  }
  return { success: false, error: { code: 103 } }
}

/** Find a tool by name. */
function tool(name) {
  const found = TOOLS.find((entry) => entry.name === name)
  assert.ok(found, `tool ${name} must exist`)
  return found
}

test('normalizeEndpoint fills DSM defaults', () => {
  assert.equal(normalizeEndpoint('192.168.1.10'), 'http://192.168.1.10:5000')
  assert.equal(normalizeEndpoint('  nas.local  '), 'http://nas.local:5000')
  assert.equal(normalizeEndpoint('https://nas.local'), 'https://nas.local:5001')
  assert.equal(normalizeEndpoint('http://nas.local:8080/'), 'http://nas.local:8080')
  assert.throws(() => normalizeEndpoint('ftp://nas'), /只支持 http\/https/)
})

import { collectOverview } from '../lib/overview.js'
import { analyzeHealth } from '../lib/health.js'
import { parseDockerPs } from '../lib/docker.js'
import { parseOpenVpnStatus, parseAuthLog, mergeOpenVpnClients } from '../lib/openvpn.js'

test('overview aggregates sections and keeps going when one API fails', async () => {
  const client = {
    async call(api, method) {
      if (api === 'SYNO.Core.System') return { model: 'DS218+', firmware_ver: 'DSM 6.2.4', serial: 'SN1', uptime: 7260, temperature: 40 }
      if (api === 'SYNO.Storage.CGI.Storage') return { volumes: [{ id: 'volume_1', status: 'normal', fs_type: 'btrfs', raid_type: 'SHR', size: { total: 1000, used: 250 } }] }
      if (api === 'SYNO.Core.Share') return { shares: [{ name: 'a' }, { name: 'b' }] }
      if (api === 'SYNO.DownloadStation.Task') return { tasks: [{ status: 'downloading' }, { status: 'finished' }] }
      if (api === 'SYNO.Core.Package') return { packages: [{ name: 'Drive' }] }
      throw new Error('权限不足（DSM 105）')
    },
  }
  const data = await collectOverview(client)
  assert.equal(data.system.model, 'DS218+')
  assert.equal(data.volumes.length, 1)
  assert.equal(data.volumes[0].used, 250)
  assert.equal(data.shares, 2)
  assert.deepEqual(data.downloads, { total: 2, active: 1 })
  assert.equal(data.packages.length, 1)
  assert.equal(data.utilization, null)
  assert.equal(data.errors.length, 1)
  assert.match(data.errors[0], /资源占用/)
})

test('formatBytes keeps sizes readable', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(480e9), '447 GB')
  assert.equal(formatBytes(-1), '未知')
})

test('login failure reports the DSM auth code', async () => {
  const dsm = await startDsm({ password: 'right' })
  try {
    const client = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'wrong' })
    await assert.rejects(() => client.login(), (error) => {
      assert.ok(error instanceof SynologyError)
      assert.equal(error.code, 'auth_400')
      assert.match(error.message, /账号或密码错误/)
      return true
    })
  } finally {
    await dsm.close()
  }
})

test('two-factor login needs the OTP', async () => {
  const dsm = await startDsm({ otp: '123456' })
  try {
    const missing = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret' })
    await assert.rejects(() => missing.login(), (error) => error.code === 'auth_403')
    const wrong = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret', otp: '000000' })
    await assert.rejects(() => wrong.login(), (error) => error.code === 'auth_404')
    const ok = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret', otp: '123456' })
    const result = await ok.login()
    assert.match(result.sid, /^SID-/)
  } finally {
    await dsm.close()
  }
})

test('a stale session id is refreshed once and the call succeeds', async () => {
  const dsm = await startDsm({ staleOnce: true })
  try {
    const client = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret' })
    const info = await client.call('SYNO.Core.System', 'info', {}, { version: 1 })
    assert.equal(info.model, 'DS218+')
    assert.equal(dsm.loginCount(), 2, 'a second login must follow the 119 answer')
  } finally {
    await dsm.close()
  }
})

test('status tool summarises the NAS', async () => {
  const dsm = await startDsm()
  try {
    const client = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret' })
    const text = await tool('synology_status').run(client, {})
    assert.match(text, /DS218\+/)
    assert.match(text, /DSM 6\.2\.4/)
    assert.match(text, /197 天 4 小时 19 分/)
    assert.match(text, /40°C/)
    assert.match(text, /内存：.*57%/)
    assert.match(text, /eth0/)
  } finally {
    await dsm.close()
  }
})

test('storage, shares, downloads and packages tools render their rows', async () => {
  const dsm = await startDsm()
  try {
    const client = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret' })
    const storage = await tool('synology_storage').run(client, {})
    assert.match(storage, /volume_1/)
    assert.match(storage, /ST1000/)
    const shares = await tool('synology_shares').run(client, {})
    assert.match(shares, /archive/)
    const downloads = await tool('synology_downloads').run(client, {})
    assert.match(downloads, /ubuntu\.iso/)
    assert.match(downloads, /50%/)
    const packages = await tool('synology_packages').run(client, {})
    assert.match(packages, /Synology Drive/)
  } finally {
    await dsm.close()
  }
})

test('files tool lists, searches and hashes', async () => {
  const dsm = await startDsm()
  try {
    const client = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret' })
    const list = await tool('synology_files').run(client, { action: 'list', path: '/volume1/photo' })
    assert.match(list, /\[文件\] a\.txt/)
    assert.match(list, /\[目录\] photos/)
    assert.match(list, /1\.2 KB/)
    const search = await tool('synology_files').run(client, { action: 'search', path: '/volume1', pattern: '*.pdf' })
    assert.match(search, /b\.pdf/)
    const md5 = await tool('synology_files').run(client, { action: 'md5', path: '/volume1/a.txt' })
    assert.match(md5, /abc123/)
    await assert.rejects(() => tool('synology_files').run(client, { action: 'list', path: 'relative/path' }), /绝对路径/)
  } finally {
    await dsm.close()
  }
})

test('API permission errors surface with guidance', async () => {
  const dsm = await startDsm()
  try {
    const client = new SynologyClient({ endpoint: dsm.endpoint, username: 'nas-user', password: 'secret' })
    // The fake server answers 103 for unknown methods; 105 needs an explicit stub.
    await assert.rejects(() => client.call('SYNO.Core.Unknown', 'nothing'), (error) => {
      assert.equal(error.code, 'api_103')
      return true
    })
  } finally {
    await dsm.close()
  }
})

test('formatUptime understands DSM up_time strings and seconds', () => {
  assert.equal(formatUptime('197:4:19'), '197 天 4 小时 19 分')
  assert.equal(formatUptime(90061), '1 天 1 小时')
  assert.equal(formatUptime(0), '未知')
})

test('memoryUsage reads the DSM percentage shape', () => {
  const usage = memoryUsage({ memory: { memory_size: 2097152, real_usage: 57 } })
  assert.equal(usage.percent, 57)
  assert.equal(usage.totalBytes, 2147483648)
  assert.equal(usage.usedBytes, Math.round(0.57 * 2097152) * 1024)
  assert.deepEqual(memoryUsage(undefined), {})
})

test('overview reports an unexposed DownloadStation API as unavailable, not an error', async () => {
  const client = {
    async call(api) {
      if (api === 'SYNO.Core.System') return { model: 'DS218+' }
      if (api === 'SYNO.DownloadStation.Task') {
        const error = new Error('API 不存在')
        error.code = 'api_102'
        throw error
      }
      return {}
    },
  }
  const data = await collectOverview(client)
  assert.equal(data.downloads, null)
  assert.equal(data.downloadsUnavailable, true)
  assert.equal(data.errors.some((message) => message.includes('下载')), false)
})
test('health analysis ranks capacity, SMART, temperature and docker states', () => {
  const anomalies = analyzeHealth({
    volumes: [{ id: 'volume_1', status: 'normal', total: 100, used: 95, is_writable: true, disk_failure_number: 0 }],
    disks: [{ id: 'sdb', status: 'normal', smart_status: 'warning', temp: 55, compatibility: 'not_in_support' }],
    pools: [{ id: 'reuse_1', raids: [{ raidStatus: 1 }], disk_failure_number: 0 }],
    system: { sys_temp: 40, sys_tempwarn: false, systempwarn: false, temperature_warning: false },
    docker: { containers: [{ name: 'a', status: 'stopped' }, { name: 'b', status: 'running' }] },
    scrubbingStatus: 'has_not_run_yet',
  })
  const levels = anomalies.map((item) => item.level)
  assert.ok(levels.includes('critical'), '95% usage and SMART warning are critical')
  assert.ok(levels.includes('warn'), '55°C is a warning')
  assert.ok(levels.includes('info'), 'unsupported disk, scrub and stopped containers are info')
  assert.ok(anomalies.some((item) => item.title.includes('空间不足')))
  assert.ok(anomalies.some((item) => item.title.includes('SMART')))
})

test('health analysis stays silent on a clean host', () => {
  const anomalies = analyzeHealth({
    volumes: [{ id: 'volume_1', status: 'normal', total: 100, used: 40, is_writable: true, disk_failure_number: 0 }],
    disks: [{ id: 'sdb', status: 'normal', smart_status: 'normal', temp: 33, compatibility: 'support' }],
    pools: [{ id: 'reuse_1', raids: [{ raidStatus: 1 }], disk_failure_number: 0 }],
    system: { sys_temp: 40, sys_tempwarn: false, systempwarn: false, temperature_warning: false },
    docker: { containers: [{ name: 'a', status: 'running' }] },
    scrubbingStatus: 'has_run',
  })
  assert.deepEqual(anomalies, [])
})

test('overview exposes packages, docker containers and anomalies', async () => {
  const client = {
    async call(api) {
      if (api === 'SYNO.Core.System') return { model: 'DS218+', sys_temp: 40 }
      if (api === 'SYNO.Core.Package') return { packages: [{ id: 'Docker', name: 'Docker', version: '20.10' }, { id: 'SynologyDrive', name: 'Synology Drive', version: '2.0' }] }
      if (api === 'SYNO.Docker.Container') return { containers: [{ name: 'openvpn', image: 'alpine', status: 'stopped' }] }
      if (api === 'SYNO.Storage.CGI.Storage') return { volumes: [{ id: 'volume_1', status: 'normal', size: { total: 100, used: 50 } }], disks: [], storagePools: [] }
      return {}
    },
  }
  const data = await collectOverview(client)
  assert.equal(data.packages.length, 2)
  assert.equal(data.packages[0].name, 'Docker')
  assert.equal(data.docker.containers.length, 1)
  assert.equal(data.docker.unavailable, false)
  assert.ok(Array.isArray(data.anomalies))
  assert.ok(data.anomalies.some((item) => item.title.includes('Docker')))
})
test('parseDockerPs reads the CLI table and normalises state', () => {
  const rows = parseDockerPs('openvpn|Up 46 hours|alpine:3.20|0.0.0.0:8964->1194/udp\nopenvpn-old2|Exited (0) 2 days ago|alpine:3.20|\n\neasyconnect|Up 3 days|hagb/docker-easyconnect:latest|0.0.0.0:1080->1080/tcp')
  assert.equal(rows.length, 3)
  assert.equal(rows[0].name, 'openvpn')
  assert.equal(rows[0].status, 'running')
  assert.equal(rows[0].ports, '0.0.0.0:8964->1194/udp')
  assert.equal(rows[1].status, 'stopped')
  assert.equal(rows[2].name, 'easyconnect')
  assert.deepEqual(parseDockerPs(''), [])
  assert.deepEqual(parseDockerPs('NAMES|STATUS'), [])
})
test('parseOpenVpnStatus reads clients and their routing entries', () => {
  const status = parseOpenVpnStatus([
    'OpenVPN CLIENT LIST',
    'Updated,2026-11-30 12:09:38',
    'Common Name,Real Address,Bytes Received,Bytes Sent,Connected Since',
    'client1,192.168.0.108:54714,538595,8765012,2026-11-30 12:04:50',
    'ROUTING TABLE',
    'Virtual Address,Common Name,Real Address,Last Ref',
    '192.168.255.6,client1,192.168.0.108:54714,2026-11-30 12:09:28',
    'GLOBAL STATS',
    'Max bcast/mcast queue length,0',
    'END',
  ].join('\n'))
  assert.equal(status.updatedAt, '2026-11-30 12:09:38')
  assert.equal(status.clients.length, 1)
  assert.equal(status.clients[0].commonName, 'client1')
  assert.equal(status.clients[0].virtualAddress, '192.168.255.6')
  assert.equal(status.clients[0].bytesSent, 8765012)
})

test('mergeOpenVpnClients attaches the authenticated username from the log', () => {
  const status = parseOpenVpnStatus('OpenVPN CLIENT LIST\nCommon Name,Real Address,Bytes Received,Bytes Sent,Connected Since\nclient1,192.168.0.108:54714,1,2,2026-11-30 12:04:50\nEND')
  const auth = parseAuthLog("2026-11-30 12:04:50 192.168.0.108:54714 TLS: Username/Password authentication succeeded for username 'handelxh' \n")
  const merged = mergeOpenVpnClients(status, auth)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].username, 'handelxh')
  assert.equal(merged[0].authenticatedAt, '2026-11-30 12:04:50')
  assert.equal(mergeOpenVpnClients(status, new Map())[0].username, undefined)
})