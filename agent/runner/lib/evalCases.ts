import type { Ad } from './jobApp.ts'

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

export async function exportCases(_options: ExportOptions): Promise<ExportedCase[]> {
  return []
}
