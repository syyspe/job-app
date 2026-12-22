import { AGENT_RUN_KINDS, ROLES, STATUSES } from '../types.ts'
import type { AgentRunKind, Role, RunRequest } from '../types.ts'
import { HttpError } from './httpError.ts'

export interface ApplicationInput {
  company: string
  role: string
  dateApplied: string
  deadline: string
  status: string
  link: string
  notes: string
}

const APPLICATION_FIELDS: readonly string[] = [
  'company',
  'role',
  'dateApplied',
  'deadline',
  'status',
  'link',
  'notes',
] satisfies (keyof ApplicationInput)[]

export interface FieldChange {
  from: string
  to: string
}

export type ApplicationChanges = Partial<Record<keyof ApplicationInput, FieldChange>>

export interface UserInput {
  username: string
  password: string
  role: Role
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

// Express 5 leaves req.body undefined when no parser matched the request.
export function fieldsOf(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'request body must be a JSON object')
  }
  return body as Record<string, unknown>
}

function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role)
}

function roleOf(fields: Record<string, unknown>): Role {
  if (!isRole(fields.role)) {
    throw new HttpError(400, `role must be one of: ${ROLES.join(', ')}`)
  }
  return fields.role
}

function passwordOf(fields: Record<string, unknown>): string {
  const password = text(fields.password)
  if (!password) throw new HttpError(400, 'password is required')
  return password
}

export function validateInput(body: unknown): ApplicationInput {
  const fields = fieldsOf(body)
  const company = text(fields.company)
  if (!company) throw new HttpError(400, 'company is required')
  const role = text(fields.role)
  if (!role) throw new HttpError(400, 'role is required')
  const deadline = fields.deadline ?? ''
  if (typeof deadline !== 'string') throw new HttpError(400, 'deadline must be a string')
  const status = text(fields.status)
  if (!STATUSES.includes(status as (typeof STATUSES)[number])) {
    throw new HttpError(400, `status must be one of: ${STATUSES.join(', ')}`)
  }
  const dateApplied = text(fields.dateApplied)
  if (status !== 'draft' && !dateApplied) {
    throw new HttpError(400, 'dateApplied is required unless status is draft')
  }

  const link = text(fields.link)
  const notes = text(fields.notes)
  return { company, role, dateApplied, deadline, status, link, notes }
}

function isFieldChange(value: unknown): value is FieldChange {
  if (typeof value !== 'object' || value === null) return false
  const { from, to } = value as Record<string, unknown>
  return typeof from === 'string' && typeof to === 'string'
}

export function validateChanges(body: unknown): ApplicationChanges {
  const changes = fieldsOf(body)
  for (const [field, change] of Object.entries(changes)) {
    if (!APPLICATION_FIELDS.includes(field)) throw new HttpError(400, `unknown field: ${field}`)
    if (!isFieldChange(change)) {
      throw new HttpError(400, `${field} must have a string from and to`)
    }
  }
  return changes as ApplicationChanges
}

export function validateUserInput(body: unknown): UserInput {
  const fields = fieldsOf(body)
  const username = text(fields.username)
  if (!username) throw new HttpError(400, 'username is required')
  const password = passwordOf(fields)
  return { username, password, role: roleOf(fields) }
}

export function validateRole(body: unknown): Role {
  return roleOf(fieldsOf(body))
}

export function validatePassword(body: unknown): string {
  return passwordOf(fieldsOf(body))
}

export function validateAgentAccess(body: unknown): boolean {
  const { agentAccess } = fieldsOf(body)
  if (typeof agentAccess !== 'boolean') throw new HttpError(400, 'agentAccess must be a boolean')
  return agentAccess
}

function isRunKind(value: unknown): value is AgentRunKind {
  return AGENT_RUN_KINDS.includes(value as AgentRunKind)
}

function isPositiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0
}

export function validateRunRequest(body: unknown): RunRequest {
  const { kind, adId } = fieldsOf(body)
  if (!isRunKind(kind)) {
    throw new HttpError(400, `kind must be one of: ${AGENT_RUN_KINDS.join(', ')}`)
  }
  if (kind !== 'draft') return { kind }
  if (!isPositiveInteger(adId)) throw new HttpError(400, 'adId must be a positive integer')
  return { kind, adId }
}
