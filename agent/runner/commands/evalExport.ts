// npm run agent:eval-export -- <ad id>... — adds ads from job-app to the
// eval's cases file, for the user to label.
import { CliError, runCommand } from '../../lib/cliError.ts'
import { envPath, evalCasesPath } from '../../lib/paths.ts'
import { loadJobAppEnv } from '../lib/env.ts'
import { exportCases } from '../lib/evalCases.ts'
import type { ExportedCase } from '../lib/evalCases.ts'
import { createJobAppClient } from '../lib/jobApp.ts'
import { oneLine } from '../lib/oneLine.ts'

const USAGE = 'usage: npm run agent:eval-export -- <ad id>...'

function parseAdIds(args: string[]): number[] {
  if (args.length === 0 || !args.every((arg) => /^[1-9]\d*$/.test(arg))) throw new CliError(2, USAGE)
  return args.map(Number)
}

function exportLine({ id, title, outcome }: ExportedCase): string {
  if (outcome === 'already_there') return `already in the file, left as it is: ${id} ${title}`
  const note = outcome === 'added_without_text' ? ' (no text: evaluation is skip)' : ''
  return `added: ${id} ${title}${note}`
}

await runCommand(async () => {
  const ids = parseAdIds(process.argv.slice(2))
  const path = evalCasesPath(process.env)
  const envFile = envPath(process.env)
  const jobApp = createJobAppClient({ ...loadJobAppEnv(envFile), envPath: envFile })
  const exported = await exportCases({ path, ids, getAd: jobApp.getAd })
  for (const line of exported.map(exportLine)) console.log(oneLine(line))
  if (exported.some((item) => item.outcome !== 'already_there')) {
    console.log(`label the new cases in ${path}: keep, reject or skip`)
  }
})
