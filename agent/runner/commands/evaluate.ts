// npm run agent:evaluate — screens new ads by title, then evaluates the
// oldest ready ads, each in its own step on the Claude API.
import { runCommand } from '../../lib/cliError.ts'
import { configPath, envPath, promptsDir } from '../../lib/paths.ts'
import { loadProfileConfig } from '../../profile/lib/config.ts'
import { checkOllama } from '../../profile/lib/ollama.ts'
import { loadEngine } from '../lib/engine.ts'
import { loadJobAppEnv } from '../lib/env.ts'
import { formatEvaluationReport, runEvaluation } from '../lib/evaluationRun.ts'
import { createJobAppClient } from '../lib/jobApp.ts'
import { loadEvaluationStep } from '../lib/modelSteps.ts'
import { loadRunnerConfig } from '../lib/runnerConfig.ts'

await runCommand(async () => {
  const path = configPath(process.env)
  const profileConfig = loadProfileConfig(path)
  const config = loadRunnerConfig(path)
  const engine = loadEngine(process.env, profileConfig)
  const evaluate = loadEvaluationStep({ engine, config, promptsDir: promptsDir(process.env) })
  const env = envPath(process.env)
  const jobApp = createJobAppClient({ ...loadJobAppEnv(env), envPath: env })
  const checkHealth = () => checkOllama(profileConfig)
  const canStart = () => engine.budget.canStart()
  const report = await runEvaluation({ jobApp, config, checkHealth, canStart, evaluate })
  for (const line of formatEvaluationReport(report)) console.log(line)
  const stopped = engine.budget.stopReason()
  if (stopped) console.log(`stopped: ${stopped}`)
})
