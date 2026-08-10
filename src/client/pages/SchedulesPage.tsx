import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api'
import { formatDatePart, formatDateTime, reservationLabel } from '../utils'

interface Schedule {
  id: string
  startsAt: number
  endsAt: number
  cutoffAt: number
  municipality: string
  status: string
  reservedCount: number
  reservationStatus: string | null
}

export function SchedulesPage() {
  const queryClient = useQueryClient()
  const schedules = useQuery({ queryKey: ['events'], queryFn: () => api<{ events: Schedule[]; now: number }>('/api/events') })
  const reserve = useMutation({
    mutationFn: (eventId: string) => api(`/api/events/${eventId}/reservation`, { method: 'POST', body: '{}' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['events'] }),
  })
  const error = reserve.error
  return (
    <section>
      <header className="page-heading"><p className="eyebrow">UPCOMING WALKS</p><h1>次どこ行こう</h1><p>4週間先までの水曜日と日曜日。コースは予約確定者のみにお知らせ。</p></header>
      {error && <p className="error-banner" role="alert">{error.message}</p>}
      {schedules.isPending && <div className="loader" aria-label="日程を読み込み中" />}
      <div className="card-list">
        {schedules.data?.events.map((event) => {
          const closed = schedules.data.now >= event.cutoffAt || event.status === 'cancelled'
          return (
            <article className="schedule-card" key={event.id} data-event-id={event.id}>
              <div className="date-block"><b>{formatDatePart(event.startsAt, { day: 'numeric' }).replace('日', '')}</b><span>{formatDatePart(event.startsAt, { month: 'long' })}</span></div>
              <div className="schedule-main">
                <div className="schedule-title"><h2>東京都 {event.municipality}</h2>{event.reservationStatus && <span className={`status ${event.reservationStatus}`}>{reservationLabel[event.reservationStatus]}</span>}</div>
                <p className="meta"><span>15:00–17:30</span></p>
                <div className="capacity"><progress max="5" value={event.reservedCount} aria-label={`仮予約${event.reservedCount}名、定員5名`} /><b>{event.reservedCount}/5</b></div>
                <p className="deadline">受付締切 {formatDateTime(event.cutoffAt)}</p>
                {!event.reservationStatus && <button className="button primary small" onClick={() => reserve.mutate(event.id)} disabled={closed || event.reservedCount >= 5 || reserve.isPending}>{closed ? '受付終了' : event.reservedCount >= 5 ? '満席' : '仮予約する'}</button>}
              </div>
            </article>
          )
        })}
      </div>
      {schedules.data?.events.length === 0 && <div className="empty-state"><h2>今は受付中の日程がありません</h2><p>次の日程が追加されるまで、少しお待ちください。</p></div>}
    </section>
  )
}
