import { join } from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { configPath, envPath, indexPath, stateDir } from '../../lib/paths.ts'
import type { Env } from '../../lib/paths.ts'
import type { ProfileConfig } from '../../profile/lib/config.ts'
import { createOllama } from '../../profile/lib/ollama.ts'
import { searchIndexFile } from '../../profile/lib/search.ts'
import type { SearchRequest, SearchResult } from '../../profile/lib/search.ts'
import { createRunBudget } from './apiBudget.ts'
import type { StepBudget } from './apiBudget.ts'
import { createSpendLedger } from './apiSpend.ts'
import { createApiStep } from './apiStep.ts'
import type { MessagesApi } from './apiStep.ts'
import { loadApiKey } from './env.ts'
import type { RunStep } from './evaluate.ts'
import { loadEngineConfig } from './runnerConfig.ts'
import type { ApiConfig } from './runnerConfig.ts'
import { runSandboxed } from './sandbox.ts'

const CLAUDE_BIN = 'claude'

export type ModelStep = 'prescreen' | 'evaluation'

export interface StepSpec {
  step: ModelStep
  prompt: string
  systemPrompt: string
  schema: Record<string, unknown>
  timeoutMs: number
}

export interface StepSettings {
  model: string
  effort: ApiConfig['effort'][ModelStep]
}

export interface Engine {
  budget: StepBudget
  stepFor(spec: StepSpec): RunStep
  settings(step: ModelStep): StepSettings
}

export interface EngineDeps {
  // The runner's env file, holding ANTHROPIC_API_KEY.
  envFile: string
  // Where the month's API spend is kept, in api-spend.json.
  stateDir: string
  searchProfile: (request: SearchRequest) => Promise<SearchResult[]>
  // Replaces config's api.perRunUsd.
  perRunUsd?: number
  // Tests only: stands in for the SDK client.
  messages?: MessagesApi
}

// A step on the sandboxed claude -p, which only drafting uses.
export function cliStep(env: Env, spec: Omit<StepSpec, 'step'>): RunStep {
  const { prompt, systemPrompt, schema, timeoutMs } = spec
  return (input) => runSandboxed({ claudeBin: CLAUDE_BIN, prompt, systemPrompt, schema, input, timeoutMs, env })
}

// Builds objects only, with no network, so a command can call it before
// taking the lock.
export function createEngine(api: ApiConfig, deps: EngineDeps): Engine {
  const apiKey = loadApiKey(deps.envFile)
  const messages = deps.messages ?? new Anthropic({ apiKey }).messages
  const ledger = createSpendLedger(join(deps.stateDir, 'api-spend.json'), () => new Date())
  const { monthlyUsd, prices } = api
  const perRunUsd = deps.perRunUsd ?? api.perRunUsd
  const budget = createRunBudget({ perRunUsd, monthlyUsd, prices, ledger })
  const settings = (step: ModelStep): StepSettings => ({ model: api.models[step], effort: api.effort[step] })
  return {
    budget,
    settings,
    stepFor: ({ step, ...spec }) =>
      createApiStep({ ...spec, ...settings(step), messages, searchProfile: deps.searchProfile, budget }),
  }
}

// The Claude API engine the commands run on, with search_profile
// answered in-process from the local index and the configured Ollama. A given
// perRunUsd replaces config's api.perRunUsd.
export function loadEngine(env: Env, profile: ProfileConfig, perRunUsd?: number): Engine {
  const indexFile = indexPath(env)
  const search = { ollama: createOllama({ url: profile.ollamaUrl, model: profile.embeddingModel }), model: profile.embeddingModel }
  const searchProfile = (request: SearchRequest) => searchIndexFile(indexFile, search, request)
  return createEngine(loadEngineConfig(configPath(env)), {
    envFile: envPath(env),
    stateDir: stateDir(env),
    searchProfile,
    perRunUsd,
  })
}
