import { existsSync } from 'node:fs'
import { z } from 'zod'
import { CliError } from '../../lib/cliError.ts'
import { parseConfigFile } from '../../profile/lib/config.ts'
import type { ModelStep } from './engine.ts'
import type { Ad } from './jobApp.ts'
import { oneLine } from './oneLine.ts'
import { writeState } from './state.ts'

// Loose objects, so an export keeps any key the user added. The labels aren't
// checked here: export has to be able to add to a half-labelled file.
const caseSchema = z.looseObject({
  id: z.int(),
  labels: z.looseObject({
    prescreen: z.unknown().optional(),
    evaluation: z.unknown().optional(),
  }),
  ad: z.looseObject({
    title: z.string(),
    company: z.string(),
    location: z.string(),
    deadline: z.string(),
    url: z.string(),
    body: z.string().nullable(),
  }),
})
const casesFileSchema = z.looseObject({ cases: z.array(caseSchema) })

export type EvalCase = z.infer<typeof caseSchema>
type CasesFile = z.infer<typeof casesFileSchema>

export interface ExportOptions {
  path: string
  ids: number[]
  getAd: (id: number) => Promise<Ad>
}

export interface ExportedCase {
  id: number
  title: string
  outcome: 'added' | 'added_without_text' | 'already_there'
}

function hasText(body: string | null): boolean {
  return body !== null && body.trim() !== ''
}

// Only the fields the two steps read: the agent's own verdict on the ad must
// not steer the labelling.
function toCase({ id, title, company, location, deadline, url, body }: Ad): EvalCase {
  return {
    id,
    labels: { prescreen: '', evaluation: hasText(body) ? '' : 'skip' },
    ad: { title, company, location, deadline, url, body },
  }
}

// Writes once, after every ad has been read, so a failed export changes nothing.
export async function exportCases({ path, ids, getAd }: ExportOptions): Promise<ExportedCase[]> {
  const file: CasesFile = existsSync(path) ? parseConfigFile(path, casesFileSchema) : { cases: [] }
  const added: EvalCase[] = []
  const exported: ExportedCase[] = []
  for (const id of new Set(ids)) {
    const known = file.cases.find((candidate) => candidate.id === id)
    if (known) {
      exported.push({ id, title: known.ad.title, outcome: 'already_there' })
      continue
    }
    const ad = await getAd(id)
    added.push(toCase(ad))
    exported.push({ id, title: ad.title, outcome: hasText(ad.body) ? 'added' : 'added_without_text' })
  }
  if (added.length > 0) writeState(path, { ...file, cases: [...file.cases, ...added] })
  return exported
}

export interface LoadedCases {
  path: string
  cases: EvalCase[]
}

export function loadCases(path: string): LoadedCases {
  return { path, cases: parseConfigFile(path, casesFileSchema).cases }
}

const LABELS: unknown[] = ['keep', 'reject', 'skip']

function labelProblem({ labels }: EvalCase): string | undefined {
  for (const step of ['prescreen', 'evaluation'] as const) {
    const label = labels[step]
    if (LABELS.includes(label)) continue
    const problem = label === undefined || label === '' ? 'is blank' : `${JSON.stringify(label)} is invalid`
    return `the ${step} label ${problem}: use keep, reject or skip`
  }
}

function textProblem({ labels, ad }: EvalCase): string | undefined {
  if (hasText(ad.body) || labels.evaluation === 'skip') return undefined
  return 'no ad text, so the evaluation label has to be skip'
}

// Both steps' labels are checked, whichever step is run: skip is the way to
// leave a case out.
export function checkCases({ path, cases }: LoadedCases, steps: ModelStep[]): void {
  for (const problemOf of [labelProblem, textProblem]) {
    const refused = cases.find(problemOf)
    if (refused) throw new CliError(2, oneLine(`${path}: case ${refused.id} (${refused.ad.title}): ${problemOf(refused)}`))
  }
  for (const step of steps) {
    const missing = ['keep', 'reject'].find((label) => !cases.some(({ labels }) => labels[step] === label))
    if (missing) throw new CliError(2, `${path}: no ${missing} case for the ${step}`)
  }
}
