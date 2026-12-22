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

// The time suffix forces local-time parsing; a bare date is parsed as UTC.
function parseDate(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00`)
}

export function formatDate(isoDate: string): string {
  return DATE.format(parseDate(isoDate))
}

/** For a date in any format, which the API accepts: one that isn't ISO is given as it is. */
export function formatDateOrText(date: string): string {
  return Number.isNaN(parseDate(date).getTime()) ? date : formatDate(date)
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
