import { env, exports } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import '../../src/server/index'

const base = 'http://127.0.0.1:5173'

async function request(path: string, init?: RequestInit) {
  return exports.default.fetch(`${base}${path}`, init)
}

async function resetAndSeed() {
  await request('/api/test/reset', { method: 'POST' })
  const response = await request('/api/test/seed', { method: 'POST' })
  expect(response.status).toBe(200)
}

async function session(userId: string): Promise<string> {
  const response = await request('/api/test/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  })
  expect(response.status).toBe(200)
  return response.headers.get('set-cookie')?.split(';')[0] ?? ''
}

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0])
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
function photoForm() {
  const form = new FormData()
  form.set('photo', new File([png], 'photo.png', { type: 'image/png' }))
  return form
}
function jpegPhotoForm() {
  const form = new FormData()
  form.set('photo', new File([jpeg], 'photo.jpg', { type: 'image/jpeg' }))
  return form
}

describe('Worker API with local D1/R2 bindings', () => {
  beforeEach(resetAndSeed)

  it('exposes binding health without secrets', async () => {
    const response = await request('/api/health')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true, environment: 'test', mediaBinding: true })
  })

  it('updates editable profile fields without replacing birth decade or initial completion time', async () => {
    const cookie = await session('user-hiyori')
    const before = await env.DB.prepare('SELECT profile_completed_at FROM users WHERE id = ?').bind('user-hiyori').first<{ profile_completed_at: number }>()
    const response = await request('/api/profile', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname: 'ひより更新',
        photoExperience: '5_9',
        photoStyles: ['nostalgic', 'minimal'],
        gender: 'male',
        prefersSameGender: true,
        birthDecade: 2000,
      }),
    })
    expect(response.status).toBe(201)
    expect((await response.json() as any).user).toMatchObject({
      nickname: 'ひより更新',
      photoExperience: '5_9',
      photoStyles: ['nostalgic', 'minimal'],
      gender: 'male',
      prefersSameGender: true,
      birthDecade: 1990,
      profileCompleted: true,
    })
    const after = await env.DB.prepare('SELECT birth_decade, profile_completed_at FROM users WHERE id = ?').bind('user-hiyori').first<{ birth_decade: number; profile_completed_at: number }>()
    expect(after?.birth_decade).toBe(1990)
    expect(after?.profile_completed_at).toBe(before?.profile_completed_at)
  })

  it('serves the single fixed route and Google My Maps embed', async () => {
    const cookie = await session('user-hiyori')
    const response = await request('/api/events/event-route', { headers: { Cookie: cookie } })
    expect(response.status).toBe(200)
    const body = await response.json() as any
    expect(body.event.municipality).toBe('杉並区')
    expect(body.event.venue).toMatchObject({ name: '蜃気楼珈琲', address: '東京都杉並区久我山5丁目24-35' })
    expect(body.event.route).toMatchObject({
      title: '久我山〜井の頭公園 フォトウォーク',
      distanceKm: 8,
      walkingMinutes: 113,
      embedUrl: 'https://www.google.com/maps/d/embed?mid=1bJGnWsWiSoMItUNc_9mcxbu91prKOnE&ehbc=2E312F',
    })
    expect(body.event.routePlaceholder).toBeUndefined()
    expect(body.event.activityMode).toBeUndefined()
    expect(body.event.colorTarget).toBeUndefined()
    expect(body.event.colorAssignments).toBeUndefined()
    expect(body.event.canSelectActivity).toBeUndefined()
    expect((await request('/api/events/event-route/activity', { method: 'POST', headers: { Cookie: cookie } })).status).toBe(404)
  })

  it('rejects the sixth reservation at both API and DB levels', async () => {
    const cookie = await session('user-hiyori')
    for (const userId of ['user-aoi', 'user-ren', 'user-kai', 'user-yui', 'user-outlier']) {
      await env.DB.prepare("INSERT OR IGNORE INTO reservations (id,event_id,user_id,status,reserved_at) VALUES (?,?,?,'tentative',?)")
        .bind(`upcoming-${userId}`, 'event-upcoming', userId, Date.now())
        .run()
    }
    const response = await request('/api/events/event-upcoming/reservation', { method: 'POST', headers: { Cookie: cookie } })
    expect(response.status).toBe(409)
    await expect(
      env.DB.prepare("INSERT INTO reservations (id,event_id,user_id,status,reserved_at) VALUES (?,?,?,'tentative',?)")
        .bind('sixth', 'event-upcoming', 'user-hiyori', Date.now())
        .run(),
    ).rejects.toThrow(/event_full/)
  })

  it('runs matching idempotently and leaves the isolated decade unmatched', async () => {
    const afterCutoff = Date.parse('2030-06-04T16:00:00+09:00')
    await request('/api/test/time', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ now: afterCutoff }) })
    expect((await request('/api/test/jobs', { method: 'POST' })).status).toBe(200)
    expect((await request('/api/test/jobs', { method: 'POST' })).status).toBe(200)
    const rows = await env.DB.prepare("SELECT user_id,status FROM reservations WHERE event_id='event-match' ORDER BY user_id").all<any>()
    expect(rows.results.filter((row: any) => row.status === 'matched')).toHaveLength(4)
    expect(rows.results.find((row: any) => row.user_id === 'user-outlier')?.status).toBe('unmatched')
    const notifications = await env.DB.prepare("SELECT COUNT(*) count FROM notifications WHERE id LIKE 'match:event-match:%'").first<{ count: number }>()
    expect(notifications?.count).toBe(5)
  })

  it('cancels when an absence leaves two participants', async () => {
    const cookie = await session('user-hiyori')
    const response = await request('/api/events/event-cancel-risk/board', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'absent' }),
    })
    expect(response.status).toBe(201)
    expect((await env.DB.prepare("SELECT status FROM events WHERE id='event-cancel-risk'").first<{ status: string }>())?.status).toBe('cancelled')
    expect((await env.DB.prepare("SELECT COUNT(*) count FROM reservations WHERE event_id='event-cancel-risk' AND status='unmatched'").first<{ count: number }>())?.count).toBe(3)
  })

  it('protects R2 media from non-members and other owners', async () => {
    const ownerCookie = await session('user-hiyori')
    const upload = await request('/api/events/event-past/album', { method: 'POST', headers: { Cookie: ownerCookie }, body: jpegPhotoForm() })
    expect(upload.status).toBe(201)
    const { id } = await upload.json() as { id: string }
    const outsiderCookie = await session('user-outlier')
    expect((await request(`/api/media/${id}`, { headers: { Cookie: outsiderCookie } })).status).toBe(404)
    const memberCookie = await session('user-aoi')
    expect((await request(`/api/media/${id}`, { headers: { Cookie: memberCookie } })).status).toBe(200)
    const download = await request(`/api/media/${id}?download=1`, { headers: { Cookie: memberCookie } })
    expect(download.status).toBe(200)
    expect(download.headers.get('content-type')).toBe('image/jpeg')
    expect(download.headers.get('content-disposition')).toBe(`attachment; filename="koselig-${id}.jpg"`)
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(jpeg)
    expect((await request(`/api/photos/${id}`, { method: 'DELETE', headers: { Cookie: memberCookie } })).status).toBe(403)
  })

  it('rejects the eleventh album photo and invalidates a deleted account session', async () => {
    const cookie = await session('user-hiyori')
    for (let index = 0; index < 10; index += 1) {
      expect((await request('/api/events/event-past/album', { method: 'POST', headers: { Cookie: cookie }, body: photoForm() })).status).toBe(201)
    }
    expect((await request('/api/events/event-past/album', { method: 'POST', headers: { Cookie: cookie }, body: photoForm() })).status).toBe(409)
    expect((await request('/api/me', { method: 'DELETE', headers: { Cookie: cookie } })).status).toBe(200)
    expect((await request('/api/notifications', { headers: { Cookie: cookie } })).status).toBe(401)
  })
})
