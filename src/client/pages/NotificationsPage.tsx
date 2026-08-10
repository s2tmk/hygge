import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { formatDateTime } from '../utils'

export function NotificationsPage() {
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: ['notifications'], queryFn: () => api<any>('/api/notifications') })
  const mark = useMutation({
    mutationFn: (id: string) => api(`/api/notifications/${id}/read`, { method: 'POST', body: '{}' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })
  const all = useMutation({
    mutationFn: () => api('/api/notifications/read-all', { method: 'POST', body: '{}' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  })
  return (
    <section>
      <header className="page-heading heading-row"><div><p className="eyebrow">NOTIFICATIONS</p><h1>お知らせ</h1><p>大切な案内は、Pushを許可していなくてもここで確認できます。</p></div>{(query.data?.unreadCount ?? 0) > 0 && <button className="text-button" onClick={() => all.mutate()}>すべて既読にする</button>}</header>
      <div className="notification-list">{query.data?.notifications.map((notification: any) => <article className={`notification-card ${notification.readAt ? '' : 'unread'}`} key={notification.id} onClick={() => !notification.readAt && mark.mutate(notification.id)}><span className="notification-dot" /><div><small>{formatDateTime(notification.createdAt)}</small><h2>{notification.title}</h2><p>{notification.message}</p>{notification.eventId && <Link to={`/events/${notification.eventId}`}>関連する日程を見る →</Link>}</div>{!notification.readAt && <b>NEW</b>}</article>)}</div>
      {query.data?.notifications.length === 0 && <div className="empty-state"><h2>お知らせはありません</h2><p>参加可否や当日の連絡がここに届きます。</p></div>}
    </section>
  )
}
