import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ProfileInput } from '../../shared/types'
import { api, jsonBody } from '../api'
import type { CurrentUser } from '../app/App'
import { ProfileForm } from '../components/ProfileForm'
import { formatDateTime } from '../utils'

function decodeVapidKey(value: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const binary = atob((value + padding).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (character) => character.charCodeAt(0))
}

function profileFromUser(user: CurrentUser): ProfileInput | null {
  if (!user.nickname || !user.photoExperience || user.photoStyles.length === 0 || !user.gender || !user.birthDecade) return null
  return {
    nickname: user.nickname,
    photoExperience: user.photoExperience,
    photoStyles: user.photoStyles,
    gender: user.gender,
    prefersSameGender: user.prefersSameGender,
    birthDecade: user.birthDecade,
  }
}

function ProfileSettings({ user }: { user: CurrentUser }) {
  const queryClient = useQueryClient()
  const profile = profileFromUser(user)
  const save = useMutation({
    mutationFn: (nextProfile: ProfileInput) => api<{ user: CurrentUser }>('/api/profile', {
      method: 'POST',
      ...jsonBody(nextProfile),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
    },
  })

  return (
    <article className="panel profile-settings">
      <h2>プロフィール</h2>
      <p>表示名や、参加グループの編成に使う情報を変更できます。</p>
      {profile ? <ProfileForm initialValue={profile} className="profile-form" submitLabel="変更を保存する" pendingLabel="保存しています…" pending={save.isPending} error={save.error} successMessage={save.isSuccess ? 'プロフィールを更新しました。' : undefined} birthDecadeReadOnly onChange={() => save.reset()} onSubmit={(nextProfile) => save.mutate(nextProfile)} /> : <p className="error-banner" role="alert">プロフィール情報を読み込めませんでした。</p>}
    </article>
  )
}

function OperatorReports() {
  const queryClient = useQueryClient()
  const [userId, setUserId] = useState('user-hiyori')
  const [message, setMessage] = useState('')
  const [noticeStatus, setNoticeStatus] = useState('')
  const reports = useQuery({ queryKey: ['operator-reports'], queryFn: () => api<any>('/api/operator/reports') })
  const resolve = useMutation({ mutationFn: (id: string) => api(`/api/operator/reports/${id}/resolve`, { method: 'POST', body: '{}' }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['operator-reports'] }) })
  const removeUser = useMutation({ mutationFn: (id: string) => api(`/api/operator/users/${id}`, { method: 'DELETE' }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['operator-reports'] }) })
  const removePhoto = useMutation({ mutationFn: (id: string) => api(`/api/operator/photos/${id}`, { method: 'DELETE' }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['operator-reports'] }) })
  const notice = useMutation({ mutationFn: () => api('/api/operator/notifications', { method: 'POST', body: JSON.stringify({ userId, message }) }), onSuccess: () => { setMessage(''); setNoticeStatus('通知を送信しました。') } })
  return <article className="panel operator-reports"><p className="section-kicker">OPERATOR</p><h2>運営通知</h2><div className="operator-notice"><label className="field"><span>ユーザーID</span><input value={userId} onChange={(event) => setUserId(event.target.value)} /></label><label className="field"><span>通知本文</span><input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={500} /></label><button className="button secondary small" disabled={!userId || !message.trim() || notice.isPending} onClick={() => notice.mutate()}>通知を送る</button></div>{noticeStatus && <p className="success-banner">{noticeStatus}</p>}<h2 className="operator-subheading">未対応の通報</h2>{reports.data?.reports.map((report: any) => <div className="report-row" key={report.id}><div><b>{report.targetNickname ? `${report.targetNickname}さん` : '写真'}への通報</b><span>通報者: {report.reporterNickname} · {formatDateTime(report.createdAt)}</span><p>{report.reason}</p></div><div className="report-actions">{report.targetUserId && <button className="button danger-ghost small" onClick={() => removeUser.mutate(report.targetUserId)}>ユーザーを削除</button>}{report.mediaId && <button className="button danger-ghost small" onClick={() => removePhoto.mutate(report.mediaId)}>写真を削除</button>}<button className="button secondary small" onClick={() => resolve.mutate(report.id)}>対応済みにする</button></div></div>)}{reports.data?.reports.length === 0 && <p className="empty-inline">未対応の通報はありません。</p>}</article>
}

export function SettingsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ user: CurrentUser }>('/api/me') })
  const [confirmation, setConfirmation] = useState('')
  const [pushMessage, setPushMessage] = useState('')
  const push = useMutation({
    mutationFn: async () => {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('このブラウザはPush通知に対応していません。')
      const config = await api<{ enabled: boolean; publicKey: string | null }>('/api/push-config')
      if (!config.enabled || !config.publicKey) return { enabled: false, reason: 'PoC初回版ではVAPID鍵を設定していません' }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') throw new Error('ブラウザで通知が許可されませんでした。')
      const registration = await navigator.serviceWorker.ready
      const existing = await registration.pushManager.getSubscription()
      const subscription = existing ?? await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(config.publicKey),
      })
      return api<{ enabled: boolean; reason?: string }>('/api/push-subscriptions', {
        method: 'POST',
        body: JSON.stringify(subscription.toJSON()),
      })
    },
    onSuccess: (data) => setPushMessage(data.enabled ? 'Push通知を有効にしました。' : data.reason ?? 'Pushは利用できません。'),
    onError: (error) => setPushMessage(error.message),
  })
  const logout = useMutation({ mutationFn: () => api('/api/logout', { method: 'POST', body: '{}' }), onSuccess: async () => { await queryClient.clear(); navigate('/login') } })
  const remove = useMutation({ mutationFn: () => api('/api/me', { method: 'DELETE' }), onSuccess: async () => { await queryClient.clear(); navigate('/login') } })
  return (
    <section>
      <header className="page-heading"><p className="eyebrow">SETTINGS</p><h1>設定</h1><p>プロフィール、通知、アカウントを管理します。</p></header>
      <div className="settings-list">
        {me.data?.user && <ProfileSettings user={me.data.user} />}
        {me.isError && <p className="error-banner" role="alert">プロフィール情報を読み込めませんでした。</p>}
        <article className="panel"><h2>Push通知</h2><p>新しいお知らせが届いたことだけを端末へ通知します。詳しい内容は通知ボックスで確認します。</p><button className="button secondary small" onClick={() => push.mutate()} disabled={push.isPending}>Push通知を設定する</button>{pushMessage && <p className="soft-note" role="status">{pushMessage}</p>}</article>
        <article className="panel"><h2>ログアウト</h2><p>この端末のセッションを終了します。</p><button className="button secondary small" onClick={() => logout.mutate()}>ログアウト</button></article>
        {me.data?.user?.isOperator && <OperatorReports />}
        <article className="panel danger-zone"><p className="section-kicker">DANGER ZONE</p><h2>登録抹消</h2><p>プロフィールとログイン情報を削除します。共有済み写真は既定の28日後まで維持されます。仮予約はキャンセル、成立済み予約は欠席扱いになります。</p><label className="field"><span>確認のため「Koselig」と入力</span><input value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label><button className="button danger small" disabled={confirmation !== 'Koselig' || remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? '削除しています…' : 'Koseligの登録を抹消する'}</button>{remove.isError && <p className="error-banner">{remove.error.message}</p>}</article>
      </div>
    </section>
  )
}
