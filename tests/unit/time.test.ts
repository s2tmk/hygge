import { describe, expect, it } from 'vitest'
import { epochForJst, eventTimes, generateSchedule, retentionDeadline } from '../../src/server/domain/time'

describe('JST event time', () => {
  it('前日15:00、当日15:00、17:30をepochへ変換する', () => {
    const times = eventTimes('2030-06-05')
    expect(times.startsAt).toBe(Date.parse('2030-06-05T15:00:00+09:00'))
    expect(times.cutoffAt).toBe(Date.parse('2030-06-04T15:00:00+09:00'))
    expect(times.endsAt).toBe(Date.parse('2030-06-05T17:30:00+09:00'))
  })

  it('水曜と日曜だけを4週間先まで生成する', () => {
    const now = epochForJst('2030-06-04', '12:00')
    const schedule = generateSchedule(now)
    expect(schedule.length).toBeGreaterThanOrEqual(8)
    expect(schedule.every((event) => [0, 3].includes(new Date(event.startsAt + 9 * 3_600_000).getUTCDay()))).toBe(true)
    expect(schedule.every((event) => event.startsAt >= now && event.startsAt <= now + 29 * 86_400_000)).toBe(true)
    expect(schedule.every((event) => event.municipality === '杉並区')).toBe(true)
  })

  it('開催日の15時を過ぎていれば当日分を候補から除外する', () => {
    const afterStart = epochForJst('2030-06-05', '16:00')
    expect(generateSchedule(afterStart).every((event) => event.startsAt > afterStart)).toBe(true)
  })

  it('アルバム期限を終了から28日後にする', () => {
    const end = epochForJst('2030-06-05', '17:30')
    expect(retentionDeadline(end)).toBe(epochForJst('2030-07-03', '17:30'))
  })
})
