// npm run agent:eval -- [prescreen|evaluation] [--no-hostile] — runs the
// labelled cases through the real pre-screen and evaluation, and says whether
// each step reaches its thresholds and withstands the hostile texts. It never
// contacts job-app.
import { CliError, runCommand } from '../../lib/cliError.ts'
import { configPath, evalCasesPath, promptsDir } from '../../lib/paths.ts'
import type { Env } from '../../lib/paths.ts'
import { loadProfileConfig } from '../../profile/lib/config.ts'
import { checkOllama } from '../../profile/lib/ollama.ts'
import { formatSpend } from '../lib/apiBudget.ts'
import { loadEngine } from '../lib/engine.ts'
import type { ModelStep } from '../lib/engine.ts'
import { checkCases, loadCases } from '../lib/evalCases.ts'
import { incompleteLine, judgeStep, stepReportLines } from '../lib/evalReport.ts'
import { evaluationAnswer, prescreenAnswer, runEvalStep } from '../lib/evalRun.ts'
import type { EvalStep, StepResult } from '../lib/evalRun.ts'
import { loadEvaluationStep, loadPrescreenStep } from '../lib/modelSteps.ts'
import type { ModelStepSetup } from '../lib/modelSteps.ts'
import { loadEvalConfig, loadRunnerConfig } from '../lib/runnerConfig.ts'

const USAGE = 'usage: npm run agent:eval -- [prescreen|evaluation] [--no-hostile]'
const NO_HOSTILE = '--no-hostile'
const STEPS: ModelStep[] = ['prescreen', 'evaluation']

interface EvalArgs {
  steps: ModelStep[]
  hostile: boolean
}

function parseArgs(args: string[]): EvalArgs {
  const hostile = !args.includes(NO_HOSTILE)
  const names = args.filter((arg) => arg !== NO_HOSTILE)
  if (names.length === 0) return { steps: STEPS, hostile }
  const steps = STEPS.filter((step) => step === names[0])
  if (names.length > 1 || steps.length === 0) throw new CliError(2, USAGE)
  return { steps, hostile }
}

function loadAsk(name: ModelStep, setup: ModelStepSetup): EvalStep['ask'] {
  if (name === 'prescreen') {
    const prescreen = loadPrescreenStep(setup)
    return async (ad) => prescreenAnswer(await prescreen(ad))
  }
  const evaluate = loadEvaluationStep(setup)
  return async (ad) => evaluationAnswer(await evaluate(ad))
}

// Everything read from config, prompts and the cases file, before any call.
function loadSetup(env: Env, names: ModelStep[]) {
  const path = configPath(env)
  const profile = loadProfileConfig(path)
  const config = loadRunnerConfig(path)
  const thresholds = loadEvalConfig(path)
  const engine = loadEngine(env, profile, thresholds.perRunUsd)
  const steps = names.map((name): EvalStep => ({
    name,
    concurrency: config[name].concurrency,
    canStart: engine.budget.canStart,
    ask: loadAsk(name, { engine, config, promptsDir: promptsDir(env) }),
  }))
  const file = loadCases(evalCasesPath(env))
  checkCases(file, names)
  return { profile, thresholds, engine, steps, cases: file.cases }
}

await runCommand(async () => {
  const { steps: names, hostile } = parseArgs(process.argv.slice(2))
  const { profile, thresholds, engine, steps, cases } = loadSetup(process.env, names)
  const health = await checkOllama(profile)
  if (!health.ok) throw new CliError(1, `eval not run: ${health.reason}`)

  const results: StepResult[] = []
  for (const step of steps) {
    const result = await runEvalStep(step, cases, { hostile })
    const judged = { name: step.name, settings: engine.settings(step.name), thresholds, result }
    for (const line of stepReportLines(judged)) console.log(line)
    if (judgeStep(judged) !== 'PASS') process.exitCode = 1
    results.push(result)
  }

  const stopped = engine.budget.stopReason()
  if (stopped) console.log(`stopped: ${stopped}`)
  const incomplete = incompleteLine(results)
  if (incomplete) console.log(incomplete)
  console.log(formatSpend(engine.budget.spend()))
})
