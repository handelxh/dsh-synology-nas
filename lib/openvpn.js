/**
 * OpenVPN client table read from the NAS container.
 *
 * `openvpn-status.log` (configured by `status /tmp/openvpn-status.log`) lists
 * the connected clients with their real address, virtual address, traffic and
 * connect time. The authenticated username (auth-user-pass-verify) is only in
 * the server log, so both sources are merged by real address.
 *
 * The account file `users.txt` inside the container contains plaintext
 * passwords and is deliberately never read here.
 */

import { runSshCommand } from './docker.js'

/**
 * @typedef {{
 *   commonName: string,
 *   realAddress: string,
 *   bytesReceived?: number,
 *   bytesSent?: number,
 *   connectedSince?: string,
 *   virtualAddress?: string,
 *   lastRef?: string,
 *   username?: string,
 *   authenticatedAt?: string,
 * }} OpenVpnClient
 */

/**
 * @param {string} text content of openvpn-status.log
 * @returns {{ updatedAt?: string, clients: OpenVpnClient[] }}
 */
export function parseOpenVpnStatus(text) {
  const clients = []
  let updatedAt
  /** @type {Map<string, OpenVpnClient>} */
  const byAddress = new Map()
  let section = ''
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '') continue
    if (line === 'OpenVPN CLIENT LIST') { section = 'clients'; continue }
    if (line === 'ROUTING TABLE') { section = 'routing'; continue }
    if (line === 'GLOBAL STATS') { section = 'stats'; continue }
    if (line === 'END') { section = ''; continue }
    if (line.startsWith('Updated,')) {
      updatedAt = line.slice('Updated,'.length).trim()
      continue
    }
    if (line.startsWith('Common Name,') || line.startsWith('Virtual Address,') || line.startsWith('Max bcast')) continue
    if (section === 'clients') {
      const [commonName, realAddress, received, sent, since] = line.split(',')
      if (!commonName || !realAddress) continue
      const client = {
        commonName: commonName.trim(),
        realAddress: realAddress.trim(),
        bytesReceived: Number(received) || 0,
        bytesSent: Number(sent) || 0,
        connectedSince: (since ?? '').trim(),
      }
      clients.push(client)
      byAddress.set(client.realAddress, client)
      continue
    }
    if (section === 'routing') {
      const [virtualAddress, , realAddress, lastRef] = line.split(',')
      if (!virtualAddress || !realAddress) continue
      const client = byAddress.get(realAddress.trim())
      if (client) {
        client.virtualAddress = virtualAddress.trim()
        client.lastRef = (lastRef ?? '').trim()
      }
    }
  }
  return { updatedAt, clients }
}

/**
 * Read the authenticated usernames out of the OpenVPN server log.
 * @param {string} text `docker logs` output
 * @returns {Map<string, { username: string, authenticatedAt: string }>} keyed by real address
 */
export function parseAuthLog(text) {
  /** @type {Map<string, { username: string, authenticatedAt: string }>} */
  const result = new Map()
  const pattern = /^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) (\S+) TLS: Username\/Password authentication succeeded for username '([^']+)'/
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    const match = pattern.exec(line)
    if (!match) continue
    result.set(match[2], { username: match[3], authenticatedAt: match[1] })
  }
  return result
}

/**
 * Merge the status table with the usernames from the log.
 * @param {{ updatedAt?: string, clients: OpenVpnClient[] }} status
 * @param {Map<string, { username: string, authenticatedAt: string }>} auth
 * @returns {OpenVpnClient[]}
 */
export function mergeOpenVpnClients(status, auth) {
  return status.clients.map((client) => {
    const hit = auth.get(client.realAddress)
    return hit ? { ...client, username: hit.username, authenticatedAt: hit.authenticatedAt } : { ...client }
  })
}

/**
 * @param {{ host: string, port?: number, username: string, password: string }} options
 * @param {string} [container]
 * @param {{ timeoutMs?: number }} [settings]
 */
export async function readOpenVpnClients(options, container = 'openvpn', settings = {}) {
  const id = container.replace(/[^A-Za-z0-9_.-]/g, '')
  const base = 'export PATH=/usr/local/bin:/var/packages/Docker/target/usr/bin:$PATH; D=$(command -v docker || echo /usr/local/bin/docker); '
  const statusCommand = base
    + `sudo -S -p "" "$D" exec ${id} sh -c 'for f in /tmp/openvpn-status.log /etc/openvpn/openvpn-status.log /etc/openvpn/status.log; do if [ -f "$f" ]; then cat "$f"; exit 0; fi; done; exit 1'`
  const logCommand = base + `sudo -S -p "" "$D" logs --tail 500 ${id} 2>&1`
  const inspectCommand = base + `sudo -S -p "" "$D" inspect ${id} --format "{{.HostConfig.NetworkMode}}"`

  const [statusText, logText, networkMode] = await Promise.all([
    runSshCommand(options, statusCommand, settings),
    runSshCommand(options, logCommand, settings),
    runSshCommand(options, inspectCommand, settings).catch(() => ''),
  ])
  const status = parseOpenVpnStatus(statusText)
  const clients = mergeOpenVpnClients(status, parseAuthLog(logText))
  return {
    container: id,
    networkMode: networkMode.trim() || undefined,
    updatedAt: status.updatedAt,
    clients,
  }
}
