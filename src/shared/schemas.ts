import { z } from 'zod'

export const profileSchema = z
  .object({
    nickname: z
      .string()
      .refine(
        (value) => [...value].every((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127),
        '改行や制御文字は使えません',
      )
      .trim()
      .min(1)
      .max(30),
    photoExperience: z.enum(['lt_1', '1_4', '5_9', 'gte_10']),
    photoStyles: z.array(z.enum(['natural', 'dramatic', 'nostalgic', 'pop', 'minimal'])).min(1),
    gender: z.enum(['male', 'female', 'undisclosed']),
    prefersSameGender: z.boolean(),
    birthDecade: z.union([z.literal(1970), z.literal(1980), z.literal(1990), z.literal(2000)]),
  })
  .refine((value) => value.gender !== 'undisclosed' || !value.prefersSameGender, {
    message: '性別を回答しない場合、同性参加者の希望は選択できません',
    path: ['prefersSameGender'],
  })

export const reportSchema = z
  .object({
    eventId: z.string().min(1),
    targetUserId: z.string().min(1).optional(),
    mediaId: z.string().min(1).optional(),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((value) => Number(Boolean(value.targetUserId)) + Number(Boolean(value.mediaId)) === 1, {
    message: '通報対象は参加者または写真のどちらか一方を指定してください',
  })
