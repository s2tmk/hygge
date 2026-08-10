import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { formatDate, reservationLabel } from '../utils'

export function ReservationsPage() {
  const queryClient = useQueryClient()
  const [cancelTarget, setCancelTarget] = useState<{ eventId: string; startsAt: number; municipality: string } | null>(null)
  const query = useQuery({ queryKey: ['reservations'], queryFn: () => api<{ reservations: any[] }>('/api/reservations') })
  const cancel = useMutation({
    mutationFn: (eventId: string) => api(`/api/events/${eventId}/reservation`, { method: 'DELETE' }),
    onSuccess: async () => {
      setCancelTarget(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['reservations'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
      ])
    },
  })
  return (
    <section>
      <header className="page-heading"><p className="eyebrow">MY WALKS</p><h1>これからの予約</h1><p>開催日時を過ぎると、この一覧からアルバムへ移ります。</p></header>
      {cancel.isError && <p className="error-banner" role="alert">{cancel.error.message}</p>}
      <div className="card-list">
        {query.data?.reservations.map((reservation) => (
          <article className="reservation-card" key={reservation.id} data-event-id={reservation.eventId}>
            <div><span className={`status ${reservation.status}`}>{reservationLabel[reservation.status]}</span><h2>{formatDate(reservation.startsAt)}</h2><p className="meta"><span>15:00–17:30</span><span>東京都 {reservation.municipality}</span></p></div>
            {reservation.status === 'matched' && reservation.eventStatus !== 'cancelled' && <Link className="button primary small" to={`/events/${reservation.eventId}`}>当日の案内を見る</Link>}
            {reservation.status === 'tentative' && <div className="reservation-actions"><p className="soft-note">締切後に参加可否をお知らせします。</p><button className="button secondary small" onClick={() => { cancel.reset(); setCancelTarget({ eventId: reservation.eventId, startsAt: reservation.startsAt, municipality: reservation.municipality }) }} disabled={cancel.isPending}>仮予約をキャンセル</button></div>}
            {(reservation.status === 'unmatched' || reservation.eventStatus === 'cancelled') && <p className="soft-note">今回は開催されません。別の日程を選べます。</p>}
          </article>
        ))}
      </div>
      {query.data?.reservations.length === 0 && <div className="empty-state"><h2>予約はまだありません</h2><p>気になる日程を仮予約してみましょう。</p><Link className="button primary small" to="/schedules">日程を見る</Link></div>}
      {cancelTarget && <div className="modal-backdrop" role="presentation"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="cancel-reservation-title"><button type="button" className="modal-close" aria-label="キャンセル確認を閉じる" onClick={() => setCancelTarget(null)} disabled={cancel.isPending}>×</button><p className="eyebrow">CONFIRM</p><h2 id="cancel-reservation-title">仮予約をキャンセルしますか？</h2><p>{formatDate(cancelTarget.startsAt)}・東京都 {cancelTarget.municipality}の仮予約を取り消します。</p>{cancel.isError && <p className="error-banner" role="alert">{cancel.error.message}</p>}<div className="modal-actions"><button type="button" className="button secondary" onClick={() => setCancelTarget(null)} disabled={cancel.isPending}>戻る</button><button type="button" className="button danger" onClick={() => cancel.mutate(cancelTarget.eventId)} disabled={cancel.isPending}>{cancel.isPending ? 'キャンセル中…' : '仮予約をキャンセルする'}</button></div></div></div>}
    </section>
  )
}
