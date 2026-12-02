const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

/** "2 Dec, 14:05". Avoids `toLocaleString`, whose output depends on the engine's Intl support. */
export function formatDate(timestamp: number): string {
  const date = new Date(timestamp)
  const month = MONTHS[date.getMonth()] ?? ''
  return `${date.getDate()} ${month}, ${formatTime(timestamp)}`
}

export function formatTime(timestamp: number): string {
  const date = new Date(timestamp)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function pad(value: number): string {
  return value.toString().padStart(2, '0')
}
