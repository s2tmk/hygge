import { generateSchedule } from './domain/time'
import type { Bindings, EventRow, UserRow } from './types'

export async function nowMs(env: Bindings): Promise<number> {
  if (env.APP_ENV !== 'test') return Date.now()
  const row = await env.DB.prepare("SELECT value FROM app_meta WHERE key = 'clock_ms'").first<{ value: string }>()
  return row ? Number(row.value) : Date.now()
}

export async function ensureSchedule(env: Bindings, now: number): Promise<void> {
  const seeds = generateSchedule(now)
  if (seeds.length === 0) return
  await env.DB.batch(
    seeds.map((event) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO events
          (id, event_date_jst, starts_at, ends_at, cutoff_at, municipality)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(event.id, event.date, event.startsAt, event.endsAt, event.cutoffAt, event.municipality),
    ),
  )
}

export async function getUser(env: Bindings, userId: string): Promise<UserRow | null> {
  return env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first<UserRow>()
}

export async function getEvent(env: Bindings, eventId: string): Promise<EventRow | null> {
  return env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(eventId).first<EventRow>()
}

export async function createNotification(
  env: Bindings,
  input: {
    id?: string
    userId: string
    eventId?: string | null
    type: string
    title: string
    message: string
    createdAt: number
  },
): Promise<void> {
  await env.DB.prepare(
    `INSERT OR IGNORE INTO notifications
      (id, recipient_user_id, event_id, type, title, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      input.id ?? crypto.randomUUID(),
      input.userId,
      input.eventId ?? null,
      input.type,
      input.title,
      input.message,
      input.createdAt,
    )
    .run()
}

export async function isMatchedParticipant(env: Bindings, eventId: string, userId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT 1 AS ok FROM reservations WHERE event_id = ? AND user_id = ? AND status = 'matched'",
  )
    .bind(eventId, userId)
    .first<{ ok: number }>()
  return Boolean(row)
}

export async function isAlbumMember(env: Bindings, eventId: string, userId: string): Promise<boolean> {
  const row = await env.DB.prepare('SELECT 1 AS ok FROM event_members WHERE event_id = ? AND user_id = ?')
    .bind(eventId, userId)
    .first<{ ok: number }>()
  return Boolean(row)
}

export async function snapshotMembers(env: Bindings, event: EventRow, now: number): Promise<void> {
  if (event.members_snapshotted_at || event.status === 'cancelled' || event.starts_at > now) return
  const members = await env.DB.prepare(
    "SELECT user_id FROM reservations WHERE event_id = ? AND status = 'matched' AND absent_at IS NULL",
  )
    .bind(event.id)
    .all<{ user_id: string }>()
  const statements = members.results.map((member) =>
    env.DB.prepare(
      'INSERT OR IGNORE INTO event_members (event_id, user_id, snapshotted_at) VALUES (?, ?, ?)',
    ).bind(event.id, member.user_id, now),
  )
  statements.push(env.DB.prepare('UPDATE events SET members_snapshotted_at = ? WHERE id = ?').bind(now, event.id))
  await env.DB.batch(statements)
}

export async function cancelEvent(
  env: Bindings,
  eventId: string,
  now: number,
  message = '安心して参加できる人数を確保できなくなったため、開催を中止しました。',
): Promise<void> {
  const event = await getEvent(env, eventId)
  if (!event || event.status === 'cancelled') return
  const recipients = await env.DB.prepare(
    "SELECT user_id FROM reservations WHERE event_id = ? AND status IN ('tentative','matched')",
  )
    .bind(eventId)
    .all<{ user_id: string }>()
  const statements: D1PreparedStatement[] = [
    env.DB.prepare("UPDATE events SET status = 'cancelled' WHERE id = ?").bind(eventId),
    env.DB.prepare(
      "UPDATE reservations SET status = 'unmatched', matched_at = COALESCE(matched_at, ?) WHERE event_id = ? AND status IN ('tentative','matched')",
    ).bind(now, eventId),
  ]
  for (const recipient of recipients.results) {
    statements.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO notifications
          (id, recipient_user_id, event_id, type, title, message, created_at)
         VALUES (?, ?, ?, 'cancelled', '開催中止のお知らせ', ?, ?)`,
      ).bind(`cancel:${eventId}:${recipient.user_id}`, recipient.user_id, eventId, message, now),
    )
  }
  await env.DB.batch(statements)
}
