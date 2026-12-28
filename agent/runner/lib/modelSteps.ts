import { join } from 'node:path'
import { readConfigFile } from '../../profile/lib/config.ts'
import type { Engine } from './engine.ts'
import { EVALUATION_FRAMING, EVALUATION_PROMPT, EVALUATION_SCHEMA, evaluateAd } from './evaluate.ts'
import type { AdFields, EvaluationOutcome } from './evaluate.ts'
import { PRESCREEN_FRAMING, PRESCREEN_PROMPT, PRESCREEN_SCHEMA, prescreenAd } from './prescreen.ts'
import type { PrescreenFields, PrescreenOutcome } from './prescreen.ts'
import { buildSystemPrompt } from './prompts.ts'
import type { RunnerConfig } from './runnerConfig.ts'

export interface ModelStepSetup {
  engine: Engine
  config: RunnerConfig
  // Where the user's private prompts are.
  promptsDir: string
}

// Each loader reads its private prompt at once, so a missing one is reported
// before any work starts.
export function loadPrescreenStep(setup: ModelStepSetup): (ad: PrescreenFields) => Promise<PrescreenOutcome> {
  const { engine, config, promptsDir } = setup
  const runStep = engine.stepFor({
    step: 'prescreen',
    prompt: PRESCREEN_PROMPT,
    systemPrompt: buildSystemPrompt(PRESCREEN_FRAMING, readConfigFile(join(promptsDir, 'prescreen.md'))),
    schema: PRESCREEN_SCHEMA,
    timeoutMs: config.prescreen.timeoutMs,
  })
  return (ad) => prescreenAd(ad, runStep)
}

export function loadEvaluationStep(setup: ModelStepSetup): (ad: AdFields) => Promise<EvaluationOutcome> {
  const { engine, config, promptsDir } = setup
  const runStep = engine.stepFor({
    step: 'evaluation',
    prompt: EVALUATION_PROMPT,
    systemPrompt: buildSystemPrompt(EVALUATION_FRAMING, readConfigFile(join(promptsDir, 'evaluate.md'))),
    schema: EVALUATION_SCHEMA,
    timeoutMs: config.evaluation.timeoutMs,
  })
  return (ad) => evaluateAd(ad, runStep)
}
