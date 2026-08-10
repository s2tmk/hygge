import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { formatDate, formatDateTime } from '../utils'

export function AlbumsPage() {
  const query = useQuery({ queryKey: ['albums'], queryFn: () => api<{ albums: any[] }>('/api/albums') })
  return (
    <section>
      <header className="page-heading"><p className="eyebrow">MEMORIES</p><h1>ひと月の記録</h1><p>写真は開催終了から28日間だけ保存され、その後自動で削除されます。</p></header>
      <div className="album-list">{query.data?.albums.map((album) => <Link className="album-card" data-event-id={album.eventId} to={`/events/${album.eventId}/album`} key={album.eventId}><div className="album-cover"><span>{album.photoCount} photos</span></div><div><h2>{formatDate(album.endsAt)}</h2><p>東京都 {album.municipality}</p><small>{formatDateTime(album.deleteAt)}まで</small></div><b aria-hidden>→</b></Link>)}</div>
      {query.data?.albums.length === 0 && <div className="empty-state"><h2>アルバムはまだありません</h2><p>参加したフォトウォークが終わると、ここに表示されます。</p></div>}
    </section>
  )
}
