import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ApplicationFields } from './ApplicationFields.tsx'
import { toInput } from '../lib/applicationEdits.ts'
import type { Application, ApplicationInput } from '../types.ts'

interface ApplicationEditFormProps {
  application: Application
  onSave: (input: ApplicationInput) => void
  children?: ReactNode
  actions?: ReactNode
}

export function ApplicationEditForm({
  application,
  onSave,
  children,
  actions,
}: ApplicationEditFormProps) {
  const [input, setInput] = useState<ApplicationInput>(() => toInput(application))

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSave(input)
  }

  return (
    <form onSubmit={handleSubmit}>
      <ApplicationFields input={input} onChange={setInput} />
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
