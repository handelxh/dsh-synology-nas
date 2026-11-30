/**
 * Field conversions shared between the tool output and the dashboard payload.
 */

/**
 * DSM 6.2 reports memory as a percentage in `real_usage` and a size in KB in
 * `memory_size`; DSM 7 reports bytes in the same keys' siblings. Prefer the
 * percentage when present and fall back to byte fields when a build supplies
 * them.
 * @param {Record<string, any> | undefined} utilization `SYNO.Core.System.Utilization.get`
 * @returns {{ usedBytes?: number, totalBytes?: number, percent?: number }}
 */
export function memoryUsage(utilization) {
  const memory = utilization?.memory
  if (!memory) return {}
  const percent = Number(memory.real_usage)
  const sizeKb = Number(memory.memory_size)
  const hasPercent = Number.isFinite(percent) && percent >= 0 && percent <= 100
  const hasKb = Number.isFinite(sizeKb) && sizeKb > 0
  if (hasPercent && hasKb) {
    return {
      percent,
      totalBytes: sizeKb * 1024,
      usedBytes: Math.round((percent / 100) * sizeKb) * 1024,
    }
  }
  return {}
}
