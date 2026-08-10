import { useQuery } from '@tanstack/react-query'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { api } from '../api'
import { AlbumPage } from '../pages/AlbumPage'
import { AlbumsPage } from '../pages/AlbumsPage'
import { EventPage } from '../pages/EventPage'
import { LoginPage } from '../pages/LoginPage'
import { NotificationsPage } from '../pages/NotificationsPage'
import { OnboardingPage } from '../pages/OnboardingPage'
import { ReservationsPage } from '../pages/ReservationsPage'
import { SchedulesPage } from '../pages/SchedulesPage'
import { SettingsPage } from '../pages/SettingsPage'
import { AppShell } from './AppShell'
import type { BirthDecade, Gender, PhotoExperience, PhotoStyle } from '../../shared/types'

export interface CurrentUser {
  id: string
  nickname: string | null
  photoExperience: PhotoExperience | null
  photoStyles: PhotoStyle[]
  gender: Gender | null
  prefersSameGender: boolean
  birthDecade: BirthDecade | null
  profileCompleted: boolean
  isOperator: boolean
}

export function App() {
  const location = useLocation()
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<{ user: CurrentUser | null }>('/api/me') })

  if (me.isPending) return <main className="center-screen"><div className="loader" aria-label="読み込み中" /></main>
  if (me.isError) return <main className="center-screen"><p className="error-banner">アプリを読み込めませんでした。ローカルDBのmigrationを確認してください。</p></main>

  const user = me.data.user
  if (!user && location.pathname !== '/login') return <Navigate to="/login" replace />
  if (user && !user.profileCompleted && location.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />
  if (user?.profileCompleted && ['/login', '/onboarding', '/'].includes(location.pathname)) return <Navigate to="/schedules" replace />

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      {user?.profileCompleted && (
        <Route element={<AppShell user={user} />}>
          <Route path="/schedules" element={<SchedulesPage />} />
          <Route path="/reservations" element={<ReservationsPage />} />
          <Route path="/events/:eventId" element={<EventPage />} />
          <Route path="/albums" element={<AlbumsPage />} />
          <Route path="/events/:eventId/album" element={<AlbumPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      )}
      <Route path="*" element={<Navigate to={user?.profileCompleted ? '/schedules' : '/login'} replace />} />
    </Routes>
  )
}
