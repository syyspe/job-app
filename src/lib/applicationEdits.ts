import type { Application, ApplicationChanges, ApplicationInput } from '../types.ts'

export interface ApplicationEdit {
  /** The values the edits are made from. */
  base: ApplicationInput
  /** What the form shows. */
  input: ApplicationInput
  /** Per refused field, the value to show below it. */
  newer: Partial<ApplicationInput>
}

export interface SaveOutcome {
  /** The application as saved, if the save went through. */
  saved?: Application
  /** The application as it is now, if the save was refused. */
  latest?: Application
}

type Field = keyof ApplicationInput

const FIELDS: Field[] = [
  'company',
  'role',
  'dateApplied',
  'deadline',
  'status',
  'link',
  'notes',
]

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

function pick(input: ApplicationInput, fields: Field[]): Partial<ApplicationInput> {
  return Object.fromEntries(fields.map((field) => [field, input[field]]))
}

function differingFields(a: ApplicationInput, b: ApplicationInput): Field[] {
  return FIELDS.filter((field) => a[field] !== b[field])
}

export function changesOf({ base, input }: ApplicationEdit): ApplicationChanges {
  return Object.fromEntries(
    differingFields(base, input).map((field) => [field, { from: base[field], to: input[field] }]),
  )
}

/**
 * Text typed while the save ran stays an edit of what was sent. Basing it on
 * `saved` would let the next save overwrite a value that arrived with the
 * answer, unseen.
 */
export function afterSave(
  edit: ApplicationEdit,
  submitted: ApplicationInput,
  saved: Application,
): ApplicationEdit {
  const typedSince = differingFields(edit.input, submitted)
  const current = toInput(saved)
  return {
    base: { ...current, ...pick(submitted, typedSince) },
    input: { ...current, ...pick(edit.input, typedSince) },
    newer: {},
  }
}

/** The next save counts as made against `latest`, which `newer` puts on show. */
export function afterRefusal(edit: ApplicationEdit, latest: Application): ApplicationEdit {
  const current = toInput(latest)
  const edited = differingFields(edit.base, edit.input)
  const newerFields = edited.filter(
    (field) => current[field] !== edit.base[field] || field in edit.newer,
  )
  return {
    base: current,
    input: { ...current, ...pick(edit.input, edited) },
    newer: pick(current, newerFields),
  }
}
