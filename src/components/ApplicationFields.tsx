import { formatDateOrText } from '../lib/dates.ts'
import { STATUS_LABELS } from '../lib/status.ts'
import { STATUSES } from '../types.ts'
import type { ApplicationInput, Status } from '../types.ts'

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  type?: string
  required?: boolean
}

function TextField({ label, value, onChange, type, required }: TextFieldProps) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
    </label>
  )
}

function withDateApplied(
  input: ApplicationInput,
  dateApplied: string,
): ApplicationInput {
  const applyingDraft = input.status === 'draft' && dateApplied !== ''
  return {
    ...input,
    dateApplied,
    status: applyingDraft ? 'applied' : input.status,
  }
}

interface StatusFieldProps {
  value: Status
  onChange: (value: Status) => void
}

function StatusField({ value, onChange }: StatusFieldProps) {
  return (
    <label>
      Status
      <select value={value} onChange={(e) => onChange(e.target.value as Status)}>
        {STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </select>
    </label>
  )
}

interface NotesFieldProps {
  value: string
  onChange: (value: string) => void
}

function NotesField({ value, onChange }: NotesFieldProps) {
  return (
    <label>
      Notes
      <textarea value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

interface NewerValueProps {
  label: string
  value?: string
}

function NewerValue({ label, value }: NewerValueProps) {
  if (value === undefined) return null

  return (
    <div className="newer-value" role="group" aria-label={`Newer value of ${label}`}>
      <p>Changed elsewhere. Save again to replace it with yours.</p>
      {value ? <p className="newer-value-text">{value}</p> : <p>Empty</p>}
    </div>
  )
}

interface FieldsProps {
  input: ApplicationInput
  /** Per refused field, the value it has now. */
  newer: Partial<ApplicationInput>
  onChange: (input: ApplicationInput) => void
}

function OpeningFields({ input, newer, onChange }: FieldsProps) {
  return (
    <>
      <TextField
        label="Company"
        value={input.company}
        onChange={(value) => onChange({ ...input, company: value })}
        required
      />
      <NewerValue label="Company" value={newer.company} />
      <TextField
        label="Role"
        value={input.role}
        onChange={(value) => onChange({ ...input, role: value })}
        required
      />
      <NewerValue label="Role" value={newer.role} />
      <TextField
        label="Date applied"
        type="date"
        value={input.dateApplied}
        onChange={(value) => onChange(withDateApplied(input, value))}
        required={input.status !== 'draft'}
      />
      <NewerValue
        label="Date applied"
        value={newer.dateApplied && formatDateOrText(newer.dateApplied)}
      />
      <TextField
        label="Deadline"
        type="date"
        value={input.deadline}
        onChange={(value) => onChange({ ...input, deadline: value })}
      />
      <NewerValue label="Deadline" value={newer.deadline && formatDateOrText(newer.deadline)} />
    </>
  )
}

function TrackingFields({ input, newer, onChange }: FieldsProps) {
  return (
    <>
      <StatusField
        value={input.status}
        onChange={(value) => onChange({ ...input, status: value })}
      />
      <NewerValue label="Status" value={newer.status && STATUS_LABELS[newer.status]} />
      <TextField
        label="Link"
        type="url"
        value={input.link}
        onChange={(value) => onChange({ ...input, link: value })}
      />
      <NewerValue label="Link" value={newer.link} />
      <NotesField
        value={input.notes}
        onChange={(value) => onChange({ ...input, notes: value })}
      />
      <NewerValue label="Notes" value={newer.notes} />
    </>
  )
}

type ApplicationFieldsProps = Omit<FieldsProps, 'newer'> & Partial<Pick<FieldsProps, 'newer'>>

export function ApplicationFields({ input, newer = {}, onChange }: ApplicationFieldsProps) {
  return (
    <>
      <OpeningFields input={input} newer={newer} onChange={onChange} />
      <TrackingFields input={input} newer={newer} onChange={onChange} />
    </>
  )
}
