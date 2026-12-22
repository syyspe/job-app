// The locale is pinned rather than left to the machine so output is deterministic.
const DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const TIME = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
})

export function formatDate(isoDate: string): string {
  // The time suffix forces local-time parsing; a bare date is parsed as UTC.
  return DATE.format(new Date(`${isoDate}T00:00:00`))
}

// Parsing alone isn't enough: 2026-02-31 becomes 3 March, and 2026-01 its first day.
function isIsoDate(text: string): boolean {
  const parsed = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === text
}

/** The API accepts any text as a date. One that isn't a valid ISO date is given as it is. */
export function formatDateOrText(date: string): string {
  return isIsoDate(date) ? formatDate(date) : date
}

// SQLite's datetime('now') is UTC but carries no zone marker.
function parseTimestamp(timestamp: string): Date {
  const iso = timestamp.replace(' ', 'T')
  return new Date(iso.endsWith('Z') ? iso : `${iso}Z`)
}

export function formatTimestamp(timestamp: string): string {
  const at = parseTimestamp(timestamp)
  return `${DATE.format(at)}, ${TIME.format(at)}`
}

export function formatDay(timestamp: string): string {
  return DATE.format(parseTimestamp(timestamp))
}
