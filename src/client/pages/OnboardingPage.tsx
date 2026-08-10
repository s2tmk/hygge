import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api, jsonBody } from '../api'
import { ProfileForm } from '../components/ProfileForm'
import type { ProfileInput } from '../../shared/types'

export function OnboardingPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (profile: ProfileInput) => api('/api/profile', {
      method: 'POST',
      ...jsonBody(profile),
    }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      navigate('/schedules')
    },
  })

  return (
    <main className="onboarding-page">
      <header className="onboarding-header">
        <div><p className="eyebrow">WELCOME TO KOSELIG</p><h1>まず、あなたのことを<br />少し教えてください。</h1></div>
      </header>
      <ProfileForm className="stack-form" submitLabel="この内容で登録する" pendingLabel="登録しています…" pending={save.isPending} error={save.error} onChange={() => save.reset()} onSubmit={(profile) => save.mutate(profile)} finePrint="入力した情報は、一緒に歩く参加グループの編成と紹介に使われます。" />
    </main>
  )
}
