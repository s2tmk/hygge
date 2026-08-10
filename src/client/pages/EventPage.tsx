import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, jsonBody } from '../api'
import { PhotoUploadControl } from '../components/PhotoUploadControl'
import { RouteMap } from '../components/RouteMap'
import { preparePhoto } from '../photo'
import { experienceLabel, formatDate, formatDateTime, styleLabel } from '../utils'

const boardLabels: Record<string, string> = { checkin: '到着しました', late: '遅刻します', absent: '欠席します' }

export function EventPage() {
  const { eventId = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [marker, setMarker] = useState<File | null>(null)
  const [reportTarget, setReportTarget] = useState<{ id: string; nickname: string } | null>(null)
  const [reportReason, setReportReason] = useState('')
  const [confirmAbsent, setConfirmAbsent] = useState(false)
  const [endedLocally, setEndedLocally] = useState(false)
  const query = useQuery({ queryKey: ['event', eventId], queryFn: () => api<any>(`/api/events/${eventId}`) })
  const serverEnded = Boolean(query.data?.event?.ended)
  const serverEndsAt = query.data?.event?.endsAt as number | undefined
  const serverNow = query.data?.now as number | undefined
  useEffect(() => {
    setEndedLocally(serverEnded)
    if (serverEnded || serverEndsAt === undefined || serverNow === undefined) return
    const delay = Math.max(0, serverEndsAt - serverNow)
    const timer = window.setTimeout(() => setEndedLocally(true), Math.min(delay, 2_147_000_000))
    return () => window.clearTimeout(timer)
  }, [serverEnded, serverEndsAt, serverNow])
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['event', eventId] }),
      queryClient.invalidateQueries({ queryKey: ['reservations'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    ])
  }
  const checkin = useMutation({
    mutationFn: async () => {
      if (!marker) throw new Error('目印写真を選択してください')
      const prepared = await preparePhoto(marker, 'marker')
      const body = new FormData(); body.set('photo', prepared)
      return api(`/api/events/${eventId}/checkin`, { method: 'POST', body })
    },
    onSuccess: () => { setMarker(null); void refresh() },
  })
  const board = useMutation({
    mutationFn: (kind: 'late' | 'absent') => api(`/api/events/${eventId}/board`, { method: 'POST', ...jsonBody({ kind }) }),
    onSuccess: (data: any) => {
      setConfirmAbsent(false)
      if (data.cancelled) navigate('/reservations')
      else void refresh()
    },
  })
  const report = useMutation({
    mutationFn: () => api('/api/reports', { method: 'POST', ...jsonBody({ eventId, targetUserId: reportTarget?.id, reason: reportReason }) }),
    onSuccess: () => { setReportTarget(null); setReportReason('') },
  })
  const cancel = useMutation({
    mutationFn: () => api(`/api/operator/events/${eventId}/cancel`, { method: 'POST', body: '{}' }),
    onSuccess: refresh,
  })

  if (query.isPending) return <div className="loader" aria-label="当日の案内を読み込み中" />
  if (query.isError) return <p className="error-banner">{query.error.message}</p>
  const { event, viewer, now } = query.data
  const mutationError = checkin.error ?? board.error ?? cancel.error

  function submitReport(eventObject: FormEvent) {
    eventObject.preventDefault()
    report.mutate()
  }

  return (
    <section>
      <header className="event-hero">
        <p className="eyebrow">PHOTO WALK DAY</p>
        <h1>{formatDate(event.startsAt)}</h1>
        <p><span>15:00–17:30</span><span>東京都 {event.municipality}</span></p>
        {event.status === 'cancelled' && <div className="cancelled-banner"><b>開催中止</b><span>安心して参加できる人数を確保できなくなったため中止しました。</span></div>}
        {endedLocally && <div className="end-banner"><b>フォトウォーク終了です</b><span>写真を見せ合ったり食事を続けても、そのまま帰宅しても大丈夫です。</span></div>}
      </header>

      {mutationError && <p className="error-banner" role="alert">{mutationError.message}</p>}

      <div className="event-grid">
        <article className="panel venue-panel">
          <p className="section-kicker">MEETING POINT & ROUTE</p>
          <h2>集合場所とコース</h2>
          <h3>{event.venue.name}</h3>
          <p>{event.venue.address}</p>
          <div className="route-overview">
            <h3>{event.route.title}</h3>
            <p>{event.route.description}</p>
            <ol className="route-stops" aria-label="コースの経由地">
              {event.route.stops.map((stop: string, index: number) => <li key={`${index}-${stop}`}>{stop}</li>)}
            </ol>
          </div>
          <RouteMap route={event.route} />
        </article>

        <article className="panel"><p className="section-kicker">TOGETHER</p><h2>一緒に歩く人</h2><div className="people-list">{event.participants.map((person: any) => <div className={`person-row ${person.absent ? 'absent' : ''}`} key={person.id}><div className="avatar">{person.nickname.slice(0, 1)}</div><div><b>{person.nickname}{person.id === viewer.id && '（あなた）'}</b><span>{experienceLabel[person.photoExperience]} · {person.photoStyles.map((style: string) => styleLabel[style]).join(' / ')}</span>{person.absent && <em>欠席</em>}</div>{person.id !== viewer.id && <button className="text-button" onClick={() => setReportTarget({ id: person.id, nickname: person.nickname })}>通報</button>}</div>)}</div></article>

        {event.boardAvailable && <article className="panel"><p className="section-kicker">CHECK IN</p><h2>到着・連絡</h2><p>到着したら、服や持ち物が分かる目印写真を追加してください。JPEG / PNG / WebPを長辺1600px以下へ自動調整します。</p><div className="checkin-actions"><PhotoUploadControl className="checkin-upload" file={marker} inputLabel="目印写真" selectLabel="チェックイン" previewAlt="選択した目印写真のプレビュー" confirmLabel="この写真でチェックイン" pendingLabel="写真を準備中…" pending={checkin.isPending} onSelect={(file) => { checkin.reset(); setMarker(file) }} onConfirm={() => checkin.mutate()} /><div className="board-actions"><button className="button secondary small" onClick={() => board.mutate('late')} disabled={board.isPending}>遅刻を知らせる</button><button className="button danger-ghost small" onClick={() => { board.reset(); setConfirmAbsent(true) }} disabled={board.isPending}>欠席を知らせる</button></div></div><div className="board-list">{event.board.map((post: any) => <div className="board-post" key={post.id}>{post.markerUrl ? <img src={post.markerUrl} alt={`${post.nickname}さんの目印`} /> : <span className="board-dot" />}<div><b>{post.nickname}</b><p>{boardLabels[post.kind]}</p><small>{formatDateTime(post.createdAt)}</small></div></div>)}{event.board.length === 0 && <p className="empty-inline">連絡はまだありません。</p>}</div></article>}

        {now >= event.startsAt && <article className="panel album-callout"><div><p className="section-kicker">SHARED ALBUM</p><h2>今日の写真を共有</h2><p>一人10枚まで。終了から28日間だけ保存されます。</p></div><Link className="button primary small" to={`/events/${eventId}/album`}>アルバムを開く</Link></article>}

        {viewer.isOperator && <article className="panel operator-panel"><p className="section-kicker">OPERATOR</p><h2>運営操作</h2><div className="operator-status-grid">{['tentative', 'matched', 'unmatched'].map((status) => <div key={status}><b>{status === 'tentative' ? '仮予約者' : status === 'matched' ? '予約成立者' : '予約不成立者'}</b>{query.data.operatorReservations.filter((item: any) => item.status === status).map((item: any) => <span key={item.userId}>{item.nickname}{item.absent ? '（欠席）' : ''}</span>)}{query.data.operatorReservations.filter((item: any) => item.status === status).length === 0 && <small>該当なし</small>}</div>)}</div><p>この日程を中止すると、対象者を予約不成立へ変更して通知します。</p><button className="button danger small" disabled={event.status === 'cancelled' || cancel.isPending} onClick={() => cancel.mutate()}>日程を中止する</button></article>}
      </div>

      {confirmAbsent && <div className="modal-backdrop" role="presentation"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="confirm-absence-title"><button type="button" className="modal-close" aria-label="欠席確認を閉じる" onClick={() => setConfirmAbsent(false)} disabled={board.isPending}>×</button><p className="eyebrow">CONFIRM</p><h2 id="confirm-absence-title">欠席を知らせますか？</h2><p>欠席を知らせると参加人数が再計算され、3名未満になる場合は開催中止になります。この操作は取り消せません。</p>{board.isError && <p className="error-banner" role="alert">{board.error.message}</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={() => setConfirmAbsent(false)} disabled={board.isPending}>戻る</button><button type="button" className="button danger" onClick={() => board.mutate('absent')} disabled={board.isPending}>{board.isPending ? '送信中…' : '欠席を確定する'}</button></div></div></div>}
      {reportTarget && <div className="modal-backdrop" role="presentation"><form className="modal" role="dialog" aria-modal="true" aria-labelledby="report-title" onSubmit={submitReport}><button type="button" className="modal-close" aria-label="閉じる" onClick={() => setReportTarget(null)}>×</button><p className="eyebrow">PRIVATE REPORT</p><h2 id="report-title">{reportTarget.nickname}さんを通報</h2><p>内容は運営だけが確認します。他の参加者には表示されません。</p><label className="field"><span>通報理由</span><textarea value={reportReason} onChange={(e) => setReportReason(e.target.value)} maxLength={1000} required rows={5} /></label>{report.isError && <p className="error-banner">{report.error.message}</p>}{report.isSuccess && <p className="success-banner">運営へ通報しました。</p>}<button className="button danger" disabled={!reportReason.trim() || report.isPending}>運営へ送信する</button></form></div>}
    </section>
  )
}
