/**
 * Optional SSH-backed Docker/OpenVPN probe.
 *
 * DSM's Docker API only reports the containers it tracks, so containers created
 * with `docker run` over SSH/CLI can be missing (or appear as a stale stopped
 * record with the same name). When the user enables the SSH probe the host asks
 * the NAS over SSH instead: `docker ps -a` for the container list and
 * `docker exec`/`docker logs` for the OpenVPN client table.
 *
 * The password comes from the DSH credential store and is only delivered
 * through the SSH process's stdin (never on a command line or in a log).
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const REMOTE_PATH_PREFIX = 'export PATH=/usr/local/bin:/var/packages/Docker/target/usr/bin:$PATH; '

/**
 * Parse the `name|status|image|ports` lines produced by `docker ps -a`.
 * @param {string} text stdout of docker ps
 * @returns {Array<{ name: string, status: string, upStatus: string, image: string, ports: string }>}
 */
export function parseDockerPs(text) {
  const rows = []
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim()
    if (line === '' || line.includes('{{.Names}}') || /^NAMES\|/i.test(line)) continue
    const [name, status, image, ports] = line.split('|')
    if (!name || !status) continue
    const state = /^up\b/i.test(status) ? 'running' : 'stopped'
    rows.push({
      name: name.trim(),
      status: state,
      upStatus: status.trim(),
      image: (image ?? '').trim(),
      ports: (ports ?? '').trim(),
    })
  }
  return rows
}

/** @returns {string} path used for the temporary askpass helper */
function askpassPath() {
  return path.join(os.tmpdir(), `dsh-synology-askpass-${process.pid}-${Date.now()}${process.platform === 'win32' ? '.cmd' : '.sh'}`)
}

/**
 * Run one command on the NAS over SSH. The SSH password is supplied through an
 * askpass helper; the DSM password is written to stdin for `sudo -S`.
 * @param {{ host: string, port?: number, username: string, password: string }} options
 * @param {string} remoteCommand shell command to run on the NAS
 * @param {{ timeoutMs?: number }} [settings]
 * @returns {Promise<string>} stdout
 */
export async function runSshCommand(options, remoteCommand, settings = {}) {
  const { host, username, password } = options
  const port = Number(options.port) > 0 ? Number(options.port) : 22
  const timeoutMs = Number(settings.timeoutMs) > 0 ? Number(settings.timeoutMs) : 20000
  const askpass = askpassPath()
  const script = process.platform === 'win32'
    ? `@echo off\r\necho ${password}\r\n`
    : `#!/bin/sh\nprintf '%s\\n' '${password.replace(/'/g, `'\\''`)}'\n`
  fs.writeFileSync(askpass, script, { mode: 0o700 })
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn('ssh', [
        '-o', 'StrictHostKeyChecking=no',
        '-o', 'UserKnownHostsFile=' + (process.platform === 'win32' ? 'NUL' : '/dev/null'),
        '-o', 'PreferredAuthentications=password',
        '-o', 'ConnectTimeout=8',
        '-p', String(port),
        `${username}@${host}`,
        remoteCommand,
      ], {
        env: {
          ...process.env,
          SSH_ASKPASS: askpass,
          SSH_ASKPASS_REQUIRE: 'force',
          DISPLAY: process.env.DISPLAY ?? 'localhost:0',
        },
        windowsHide: true,
      })
      /** @type {Buffer[]} */
      const out = []
      /** @type {Buffer[]} */
      const err = []
      const timer = setTimeout(() => {
        child.kill()
        reject(new Error(`SSH 命令超时（${timeoutMs}ms）`))
      }, timeoutMs)
      child.stdout.on('data', (chunk) => out.push(chunk))
      child.stderr.on('data', (chunk) => err.push(chunk))
      child.on('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
      child.on('close', (code) => {
        clearTimeout(timer)
        const stdout = Buffer.concat(out).toString('utf8')
        const stderr = Buffer.concat(err).toString('utf8')
        if (code !== 0) {
          reject(new Error(`SSH 命令失败（exit ${code}）：${stderr.trim().split('\n').slice(-2).join(' ')}`))
          return
        }
        resolve(stdout)
      })
      // `sudo -S` inside the remote command reads this line from stdin.
      child.stdin.write(`${password}\n`)
      child.stdin.end()
    })
  } finally {
    try {
      fs.unlinkSync(askpass)
    } catch {
      // A leftover temp file is harmless.
    }
  }
}

/**
 * @param {{ host: string, port?: number, username: string, password: string }} options
 * @param {{ timeoutMs?: number }} [settings]
 */
export async function probeDockerViaSsh(options, settings = {}) {
  const command = REMOTE_PATH_PREFIX
    + 'sudo -S -p "" docker ps -a --format "{{.Names}}|{{.Status}}|{{.Image}}|{{.Ports}}"'
  const stdout = await runSshCommand(options, command, settings)
  return parseDockerPs(stdout)
}
