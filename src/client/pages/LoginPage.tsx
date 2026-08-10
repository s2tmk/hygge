import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'

export function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const login = useMutation({
    mutationFn: () => api('/api/demo/login', { method: 'POST', body: '{}' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['me'] })
      navigate('/onboarding')
    },
  })
  return (
    <main className="auth-page">
      <section className="login-card">
        <p className="eyebrow">PHOTO WALK, TOGETHER</p>
        <h1>Koselig</h1>
        <p className="lead">同じ時間を歩き、<br />違う景色を写す。</p>
        <div className="login-visual" aria-hidden>
          <span>15:00</span><div /><b>PHOTO WALK</b><div /><span>17:30</span>
        </div>
        {login.isError && <p className="error-banner">{login.error.message}</p>}
        <button className="button google-button" onClick={() => login.mutate()} disabled={login.isPending}>
          <span className="google-g">G</span>{login.isPending ? '移動しています…' : 'Googleでログイン'}
        </button>
        <p className="fine-print">初回PoCではGoogle認証を省略し、そのまま登録画面へ進みます。</p>
      </section>
    </main>
  )
}
