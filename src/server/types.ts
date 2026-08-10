import type { BirthDecade, Gender, PhotoExperience, ReservationStatus } from '../shared/types'

export interface Bindings {
  DB: D1Database
  MEDIA: R2Bucket
  APP_ENV: 'local' | 'test' | 'production'
  APP_BASE_URL: string
  VAPID_PUBLIC_KEY: string
}

export interface UserRow {
  id: string
  nickname: string | null
  photo_experience: PhotoExperience | null
  photo_styles_json: string
  gender: Gender | null
  prefers_same_gender: number
  birth_decade: BirthDecade | null
  profile_completed_at: number | null
  is_operator: number
  session_version: number
  deleted_at: number | null
  created_at: number
}

export interface EventRow {
  id: string
  event_date_jst: string
  starts_at: number
  ends_at: number
  cutoff_at: number
  municipality: string
  status: 'scheduled' | 'cancelled'
  match_processed_at: number | null
  members_snapshotted_at: number | null
  end_processed_at: number | null
}

export interface ReservationRow {
  id: string
  event_id: string
  user_id: string
  status: ReservationStatus
  reserved_at: number
  matched_at: number | null
  absent_at: number | null
}

export interface MediaRow {
  id: string
  event_id: string
  owner_user_id: string
  kind: 'marker' | 'album'
  r2_key: string
  mime_type: string
  size_bytes: number
  created_at: number
  delete_after: number
  deletion_status: 'active' | 'pending' | 'deleted'
}

export interface AppVariables {
  requestId: string
}

export type AppEnv = { Bindings: Bindings; Variables: AppVariables }
