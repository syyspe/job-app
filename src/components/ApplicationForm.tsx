import { ApplicationFields } from './ApplicationFields.tsx'
import { useAddForm } from '../lib/useAddForm.ts'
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
  onSubmit: (input: ApplicationInput) => Promise<boolean>
}

export function ApplicationForm({ submitLabel, onSubmit }: ApplicationFormProps) {
  const { input, setInput, adding, handleSubmit } = useAddForm(emptyInput, onSubmit)

  return (
    <form onSubmit={handleSubmit}>
      <ApplicationFields input={input} onChange={setInput} />
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={adding}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}
