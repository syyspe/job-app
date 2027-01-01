import { oneLine } from './oneLine.ts'

// Reports what the daily run is doing, as it happens.
export type Progress = (text: string) => void

// Each text becomes one line that starts with the local time. Texts can hold
// ad titles and server messages, which are untrusted.
export function createProgress(write: (line: string) => void, now: () => Date): Progress {
  return (text) => write(`${now().toTimeString().slice(0, 8)} ${oneLine(text)}`)
}
