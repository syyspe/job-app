// Reports what the daily run is doing, as it happens.
export type Progress = (text: string) => void

export function createProgress(_write: (line: string) => void, _now: () => Date): Progress {
  return () => {}
}
