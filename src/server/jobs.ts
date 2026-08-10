import type { MatchParticipant } from '../shared/types'
import { snapshotMembers } from './db'
import { selectMatch } from './domain/matching'
import type { Bindings, EventRow, MediaRow } from './types'

export interface JobSummary {
  matched: number
  snapshotted: number
  ended: number
  deletedMedia: number
}

async function processMatches(env: Bindings, now: number): Promise<number> {
  const due = await env.DB.prepare(
    "SELECT * FROM events WHERE cutoff_at <= ? AND match_processed_at IS NULL AND status = 'scheduled'",
  )
    .bind(now)
    .all<EventRow>()
  let count = 0
  for (const event of due.results) {
    const rows = await env.DB.prepare(
      `SELECT r.user_id AS id, r.reserved_at, u.birth_decade, u.gender, u.prefers_same_gender
       FROM reservations r JOIN users u ON u.id = r.user_id
       WHERE r.event_id = ? AND r.status = 'tentative' AND u.deleted_at IS NULL
       ORDER BY r.reserved_at, r.id`,
    )
      .bind(event.id)
      .all<{
        id: string
        reserved_at: number
        birth_decade: MatchParticipant['birthDecade']
        gender: MatchParticipant['gender']
        prefers_same_gender: number
      }>()
    const participants: MatchParticipant[] = rows.results.map((row) => ({
      id: row.id,
      reservedAt: row.reserved_at,
      birthDecade: row.birth_decade,
      gender: row.gender,
      prefersSameGender: Boolean(row.prefers_same_gender),
    }))
    const matchedIds = new Set(selectMatch(participants))
    const statements: D1PreparedStatement[] = [
      env.DB.prepare('UPDATE events SET match_processed_at = ? WHERE id = ? AND match_processed_at IS NULL').bind(
        now,
        event.id,
      ),
    ]
    for (const participant of participants) {
      const matched = matchedIds.has(participant.id)
      statements.push(
        env.DB.prepare('UPDATE reservations SET status = ?, matched_at = ? WHERE event_id = ? AND user_id = ?').bind(
          matched ? 'matched' : 'unmatched',
          now,
          event.id,
          participant.id,
        ),
      )
      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO notifications
            (id, recipient_user_id, event_id, type, title, message, created_at)
           VALUES (?, ?, ?, 'match', ?, ?, ?)`,
        ).bind(
          `match:${event.id}:${participant.id}`,
          participant.id,
          event.id,
          matched ? '予約が成立しました' : '今回は予約不成立でした',
          matched
            ? '集合場所と一緒に歩くメンバーを確認できます。'
            : '条件を満たす3名以上の組み合わせにならなかったため、今回は開催されません。',
          now,
        ),
      )
    }
    await env.DB.batch(statements)
    count += 1
  }
  return count
}

async function processSnapshots(env: Bindings, now: number): Promise<number> {
  const due = await env.DB.prepare(
    "SELECT * FROM events WHERE starts_at <= ? AND members_snapshotted_at IS NULL AND status = 'scheduled'",
  )
    .bind(now)
    .all<EventRow>()
  for (const event of due.results) await snapshotMembers(env, event, now)
  return due.results.length
}

async function processEndings(env: Bindings, now: number): Promise<number> {
  const due = await env.DB.prepare(
    'SELECT * FROM events WHERE ends_at <= ? AND end_processed_at IS NULL',
  )
    .bind(now)
    .all<EventRow>()
  for (const event of due.results) {
    const members = await env.DB.prepare('SELECT user_id FROM event_members WHERE event_id = ?')
      .bind(event.id)
      .all<{ user_id: string }>()
    const markers = await env.DB.prepare(
      "SELECT * FROM media_objects WHERE event_id = ? AND kind = 'marker' AND deletion_status = 'active'",
    )
      .bind(event.id)
      .all<MediaRow>()
    for (const marker of markers.results) {
      await env.MEDIA.delete(marker.r2_key)
      await env.DB.prepare("UPDATE media_objects SET deletion_status = 'deleted' WHERE id = ?").bind(marker.id).run()
    }
    const statements: D1PreparedStatement[] = [
      env.DB.prepare('UPDATE events SET end_processed_at = ? WHERE id = ?').bind(now, event.id),
    ]
    for (const member of members.results) {
      statements.push(
        env.DB.prepare(
          `INSERT OR IGNORE INTO notifications
            (id, recipient_user_id, event_id, type, title, message, created_at)
           VALUES (?, ?, ?, 'event_end', 'フォトウォーク終了です', ?, ?)`,
        ).bind(
          `end:${event.id}:${member.user_id}`,
          member.user_id,
          event.id,
          '写真を見せ合ったり食事を続けても、そのまま帰宅しても大丈夫です。',
          now,
        ),
      )
    }
    await env.DB.batch(statements)
  }
  return due.results.length
}

async function processExpiredMedia(env: Bindings, now: number): Promise<number> {
  const expired = await env.DB.prepare(
    "SELECT * FROM media_objects WHERE delete_after <= ? AND deletion_status IN ('active','pending')",
  )
    .bind(now)
    .all<MediaRow>()
  let deleted = 0
  for (const media of expired.results) {
    await env.DB.prepare("UPDATE media_objects SET deletion_status = 'pending' WHERE id = ?").bind(media.id).run()
    try {
      await env.MEDIA.delete(media.r2_key)
      await env.DB.prepare("UPDATE media_objects SET deletion_status = 'deleted' WHERE id = ?").bind(media.id).run()
      deleted += 1
    } catch {
      // pending is intentionally retried by the next scheduled run.
    }
  }
  return deleted
}

export async function runJobs(env: Bindings, now: number): Promise<JobSummary> {
  const matched = await processMatches(env, now)
  const snapshotted = await processSnapshots(env, now)
  const ended = await processEndings(env, now)
  const deletedMedia = await processExpiredMedia(env, now)
  return { matched, snapshotted, ended, deletedMedia }
}
