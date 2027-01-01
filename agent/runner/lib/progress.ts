import type { AdSummary } from './jobApp.ts'
import { oneLine } from './oneLine.ts'
import { adName } from './story.ts'

// Reports what the daily run is doing, as it happens.
export type Progress = (text: string) => void

// Each text becomes one line that starts with the local time. Texts can hold
// ad titles and server messages, which are untrusted.
export function createProgress(write: (line: string) => void, now: () => Date): Progress {
  return (text) => write(`${now().toTimeString().slice(0, 8)} ${oneLine(text)}`)
}

// Ads are worked on in parallel, so both texts carry the ad's id.
export function adStarted(step: string, ad: AdSummary): string {
  return `${step} ad ${ad.id}: ${adName(ad)}`
}

export function adEnded(step: string, ad: AdSummary, outcome: string): string {
  return `${step} ad ${ad.id}: ${outcome}`
}
