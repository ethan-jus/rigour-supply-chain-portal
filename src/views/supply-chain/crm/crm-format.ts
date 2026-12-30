const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const shortDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const monthDayTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function toDate(value?: string | number | null): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatDateTime(value?: string | number | null): string {
  const date = toDate(value)
  if (!date) return '—'
  return dateTimeFormatter.format(date).replace(/\//g, '-')
}

export function formatShortDate(value?: string | number | null): string {
  const date = toDate(value)
  if (!date) return '—'
  return shortDateFormatter.format(date).replace(/\//g, '-')
}

export function formatSyncStamp(value?: string | number | null): string {
  const date = toDate(value)
  if (!date) return '—'
  return monthDayTimeFormatter.format(date).replace(/\//g, '-')
}

export function percentText(part?: number | null, total?: number | null): string {
  if (part === null || part === undefined || !total || total <= 0) return '—'
  return `${Math.round((part / total) * 100)}%`
}

const AVATAR_TONES = ['blue', 'emerald', 'indigo', 'amber', 'teal', 'rose'] as const
export type AvatarTone = (typeof AVATAR_TONES)[number]

export function avatarTone(seed?: string | null): AvatarTone {
  if (!seed) return 'blue'
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length]!
}

export function initialChar(label?: string | null, fallback = '客'): string {
  const trimmed = label?.trim()
  if (!trimmed) return fallback
  return Array.from(trimmed)[0] ?? fallback
}
