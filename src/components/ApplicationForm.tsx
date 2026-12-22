import { useState } from 'react'
import type { FormEvent } from 'react'
import { ApplicationFields } from './ApplicationFields.tsx'
import type { ApplicationInput } from '../types.ts'

const emptyInput: ApplicationInput = {
  company: '',
  role: '',
  dateApplied: '',
  deadline: '',
  status: 'draft',
  link: '',
  notes: '',
}

interface ApplicationFormProps {
  submitLabel: string
  onSubmit: (input: ApplicationInput) => void
}

export function ApplicationForm({ submitLabel, onSubmit }: ApplicationFormProps) {
  const [input, setInput] = useState<ApplicationInput>(emptyInput)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    onSubmit(input)
    setInput(emptyInput)
  }

  return (
    <form onSubmit={handleSubmit}>
      <ApplicationFields input={input} onChange={setInput} />
      <div className="form-actions">
        <button type="submit" className="button button-primary">
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
