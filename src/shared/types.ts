export type PhotoExperience = 'lt_1' | '1_4' | '5_9' | 'gte_10'
export type PhotoStyle = 'natural' | 'dramatic' | 'nostalgic' | 'pop' | 'minimal'
export type Gender = 'male' | 'female' | 'undisclosed'
export type BirthDecade = 1970 | 1980 | 1990 | 2000
export type ReservationStatus = 'tentative' | 'matched' | 'unmatched'
export type BoardKind = 'checkin' | 'late' | 'absent'

export interface ProfileInput {
  nickname: string
  photoExperience: PhotoExperience
  photoStyles: PhotoStyle[]
  gender: Gender
  prefersSameGender: boolean
  birthDecade: BirthDecade
}

export interface MatchParticipant {
  id: string
  birthDecade: BirthDecade
  gender: Gender
  prefersSameGender: boolean
  reservedAt: number
}

export interface PocRoute {
  title: string
  description: string
  distanceKm: number
  walkingMinutes: number
  stops: readonly string[]
  embedUrl: string
  mapUrl: string
}

export interface ApiErrorBody {
  error: { code: string; message: string; requestId: string }
}
