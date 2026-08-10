import { describe, expect, it } from 'vitest'
import { profileSchema, reportSchema } from '../../src/shared/schemas'

const profile = { nickname: 'ひより', photoExperience: '1_4', photoStyles: ['natural'], gender: 'female', prefersSameGender: false, birthDecade: 1990 }

describe('schemas', () => {
  it('有効なプロフィールを受け付ける', () => expect(profileSchema.safeParse(profile).success).toBe(true))
  it('回答しない場合の同性希望を拒否する', () => expect(profileSchema.safeParse({ ...profile, gender: 'undisclosed', prefersSameGender: true }).success).toBe(false))
  it('雰囲気未選択と制御文字を拒否する', () => {
    expect(profileSchema.safeParse({ ...profile, photoStyles: [] }).success).toBe(false)
    expect(profileSchema.safeParse({ ...profile, nickname: 'ひより\n' }).success).toBe(false)
  })
  it('通報対象が片方だけなら受け付ける', () => {
    expect(reportSchema.safeParse({ eventId: 'e1', targetUserId: 'u1', reason: '理由' }).success).toBe(true)
    expect(reportSchema.safeParse({ eventId: 'e1', targetUserId: 'u1', mediaId: 'm1', reason: '理由' }).success).toBe(false)
  })
})
