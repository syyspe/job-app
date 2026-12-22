import { useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ApplicationFields } from './ApplicationFields.tsx'
import { afterRefusal, afterSave, changesOf, toInput } from '../lib/applicationEdits.ts'
import type { ApplicationEdit, SaveOutcome } from '../lib/applicationEdits.ts'
import type { Application, ApplicationChanges, ApplicationInput } from '../types.ts'

interface ApplicationEditFormProps {
  application: Application
  onSave: (changes: ApplicationChanges) => Promise<SaveOutcome>
  children?: ReactNode
  actions?: ReactNode
}

function startEdit(application: Application): ApplicationEdit {
  const base = toInput(application)
  return { base, input: base, newer: {} }
}

export function ApplicationEditForm({
  application,
  onSave,
  children,
  actions,
}: ApplicationEditFormProps) {
  const [edit, setEdit] = useState(() => startEdit(application))
  const saving = useRef(false)

  function handleChange(input: ApplicationInput) {
    setEdit((current) => ({ ...current, input }))
  }

  // One save at a time: a double click would send the same `from` values
  // twice, and the second would be refused because of the first.
  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving.current) return
    saving.current = true
    const { saved, latest } = await onSave(changesOf(edit))
    saving.current = false
    if (saved) setEdit((current) => afterSave(current, edit.input, saved))
    if (latest) setEdit((current) => afterRefusal(current, latest))
  }

  return (
    <form onSubmit={handleSubmit}>
      <ApplicationFields input={edit.input} newer={edit.newer} onChange={handleChange} />
      {children}
      <div className="form-actions">
        <button type="submit" className="button button-primary">
          Save
        </button>
        {actions}
      </div>
    </form>
  )
}
