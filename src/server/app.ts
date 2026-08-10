import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { Hono } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { MUNICIPALITIES, ROUTE, VENUE } from '../shared/config/poc'
import { profileSchema, reportSchema } from '../shared/schemas'
import type { BoardKind } from '../shared/types'
import { cancelEvent, createNotification, ensureSchedule, getEvent, getUser, isAlbumMember, isMatchedParticipant, nowMs, snapshotMembers } from './db'
import { runJobs } from './jobs'
import type { AppEnv, EventRow, MediaRow, ReservationRow, UserRow } from './types'

const SESSION_COOKIE = 'koselig_session'
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

class ApiFault extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

function fail(status: ContentfulStatusCode, code: string, message: string): never {
  throw new ApiFault(status, code, message)
}

function userDto(user: UserRow) {
  return {
    id: user.id,
    nickname: user.nickname,
    photoExperience: user.photo_experience,
    photoStyles: JSON.parse(user.photo_styles_json) as string[],
    gender: user.gender,
    prefersSameGender: Boolean(user.prefers_same_gender),
    birthDecade: user.birth_decade,
    profileCompleted: Boolean(user.profile_completed_at),
    isOperator: Boolean(user.is_operator),
  }
}

function eventDto(event: EventRow, reservation: ReservationRow | null, reservedCount: number) {
  return {
    id: event.id,
    date: event.event_date_jst,
    startsAt: event.starts_at,
    endsAt: event.ends_at,
    cutoffAt: event.cutoff_at,
    municipality: event.municipality,
    status: event.status,
    reservedCount,
    reservationStatus: reservation?.status ?? null,
    canCancel: reservation?.status === 'tentative',
  }
}

function setSessionCookie(c: any, userId: string): void {
  setCookie(c, SESSION_COOKIE, userId, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: c.env.APP_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  })
}

async function authenticate(c: any, requireProfile = true): Promise<UserRow> {
  const userId = getCookie(c, SESSION_COOKIE)
  if (!userId) fail(401, 'not_authenticated', 'ログインが必要です')
  const user = await getUser(c.env, userId)
  if (!user || user.deleted_at) fail(401, 'invalid_session', 'セッションが無効です')
  if (requireProfile && !user.profile_completed_at) fail(403, 'profile_required', 'プロフィール登録を完了してください')
  return user
}

async function requireOperator(c: any): Promise<UserRow> {
  const user = await authenticate(c)
  if (!user.is_operator) fail(403, 'operator_required', '運営権限が必要です')
  return user
}

async function parseJson(c: any): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    fail(400, 'invalid_json', 'JSONを読み取れませんでした')
  }
}

async function validatePhoto(value: FormDataEntryValue | null, kind: 'marker' | 'album'): Promise<File> {
  if (!(value instanceof File)) fail(400, 'photo_required', '写真を選択してください')
  const maxBytes = kind === 'marker' ? 5 * 1024 * 1024 : 15 * 1024 * 1024
  if (!IMAGE_TYPES.has(value.type)) fail(400, 'unsupported_photo', 'JPEG、PNG、WebPのみ利用できます')
  if (value.size <= 0 || value.size > maxBytes) fail(400, 'photo_size', `写真は${kind === 'marker' ? '5' : '15'}MB以下にしてください`)
  const bytes = new Uint8Array(await value.slice(0, 12).arrayBuffer())
  const matches =
    (value.type === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) ||
    (value.type === 'image/png' && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) ||
    (value.type === 'image/webp' && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP')
  if (!matches) fail(400, 'photo_signature', '写真の内容とファイル形式が一致しません')
  return value
}

async function eventAccess(c: any, eventId: string, user: UserRow): Promise<EventRow> {
  const event = await getEvent(c.env, eventId)
  if (!event) fail(404, 'event_not_found', '日程が見つかりません')
  if (!user.is_operator && !(await isMatchedParticipant(c.env, eventId, user.id))) {
    fail(404, 'event_not_found', '日程が見つかりません')
  }
  return event
}

async function addOperatorAction(env: AppEnv['Bindings'], operatorId: string, kind: string, targetId: string, summary: string, now: number) {
  await env.DB.prepare(
    'INSERT INTO operator_actions (id, operator_user_id, kind, target_id, summary, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(crypto.randomUUID(), operatorId, kind, targetId, summary, now)
    .run()
}

export const app = new Hono<AppEnv>()

app.use('/api/*', async (c, next) => {
  const requestId = crypto.randomUUID()
  c.set('requestId', requestId)
  const origin = c.req.header('Origin')
  const expectedOrigin = c.env.APP_ENV === 'test' ? new URL(c.req.url).origin : c.env.APP_BASE_URL
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) && origin && origin !== expectedOrigin) {
    fail(403, 'origin_mismatch', '送信元を確認できません')
  }
  await next()
  c.header('X-Request-Id', requestId)
  c.header('Cache-Control', 'private, no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin')
  c.header('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'")
})

app.onError((error, c) => {
  const requestId = c.get('requestId') ?? crypto.randomUUID()
  if (error instanceof ApiFault) {
    return c.json({ error: { code: error.code, message: error.message, requestId } }, error.status)
  }
  console.error(JSON.stringify({ requestId, kind: 'unhandled', message: error.message }))
  return c.json({ error: { code: 'internal_error', message: '処理を完了できませんでした', requestId } }, 500)
})

app.get('/api/health', async (c) => {
  const db = await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>()
  return c.json({ ok: db?.ok === 1, environment: c.env.APP_ENV, mediaBinding: Boolean(c.env.MEDIA) })
})

app.post('/api/demo/login', async (c) => {
  if (c.env.APP_ENV === 'production') fail(404, 'not_found', 'この機能は利用できません')
  const now = await nowMs(c.env)
  let requestedId: string | undefined
  try {
    const body = (await c.req.json()) as { userId?: string }
    requestedId = body.userId
  } catch {
    requestedId = undefined
  }
  let userId = requestedId
  if (!userId && c.env.APP_ENV === 'test') userId = 'user-new'
  if (!userId) userId = `local-${crypto.randomUUID()}`
  const existing = await getUser(c.env, userId)
  if (!existing) {
    await c.env.DB.prepare('INSERT INTO users (id, created_at) VALUES (?, ?)').bind(userId, now).run()
  }
  setSessionCookie(c, userId)
  const user = await getUser(c.env, userId)
  return c.json({ user: user ? userDto(user) : null })
})

app.post('/api/logout', (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

app.get('/api/me', async (c) => {
  const userId = getCookie(c, SESSION_COOKIE)
  if (!userId) return c.json({ user: null })
  const user = await getUser(c.env, userId)
  return c.json({ user: user && !user.deleted_at ? userDto(user) : null })
})

app.post('/api/profile', async (c) => {
  const user = await authenticate(c, false)
  const parsed = profileSchema.safeParse(await parseJson(c))
  if (!parsed.success) fail(400, 'invalid_profile', parsed.error.issues[0]?.message ?? '入力内容を確認してください')
  const now = await nowMs(c.env)
  const profile = parsed.data
  await c.env.DB.prepare(
    `UPDATE users SET nickname = ?, photo_experience = ?, photo_styles_json = ?, gender = ?,
      prefers_same_gender = ?, birth_decade = COALESCE(birth_decade, ?), profile_completed_at = COALESCE(profile_completed_at, ?) WHERE id = ?`,
  )
    .bind(
      profile.nickname.trim(),
      profile.photoExperience,
      JSON.stringify(profile.photoStyles),
      profile.gender,
      Number(profile.prefersSameGender),
      profile.birthDecade,
      now,
      user.id,
    )
    .run()
  const updated = await getUser(c.env, user.id)
  return c.json({ user: updated ? userDto(updated) : null }, 201)
})

app.get('/api/events', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  await ensureSchedule(c.env, now)
  const events = await c.env.DB.prepare(
    'SELECT * FROM events WHERE starts_at >= ? AND starts_at <= ? ORDER BY starts_at',
  )
    .bind(now, now + 28 * 86_400_000)
    .all<EventRow>()
  const result = []
  for (const event of events.results) {
    const reservation = await c.env.DB.prepare('SELECT * FROM reservations WHERE event_id = ? AND user_id = ?')
      .bind(event.id, user.id)
      .first<ReservationRow>()
    const count = await c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM reservations WHERE event_id = ? AND status = 'tentative'",
    )
      .bind(event.id)
      .first<{ count: number }>()
    result.push(eventDto(event, reservation, count?.count ?? 0))
  }
  return c.json({ events: result, now })
})

app.post('/api/events/:id/reservation', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await getEvent(c.env, c.req.param('id'))
  if (!event) fail(404, 'event_not_found', '日程が見つかりません')
  if (event.status !== 'scheduled' || event.match_processed_at || now >= event.cutoff_at) {
    fail(409, 'reservation_closed', 'この日程の受付は終了しました')
  }
  const existing = await c.env.DB.prepare('SELECT 1 AS ok FROM reservations WHERE event_id = ? AND user_id = ?')
    .bind(event.id, user.id)
    .first<{ ok: number }>()
  if (existing) fail(409, 'already_reserved', 'すでに仮予約しています')
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS count FROM reservations WHERE event_id = ?')
    .bind(event.id)
    .first<{ count: number }>()
  if ((count?.count ?? 0) >= 5) fail(409, 'event_full', 'この日程は満席です')
  try {
    await c.env.DB.prepare(
      "INSERT INTO reservations (id, event_id, user_id, status, reserved_at) VALUES (?, ?, ?, 'tentative', ?)",
    )
      .bind(crypto.randomUUID(), event.id, user.id, now)
      .run()
  } catch (error) {
    if (String(error).includes('event_full')) fail(409, 'event_full', 'この日程は満席です')
    throw error
  }
  return c.json({ status: 'tentative' }, 201)
})

app.delete('/api/events/:id/reservation', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await getEvent(c.env, c.req.param('id'))
  if (!event) fail(404, 'event_not_found', '日程が見つかりません')
  if (now >= event.cutoff_at || event.match_processed_at) fail(409, 'cancellation_closed', 'キャンセル期限を過ぎています')
  const result = await c.env.DB.prepare(
    "DELETE FROM reservations WHERE event_id = ? AND user_id = ? AND status = 'tentative'",
  )
    .bind(event.id, user.id)
    .run()
  if (!result.meta.changes) fail(404, 'reservation_not_found', '仮予約が見つかりません')
  return c.json({ ok: true })
})

app.get('/api/reservations', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const rows = await c.env.DB.prepare(
    `SELECT r.*, e.event_date_jst, e.starts_at, e.ends_at, e.municipality, e.status AS event_status
     FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.user_id = ? AND e.ends_at > ? ORDER BY e.starts_at`,
  )
    .bind(user.id, now)
    .all<any>()
  return c.json({
    reservations: rows.results.map((row) => ({
      id: row.id,
      eventId: row.event_id,
      status: row.status,
      date: row.event_date_jst,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      municipality: row.municipality,
      eventStatus: row.event_status,
    })),
    now,
  })
})

app.get('/api/events/:id', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await eventAccess(c, c.req.param('id'), user)
  if (event.starts_at <= now && !event.members_snapshotted_at) await snapshotMembers(c.env, event, now)
  const participants = await c.env.DB.prepare(
    `SELECT u.id, u.nickname, u.photo_experience, u.photo_styles_json, r.absent_at
     FROM reservations r JOIN users u ON u.id = r.user_id
     WHERE r.event_id = ? AND r.status = 'matched' ORDER BY r.reserved_at`,
  )
    .bind(event.id)
    .all<any>()
  const board = now <= event.ends_at
    ? await c.env.DB.prepare(
        `SELECT b.id, b.kind, b.created_at, b.marker_media_id, u.id AS user_id, u.nickname
         FROM board_posts b JOIN users u ON u.id = b.user_id WHERE b.event_id = ? ORDER BY b.created_at DESC`,
      )
        .bind(event.id)
        .all<any>()
    : { results: [] }
  const operatorReservations = user.is_operator
    ? await c.env.DB.prepare(
        `SELECT r.user_id, r.status, r.absent_at, u.nickname
         FROM reservations r JOIN users u ON u.id = r.user_id
         WHERE r.event_id = ? ORDER BY r.status, r.reserved_at`,
      ).bind(event.id).all<any>()
    : { results: [] }
  return c.json({
    event: {
      id: event.id,
      date: event.event_date_jst,
      startsAt: event.starts_at,
      endsAt: event.ends_at,
      cutoffAt: event.cutoff_at,
      municipality: event.municipality,
      status: event.status,
      venue: VENUE,
      route: ROUTE,
      participants: participants.results.map((participant) => ({
        id: participant.id,
        nickname: participant.nickname ?? '退会済みユーザー',
        photoExperience: participant.photo_experience,
        photoStyles: JSON.parse(participant.photo_styles_json),
        absent: Boolean(participant.absent_at),
      })),
      boardAvailable: now <= event.ends_at && event.status !== 'cancelled',
      board: board.results.map((post: any) => ({
        id: post.id,
        kind: post.kind,
        createdAt: post.created_at,
        userId: post.user_id,
        nickname: post.nickname ?? '退会済みユーザー',
        markerUrl: post.marker_media_id ? `/api/media/${post.marker_media_id}` : null,
      })),
      ended: now >= event.ends_at,
    },
    viewer: { id: user.id, isOperator: Boolean(user.is_operator) },
    operatorReservations: operatorReservations.results.map((row: any) => ({
      userId: row.user_id,
      nickname: row.nickname ?? '退会済みユーザー',
      status: row.status,
      absent: Boolean(row.absent_at),
    })),
    now,
  })
})

app.post('/api/events/:id/checkin', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await eventAccess(c, c.req.param('id'), user)
  if (event.status !== 'scheduled' || now < event.starts_at - 60 * 60 * 1000 || now >= event.ends_at) {
    fail(410, 'checkin_unavailable', 'チェックインできる時間ではありません')
  }
  const existing = await c.env.DB.prepare("SELECT 1 AS ok FROM board_posts WHERE event_id = ? AND user_id = ? AND kind = 'checkin'")
    .bind(event.id, user.id)
    .first<{ ok: number }>()
  if (existing) fail(409, 'already_checked_in', 'チェックイン済みです')
  const form = await c.req.formData()
  const file = await validatePhoto(form.get('photo'), 'marker')
  const mediaId = crypto.randomUUID()
  const key = `${event.id}/marker/${crypto.randomUUID()}`
  await c.env.MEDIA.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } })
  try {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO media_objects
          (id, event_id, owner_user_id, kind, r2_key, mime_type, size_bytes, created_at, delete_after)
         VALUES (?, ?, ?, 'marker', ?, ?, ?, ?, ?)`,
      ).bind(mediaId, event.id, user.id, key, file.type, file.size, now, event.ends_at),
      c.env.DB.prepare(
        "INSERT INTO board_posts (id, event_id, user_id, kind, marker_media_id, created_at) VALUES (?, ?, ?, 'checkin', ?, ?)",
      ).bind(crypto.randomUUID(), event.id, user.id, mediaId, now),
    ])
  } catch (error) {
    await c.env.MEDIA.delete(key)
    throw error
  }
  const recipients = await c.env.DB.prepare(
    "SELECT user_id FROM reservations WHERE event_id = ? AND status = 'matched' AND user_id != ?",
  )
    .bind(event.id, user.id)
    .all<{ user_id: string }>()
  for (const recipient of recipients.results) {
    await createNotification(c.env, {
      userId: recipient.user_id,
      eventId: event.id,
      type: 'board',
      title: `${user.nickname}さんが到着しました`,
      message: '目印写真が追加されました。',
      createdAt: now,
    })
  }
  return c.json({ ok: true, mediaId }, 201)
})

app.post('/api/events/:id/board', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await eventAccess(c, c.req.param('id'), user)
  const body = (await parseJson(c)) as { kind?: BoardKind }
  if (body.kind !== 'late' && body.kind !== 'absent') fail(400, 'invalid_board_kind', '遅刻または欠席を選択してください')
  if (event.status !== 'scheduled' || now >= event.ends_at) fail(410, 'board_closed', '連絡掲示板は終了しました')
  try {
    await c.env.DB.prepare(
      'INSERT INTO board_posts (id, event_id, user_id, kind, created_at) VALUES (?, ?, ?, ?, ?)',
    )
      .bind(crypto.randomUUID(), event.id, user.id, body.kind, now)
      .run()
  } catch (error) {
    if (String(error).includes('UNIQUE')) fail(409, 'already_posted', '同じ連絡はすでに投稿済みです')
    throw error
  }
  let cancelled = false
  if (body.kind === 'absent') {
    await c.env.DB.prepare('UPDATE reservations SET absent_at = ? WHERE event_id = ? AND user_id = ?')
      .bind(now, event.id, user.id)
      .run()
    const remaining = await c.env.DB.prepare(
      "SELECT COUNT(*) AS count FROM reservations WHERE event_id = ? AND status = 'matched' AND absent_at IS NULL",
    )
      .bind(event.id)
      .first<{ count: number }>()
    if ((remaining?.count ?? 0) < 3) {
      await cancelEvent(c.env, event.id, now)
      cancelled = true
    }
  }
  const recipients = await c.env.DB.prepare(
    "SELECT user_id FROM reservations WHERE event_id = ? AND status = 'matched' AND user_id != ?",
  )
    .bind(event.id, user.id)
    .all<{ user_id: string }>()
  for (const recipient of recipients.results) {
    await createNotification(c.env, {
      userId: recipient.user_id,
      eventId: event.id,
      type: 'board',
      title: '連絡掲示板に新しい投稿があります',
      message: `${user.nickname}さんが「${body.kind === 'late' ? '遅刻' : '欠席'}」を投稿しました。`,
      createdAt: now,
    })
  }
  return c.json({ ok: true, cancelled }, 201)
})

app.get('/api/albums', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const albums = await c.env.DB.prepare(
    `SELECT e.id, e.event_date_jst, e.ends_at, e.municipality,
      (SELECT COUNT(*) FROM media_objects m WHERE m.event_id = e.id AND m.kind = 'album' AND m.deletion_status = 'active') AS photo_count
     FROM event_members em JOIN events e ON e.id = em.event_id
     WHERE em.user_id = ? AND e.ends_at <= ? AND e.ends_at + ? > ? ORDER BY e.ends_at DESC`,
  )
    .bind(user.id, now, 28 * 86_400_000, now)
    .all<any>()
  return c.json({
    albums: albums.results.map((album) => ({
      eventId: album.id,
      date: album.event_date_jst,
      endsAt: album.ends_at,
      municipality: album.municipality,
      photoCount: album.photo_count,
      deleteAt: album.ends_at + 28 * 86_400_000,
    })),
  })
})

app.get('/api/events/:id/album', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await getEvent(c.env, c.req.param('id'))
  if (!event || !(await isAlbumMember(c.env, event.id, user.id))) fail(404, 'album_not_found', 'アルバムが見つかりません')
  if (now >= event.ends_at + 28 * 86_400_000) fail(410, 'album_expired', 'アルバムの保存期限が終了しました')
  const photos = await c.env.DB.prepare(
    `SELECT m.id, m.owner_user_id, m.mime_type, m.created_at, u.nickname
     FROM media_objects m JOIN users u ON u.id = m.owner_user_id
     WHERE m.event_id = ? AND m.kind = 'album' AND m.deletion_status = 'active' ORDER BY m.created_at DESC`,
  )
    .bind(event.id)
    .all<any>()
  const ownCount = photos.results.filter((photo) => photo.owner_user_id === user.id).length
  return c.json({
    event: { id: event.id, date: event.event_date_jst, municipality: event.municipality, deleteAt: event.ends_at + 28 * 86_400_000 },
    photos: photos.results.map((photo) => ({
      id: photo.id,
      ownerUserId: photo.owner_user_id,
      ownerNickname: photo.nickname ?? '退会済みユーザー',
      createdAt: photo.created_at,
      url: `/api/media/${photo.id}`,
      downloadUrl: `/api/media/${photo.id}?download=1`,
      canDelete: user.is_operator || photo.owner_user_id === user.id,
    })),
    ownCount,
    limit: 10,
  })
})

app.post('/api/events/:id/album', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const event = await getEvent(c.env, c.req.param('id'))
  if (!event || !(await isAlbumMember(c.env, event.id, user.id))) fail(404, 'album_not_found', 'アルバムが見つかりません')
  if (now >= event.ends_at + 28 * 86_400_000) fail(410, 'album_expired', 'アルバムの保存期限が終了しました')
  const count = await c.env.DB.prepare(
    "SELECT COUNT(*) AS count FROM media_objects WHERE event_id = ? AND owner_user_id = ? AND kind = 'album' AND deletion_status = 'active'",
  )
    .bind(event.id, user.id)
    .first<{ count: number }>()
  if ((count?.count ?? 0) >= 10) fail(409, 'photo_limit', '写真は1回のフォトウォークにつき10枚までです')
  const form = await c.req.formData()
  const file = await validatePhoto(form.get('photo'), 'album')
  const id = crypto.randomUUID()
  const key = `${event.id}/album/${crypto.randomUUID()}`
  await c.env.MEDIA.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type } })
  try {
    await c.env.DB.prepare(
      `INSERT INTO media_objects
        (id, event_id, owner_user_id, kind, r2_key, mime_type, size_bytes, created_at, delete_after)
       VALUES (?, ?, ?, 'album', ?, ?, ?, ?, ?)`,
    )
      .bind(id, event.id, user.id, key, file.type, file.size, now, event.ends_at + 28 * 86_400_000)
      .run()
  } catch (error) {
    await c.env.MEDIA.delete(key)
    if (String(error).includes('album_photo_limit')) fail(409, 'photo_limit', '写真は1回のフォトウォークにつき10枚までです')
    throw error
  }
  return c.json({ id, url: `/api/media/${id}` }, 201)
})

app.get('/api/media/:id', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const media = await c.env.DB.prepare('SELECT * FROM media_objects WHERE id = ? AND deletion_status = \'active\'')
    .bind(c.req.param('id'))
    .first<MediaRow>()
  if (!media || media.delete_after <= now) fail(404, 'media_not_found', '写真が見つかりません')
  const allowed = media.kind === 'marker'
    ? await isMatchedParticipant(c.env, media.event_id, user.id)
    : await isAlbumMember(c.env, media.event_id, user.id)
  if (!allowed && !user.is_operator) fail(404, 'media_not_found', '写真が見つかりません')
  const object = await c.env.MEDIA.get(media.r2_key)
  if (!object?.body) fail(404, 'media_not_found', '写真が見つかりません')
  const headers = new Headers()
  headers.set('Content-Type', media.mime_type)
  headers.set('Content-Length', String(media.size_bytes))
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Cache-Control', 'private, no-store')
  headers.set('Content-Disposition', c.req.query('download') === '1' ? `attachment; filename="koselig-${media.id}.jpg"` : 'inline')
  return new Response(object.body, { headers })
})

async function deleteMedia(env: AppEnv['Bindings'], media: MediaRow): Promise<void> {
  await env.DB.prepare("UPDATE media_objects SET deletion_status = 'pending' WHERE id = ?").bind(media.id).run()
  await env.MEDIA.delete(media.r2_key)
  await env.DB.prepare("UPDATE media_objects SET deletion_status = 'deleted' WHERE id = ?").bind(media.id).run()
}

app.delete('/api/photos/:id', async (c) => {
  const user = await authenticate(c)
  const media = await c.env.DB.prepare("SELECT * FROM media_objects WHERE id = ? AND kind = 'album' AND deletion_status = 'active'")
    .bind(c.req.param('id'))
    .first<MediaRow>()
  if (!media) fail(404, 'photo_not_found', '写真が見つかりません')
  if (media.owner_user_id !== user.id && !user.is_operator) fail(403, 'not_photo_owner', '他の参加者の写真は削除できません')
  await deleteMedia(c.env, media)
  return c.json({ ok: true })
})

app.post('/api/reports', async (c) => {
  const user = await authenticate(c)
  const parsed = reportSchema.safeParse(await parseJson(c))
  if (!parsed.success) fail(400, 'invalid_report', parsed.error.issues[0]?.message ?? '通報内容を確認してください')
  const input = parsed.data
  const member = (await isMatchedParticipant(c.env, input.eventId, user.id)) || (await isAlbumMember(c.env, input.eventId, user.id))
  if (!member) fail(404, 'report_target_not_found', '通報対象が見つかりません')
  if (input.targetUserId) {
    const target = await c.env.DB.prepare("SELECT 1 AS ok FROM reservations WHERE event_id = ? AND user_id = ? AND status = 'matched'")
      .bind(input.eventId, input.targetUserId)
      .first<{ ok: number }>()
    if (!target) fail(404, 'report_target_not_found', '通報対象が見つかりません')
  }
  if (input.mediaId) {
    const target = await c.env.DB.prepare("SELECT 1 AS ok FROM media_objects WHERE id = ? AND event_id = ? AND deletion_status = 'active'")
      .bind(input.mediaId, input.eventId)
      .first<{ ok: number }>()
    if (!target) fail(404, 'report_target_not_found', '通報対象が見つかりません')
  }
  const now = await nowMs(c.env)
  await c.env.DB.prepare(
    'INSERT INTO reports (id, reporter_user_id, event_id, target_user_id, media_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(crypto.randomUUID(), user.id, input.eventId, input.targetUserId ?? null, input.mediaId ?? null, input.reason.trim(), now)
    .run()
  return c.json({ ok: true }, 201)
})

app.get('/api/notifications', async (c) => {
  const user = await authenticate(c)
  const rows = await c.env.DB.prepare(
    'SELECT id, event_id, type, title, message, created_at, read_at FROM notifications WHERE recipient_user_id = ? ORDER BY created_at DESC LIMIT 50',
  )
    .bind(user.id)
    .all<any>()
  return c.json({
    notifications: rows.results.map((row) => ({
      id: row.id,
      eventId: row.event_id,
      type: row.type,
      title: row.title,
      message: row.message,
      createdAt: row.created_at,
      readAt: row.read_at,
    })),
    unreadCount: rows.results.filter((row) => !row.read_at).length,
  })
})

app.post('/api/notifications/read-all', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  await c.env.DB.prepare('UPDATE notifications SET read_at = ? WHERE recipient_user_id = ? AND read_at IS NULL')
    .bind(now, user.id)
    .run()
  return c.json({ ok: true })
})

app.post('/api/notifications/:id/read', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  const result = await c.env.DB.prepare('UPDATE notifications SET read_at = ? WHERE id = ? AND recipient_user_id = ?')
    .bind(now, c.req.param('id'), user.id)
    .run()
  if (!result.meta.changes) fail(404, 'notification_not_found', '通知が見つかりません')
  return c.json({ ok: true })
})

app.get('/api/push-config', async (c) => {
  await authenticate(c)
  return c.json({ enabled: Boolean(c.env.VAPID_PUBLIC_KEY), publicKey: c.env.VAPID_PUBLIC_KEY || null })
})

app.post('/api/push-subscriptions', async (c) => {
  const user = await authenticate(c)
  if (!c.env.VAPID_PUBLIC_KEY) return c.json({ enabled: false, reason: 'PoC初回版ではVAPID鍵を設定していません' })
  const body = (await parseJson(c)) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
  if (!body.endpoint || body.endpoint.length > 2048 || !body.keys?.p256dh || !body.keys.auth) {
    fail(400, 'invalid_push_subscription', 'Push購読情報を確認できません')
  }
  const endpoint = new URL(body.endpoint)
  if (endpoint.protocol !== 'https:') fail(400, 'invalid_push_subscription', 'Push endpointはHTTPSである必要があります')
  const now = await nowMs(c.env)
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
  )
    .bind(crypto.randomUUID(), user.id, body.endpoint, body.keys.p256dh, body.keys.auth, now)
    .run()
  return c.json({ enabled: true }, 201)
})

app.delete('/api/push-subscriptions', async (c) => {
  const user = await authenticate(c)
  const body = (await parseJson(c)) as { endpoint?: string }
  if (!body.endpoint) fail(400, 'invalid_push_subscription', 'Push endpointを指定してください')
  await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?')
    .bind(user.id, body.endpoint)
    .run()
  return c.json({ ok: true })
})

app.get('/api/operator/reports', async (c) => {
  await requireOperator(c)
  const rows = await c.env.DB.prepare(
    `SELECT r.*, reporter.nickname AS reporter_nickname, target.nickname AS target_nickname
     FROM reports r JOIN users reporter ON reporter.id = r.reporter_user_id
     LEFT JOIN users target ON target.id = r.target_user_id
     WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 50`,
  ).all<any>()
  return c.json({
    reports: rows.results.map((row) => ({
      id: row.id,
      eventId: row.event_id,
      reporterNickname: row.reporter_nickname,
      targetNickname: row.target_nickname,
      targetUserId: row.target_user_id,
      mediaId: row.media_id,
      reason: row.reason,
      createdAt: row.created_at,
    })),
  })
})

app.post('/api/operator/reports/:id/resolve', async (c) => {
  const operator = await requireOperator(c)
  const now = await nowMs(c.env)
  const result = await c.env.DB.prepare("UPDATE reports SET status = 'resolved', resolved_at = ? WHERE id = ? AND status = 'open'")
    .bind(now, c.req.param('id'))
    .run()
  if (!result.meta.changes) fail(404, 'report_not_found', '通報が見つかりません')
  await addOperatorAction(c.env, operator.id, 'resolve_report', c.req.param('id'), '通報を対応済みに変更', now)
  return c.json({ ok: true })
})

app.post('/api/operator/events/:id/cancel', async (c) => {
  const operator = await requireOperator(c)
  const now = await nowMs(c.env)
  await cancelEvent(c.env, c.req.param('id'), now, '運営判断により、この日程の開催を中止しました。')
  await addOperatorAction(c.env, operator.id, 'cancel_event', c.req.param('id'), '日程を中止', now)
  return c.json({ ok: true })
})

app.post('/api/operator/notifications', async (c) => {
  const operator = await requireOperator(c)
  const body = (await parseJson(c)) as { userId?: string; eventId?: string; message?: string }
  const message = body.message?.trim()
  if (!body.userId || !message || message.length > 500) fail(400, 'invalid_notification', '宛先と500文字以内の本文を指定してください')
  const now = await nowMs(c.env)
  await createNotification(c.env, {
    userId: body.userId,
    eventId: body.eventId,
    type: 'operator',
    title: 'Koselig運営からのお知らせ',
    message,
    createdAt: now,
  })
  await addOperatorAction(c.env, operator.id, 'send_notification', body.userId, '運営通知を送信', now)
  return c.json({ ok: true }, 201)
})

app.delete('/api/operator/photos/:id', async (c) => {
  const operator = await requireOperator(c)
  const media = await c.env.DB.prepare("SELECT * FROM media_objects WHERE id = ? AND deletion_status = 'active'")
    .bind(c.req.param('id'))
    .first<MediaRow>()
  if (!media) fail(404, 'photo_not_found', '写真が見つかりません')
  await deleteMedia(c.env, media)
  await addOperatorAction(c.env, operator.id, 'delete_photo', media.id, '通報対象写真を削除', await nowMs(c.env))
  return c.json({ ok: true })
})

async function deleteAccount(env: AppEnv['Bindings'], user: UserRow, now: number): Promise<void> {
  const matched = await env.DB.prepare(
    `SELECT r.event_id FROM reservations r JOIN events e ON e.id = r.event_id
     WHERE r.user_id = ? AND r.status = 'matched' AND e.ends_at > ? AND r.absent_at IS NULL`,
  )
    .bind(user.id, now)
    .all<{ event_id: string }>()
  await env.DB.batch([
    env.DB.prepare("DELETE FROM reservations WHERE user_id = ? AND status = 'tentative'").bind(user.id),
    env.DB.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').bind(user.id),
    env.DB.prepare("UPDATE reservations SET absent_at = ? WHERE user_id = ? AND status = 'matched' AND absent_at IS NULL").bind(now, user.id),
    env.DB.prepare(
      `UPDATE users SET nickname = NULL, photo_experience = NULL, photo_styles_json = '[]', gender = NULL,
        prefers_same_gender = 0, birth_decade = NULL, profile_completed_at = NULL, deleted_at = ?, session_version = session_version + 1
       WHERE id = ?`,
    ).bind(now, user.id),
  ])
  for (const row of matched.results) {
    const remaining = await env.DB.prepare(
      "SELECT COUNT(*) AS count FROM reservations WHERE event_id = ? AND status = 'matched' AND absent_at IS NULL",
    )
      .bind(row.event_id)
      .first<{ count: number }>()
    if ((remaining?.count ?? 0) < 3) await cancelEvent(env, row.event_id, now)
  }
}

app.delete('/api/me', async (c) => {
  const user = await authenticate(c)
  const now = await nowMs(c.env)
  await deleteAccount(c.env, user, now)
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

app.delete('/api/operator/users/:id', async (c) => {
  const operator = await requireOperator(c)
  const target = await getUser(c.env, c.req.param('id'))
  if (!target || target.deleted_at) fail(404, 'user_not_found', 'ユーザーが見つかりません')
  const now = await nowMs(c.env)
  await deleteAccount(c.env, target, now)
  await addOperatorAction(c.env, operator.id, 'delete_user', target.id, '対象ユーザーを登録抹消', now)
  return c.json({ ok: true })
})

function assertTest(c: any): void {
  if (c.env.APP_ENV !== 'test') fail(404, 'not_found', 'この機能は利用できません')
}

app.post('/api/test/reset', async (c) => {
  assertTest(c)
  const tables = ['operator_actions', 'reports', 'notifications', 'push_subscriptions', 'board_posts', 'media_objects', 'event_members', 'reservations', 'events', 'users', 'app_meta']
  for (const table of tables) await c.env.DB.prepare(`DELETE FROM ${table}`).run()
  let cursor: string | undefined
  do {
    const listed = await c.env.MEDIA.list({ cursor })
    if (listed.objects.length) await c.env.MEDIA.delete(listed.objects.map((object) => object.key))
    cursor = listed.truncated ? listed.cursor : undefined
  } while (cursor)
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

app.post('/api/test/seed', async (c) => {
  assertTest(c)
  const clock = Date.parse('2030-06-04T12:00:00+09:00')
  await c.env.DB.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('clock_ms', ?)").bind(String(clock)).run()
  const users = [
    ['user-new', null, null, '[]', null, 0, null, null, 0],
    ['user-hiyori', 'ひより', '1_4', '["natural","nostalgic"]', 'female', 0, 1990, clock - 10_000, 0],
    ['user-aoi', 'あおい', '5_9', '["natural","minimal"]', 'female', 1, 1990, clock - 9_000, 0],
    ['user-ren', 'れん', 'lt_1', '["pop"]', 'male', 0, 2000, clock - 8_000, 0],
    ['user-kai', 'かい', '1_4', '["dramatic"]', 'male', 0, 2000, clock - 7_000, 0],
    ['user-yui', 'ゆい', 'gte_10', '["nostalgic"]', 'female', 0, 1980, clock - 6_000, 0],
    ['user-outlier', 'すみれ', '1_4', '["minimal"]', 'female', 0, 1970, clock - 5_000, 0],
    ['user-admin', 'Koselig運営', 'gte_10', '["natural"]', 'undisclosed', 0, 1990, clock - 4_000, 1],
  ] as const
  for (const user of users) {
    await c.env.DB.prepare(
      `INSERT OR REPLACE INTO users
        (id, nickname, photo_experience, photo_styles_json, gender, prefers_same_gender, birth_decade, profile_completed_at, is_operator, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(...user, clock - 20_000)
      .run()
  }
  const HOUR = 3_600_000
  const municipality = MUNICIPALITIES[0]
  const events = [
    ['event-upcoming', '2030-06-07', clock + 72 * HOUR, clock + 74.5 * HOUR, clock + 48 * HOUR, municipality, null, null, null],
    ['event-match', '2030-06-08', clock + 27 * HOUR, clock + 29.5 * HOUR, clock + 3 * HOUR, municipality, null, null, null],
    ['event-unmatched', '2030-06-09', clock + 28 * HOUR, clock + 30.5 * HOUR, clock + 4 * HOUR, municipality, null, null, null],
    ['event-route', '2030-06-10', clock - HOUR, clock + 1.5 * HOUR, clock - 25 * HOUR, municipality, clock - 24 * HOUR, clock - HOUR, null],
    ['event-cancel-risk', '2030-06-13', clock - HOUR, clock + 1.5 * HOUR, clock - 25 * HOUR, municipality, clock - 24 * HOUR, clock - HOUR, null],
    ['event-past', '2030-06-03', clock - 5 * HOUR, clock - 2 * HOUR, clock - 29 * HOUR, municipality, clock - 28 * HOUR, clock - 5 * HOUR, clock - 2 * HOUR],
  ] as const
  for (const event of events) {
    await c.env.DB.prepare(
      `INSERT INTO events
        (id, event_date_jst, starts_at, ends_at, cutoff_at, municipality, match_processed_at, members_snapshotted_at, end_processed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(...event)
      .run()
  }
  const addReservation = async (eventId: string, userId: string, status: 'tentative' | 'matched', order: number) => {
    await c.env.DB.prepare(
      'INSERT INTO reservations (id, event_id, user_id, status, reserved_at, matched_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(`reservation-${eventId}-${userId}`, eventId, userId, status, clock - 100_000 + order, status === 'matched' ? clock - 90_000 : null)
      .run()
  }
  for (const [index, userId] of ['user-hiyori', 'user-aoi', 'user-ren', 'user-kai', 'user-outlier'].entries()) await addReservation('event-match', userId, 'tentative', index)
  for (const [index, userId] of ['user-outlier', 'user-yui'].entries()) await addReservation('event-unmatched', userId, 'tentative', index)
  for (const eventId of ['event-route']) {
    for (const [index, userId] of ['user-hiyori', 'user-aoi', 'user-ren', 'user-yui'].entries()) {
      await addReservation(eventId, userId, 'matched', index)
      await c.env.DB.prepare('INSERT INTO event_members (event_id, user_id, snapshotted_at) VALUES (?, ?, ?)').bind(eventId, userId, clock - HOUR).run()
    }
  }
  for (const [index, userId] of ['user-hiyori', 'user-aoi', 'user-ren'].entries()) {
    await addReservation('event-cancel-risk', userId, 'matched', index)
    await c.env.DB.prepare('INSERT INTO event_members (event_id, user_id, snapshotted_at) VALUES (?, ?, ?)').bind('event-cancel-risk', userId, clock - HOUR).run()
    await addReservation('event-past', userId, 'matched', index)
    await c.env.DB.prepare('INSERT INTO event_members (event_id, user_id, snapshotted_at) VALUES (?, ?, ?)').bind('event-past', userId, clock - 5 * HOUR).run()
  }
  await createNotification(c.env, { id: 'notification-one', userId: 'user-hiyori', type: 'operator', title: '撮影を楽しむ準備', message: '歩きやすい靴でお越しください。', createdAt: clock - 2_000 })
  await createNotification(c.env, { id: 'notification-two', userId: 'user-hiyori', eventId: 'event-route', type: 'match', title: '予約が成立しました', message: '当日の集合場所を確認できます。', createdAt: clock - 1_000 })
  return c.json({ ok: true, clock })
})

app.post('/api/test/session', async (c) => {
  assertTest(c)
  const body = (await parseJson(c)) as { userId?: string }
  if (!body.userId || !(await getUser(c.env, body.userId))) fail(404, 'user_not_found', 'テストユーザーが見つかりません')
  setSessionCookie(c, body.userId)
  return c.json({ ok: true })
})

app.post('/api/test/time', async (c) => {
  assertTest(c)
  const body = (await parseJson(c)) as { now?: number }
  if (!Number.isFinite(body.now)) fail(400, 'invalid_time', '有効な時刻を指定してください')
  await c.env.DB.prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('clock_ms', ?)").bind(String(body.now)).run()
  return c.json({ now: body.now })
})

app.post('/api/test/jobs', async (c) => {
  assertTest(c)
  const now = await nowMs(c.env)
  return c.json(await runJobs(c.env, now))
})
