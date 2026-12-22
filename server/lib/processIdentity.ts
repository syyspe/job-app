import { readFileSync } from 'node:fs'

// ESRCH: the process exited between opening the file and reading it.
const PROCESS_GONE = ['ENOENT', 'ESRCH']

function readStat(pid: number): string | undefined {
  try {
    return readFileSync(`/proc/${pid}/stat`, 'utf8')
  } catch (err) {
    if (!PROCESS_GONE.includes((err as NodeJS.ErrnoException).code ?? '')) throw err
    return undefined
  }
}

// A pid alone isn't enough, because pids are reused. The start time is in
// ticks since boot, so the boot id tells apart two boots that repeat both.
export function processIdentity(pid: number): string | undefined {
  const stat = readStat(pid)
  if (stat === undefined) return undefined
  // Field 2, the command name in parentheses, may itself contain ') '. The
  // start time is field 22, so index 19 of what follows the name.
  const startTime = stat.slice(stat.lastIndexOf(') ') + 2).split(' ')[19]
  const bootId = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim()
  return `${bootId}:${pid}:${startTime}`
}

export function isAlive(identity: string): boolean {
  const pid = Number(identity.split(':')[1])
  return processIdentity(pid) === identity
}
