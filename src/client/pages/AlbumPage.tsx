import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FormEvent, useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, jsonBody } from '../api'
import { PhotoUploadControl } from '../components/PhotoUploadControl'
import { preparePhoto } from '../photo'
import { formatDate, formatDateTime } from '../utils'

export function AlbumPage() {
  const { eventId = '' } = useParams()
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [selected, setSelected] = useState<any>(null)
  const [reportPhoto, setReportPhoto] = useState<any>(null)
  const [reason, setReason] = useState('')
  const query = useQuery({ queryKey: ['album', eventId], queryFn: () => api<any>(`/api/events/${eventId}/album`) })
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['album', eventId] }),
    queryClient.invalidateQueries({ queryKey: ['albums'] }),
  ])
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('写真を選択してください')
      const prepared = await preparePhoto(file, 'album')
      const body = new FormData(); body.set('photo', prepared)
      return api(`/api/events/${eventId}/album`, { method: 'POST', body })
    },
    onSuccess: () => { setFile(null); void refresh() },
  })
  const remove = useMutation({
    mutationFn: (photoId: string) => api(`/api/photos/${photoId}`, { method: 'DELETE' }),
    onSuccess: () => { setSelected(null); void refresh() },
  })
  const report = useMutation({
    mutationFn: () => api('/api/reports', { method: 'POST', ...jsonBody({ eventId, mediaId: reportPhoto?.id, reason }) }),
    onSuccess: () => { setReportPhoto(null); setReason('') },
  })

  if (query.isPending) return <div className="loader" aria-label="アルバムを読み込み中" />
  if (query.isError) return <p className="error-banner">{query.error.message}</p>
  const atLimit = query.data.ownCount >= query.data.limit

  function submitReport(event: FormEvent) { event.preventDefault(); report.mutate() }
  return (
    <section>
      <header className="page-heading album-heading"><p className="eyebrow">SHARED ALBUM</p><h1>{formatDate(Date.parse(`${query.data.event.date}T17:30:00+09:00`))}</h1><p>東京都 {query.data.event.municipality} · {query.data.photos.length}枚</p><span className="retention-note">保存期限 {formatDateTime(query.data.event.deleteAt)}</span></header>
      <div className="panel upload-panel"><div><h2>写真を追加</h2><p>あなたの写真 {query.data.ownCount}/{query.data.limit}枚 · JPEG / PNG / WebP · 長辺2400px以下へ自動調整</p></div><PhotoUploadControl className="album-upload" file={file} inputLabel="アルバム写真" selectLabel={atLimit ? '10枚に達しました' : '写真を追加'} previewAlt="選択したアルバム写真のプレビュー" confirmLabel="この写真を追加" pendingLabel="写真を準備中…" pending={upload.isPending} disabled={atLimit} onSelect={(nextFile) => { upload.reset(); setFile(nextFile) }} onConfirm={() => upload.mutate()} />{upload.isError && <p className="error-banner" role="alert">{upload.error.message}</p>}</div>
      <div className="photo-grid">{query.data.photos.map((photo: any) => <article className="photo-card" key={photo.id}><button className="photo-open" aria-label={`${photo.ownerNickname}さんの写真を拡大`} onClick={() => setSelected(photo)}><img src={photo.url} alt={`${photo.ownerNickname}さんが投稿した写真`} loading="lazy" /></button><div><span>{photo.ownerNickname}</span><button className="text-button" onClick={() => setReportPhoto(photo)}>通報</button></div></article>)}</div>
      {query.data.photos.length === 0 && <div className="empty-state"><h2>最初の1枚を追加しよう</h2><p>今日見つけた景色を、歩いたメンバーだけで共有できます。</p></div>}
      {selected && <div className="modal-backdrop"><div className="photo-modal" role="dialog" aria-modal="true" aria-label="写真の拡大表示"><button className="modal-close" aria-label="閉じる" onClick={() => setSelected(null)}>×</button><img src={selected.url} alt={`${selected.ownerNickname}さんが投稿した写真`} /><div><b>{selected.ownerNickname}</b><span>{formatDateTime(selected.createdAt)}</span></div><div className="modal-actions"><a className="button secondary small" href={selected.downloadUrl} download>ダウンロード</a>{selected.canDelete && <button className="button danger-ghost small" onClick={() => remove.mutate(selected.id)} disabled={remove.isPending}>削除する</button>}</div>{remove.isError && <p className="error-banner">{remove.error.message}</p>}</div></div>}
      {reportPhoto && <div className="modal-backdrop"><form className="modal" role="dialog" aria-modal="true" aria-labelledby="photo-report-title" onSubmit={submitReport}><button type="button" className="modal-close" aria-label="閉じる" onClick={() => setReportPhoto(null)}>×</button><p className="eyebrow">PRIVATE REPORT</p><h2 id="photo-report-title">写真を通報</h2><p>内容は運営だけが確認します。</p><label className="field"><span>通報理由</span><textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={5} required /></label>{report.isError && <p className="error-banner">{report.error.message}</p>}<button className="button danger" disabled={!reason.trim() || report.isPending}>運営へ送信する</button></form></div>}
    </section>
  )
}
