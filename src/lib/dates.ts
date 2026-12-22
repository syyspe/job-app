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
