import { MUNICIPALITIES } from '../../shared/config/poc'

const DAY_MS = 86_400_000

export interface EventSeed {
  id: string
  date: string
  startsAt: number
  endsAt: number
  cutoffAt: number
  municipality: string
}

function dateInJst(epochMs: number): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(epochMs)
}

export function epochForJst(date: string, time: string): number {
  return Date.parse(`${date}T${time}:00+09:00`)
}

export function eventTimes(date: string): Pick<EventSeed, 'startsAt' | 'endsAt' | 'cutoffAt'> {
  const startsAt = epochForJst(date, '15:00')
  return {
    startsAt,
    endsAt: epochForJst(date, '17:30'),
    cutoffAt: startsAt - DAY_MS,
  }
}

export function generateSchedule(now: number, days = 28): EventSeed[] {
  const today = dateInJst(now)
  const base = epochForJst(today, '00:00')
  const result: EventSeed[] = []
  for (let offset = 0; offset <= days; offset += 1) {
    const epoch = base + offset * DAY_MS
    const weekday = new Date(epoch + 9 * 60 * 60 * 1000).getUTCDay()
    if (weekday !== 0 && weekday !== 3) continue
    const date = dateInJst(epoch)
    const times = eventTimes(date)
    if (times.startsAt < now) continue
    result.push({
      id: `event-${date}`,
      date,
      ...times,
      municipality: MUNICIPALITIES[result.length % MUNICIPALITIES.length],
    })
  }
  return result
}

export const retentionDeadline = (endsAt: number) => endsAt + 28 * DAY_MS
