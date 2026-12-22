import type { Application, ApplicationChanges, ApplicationInput } from '../types.ts'

export interface ApplicationEdit {
  /** The values the edits are made from. */
  base: ApplicationInput
  /** What the form shows. */
  input: ApplicationInput
  /** Per refused field, the value to show below it. */
  newer: Partial<ApplicationInput>
}

export function toInput(application: Application): ApplicationInput {
  return {
    company: application.company,
    role: application.role,
    dateApplied: application.dateApplied,
    deadline: application.deadline,
    status: application.status,
    link: application.link,
    notes: application.notes,
  }
}

export function changesOf(_edit: ApplicationEdit): ApplicationChanges {
  return {}
}

export function afterSave(
  edit: ApplicationEdit,
  _submitted: ApplicationInput,
  _saved: Application,
): ApplicationEdit {
  return edit
}
