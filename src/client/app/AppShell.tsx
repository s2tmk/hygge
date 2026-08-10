import { useQuery } from '@tanstack/react-query'
import { NavLink, Outlet } from 'react-router-dom'
import { api } from '../api'
import type { CurrentUser } from './App'

type NavIconName = 'calendar' | 'reservation' | 'album' | 'bell' | 'settings'

const navItems: Array<{ to: string; label: string; icon: NavIconName }> = [
  { to: '/schedules', label: '日程', icon: 'calendar' },
  { to: '/reservations', label: '予約', icon: 'reservation' },
  { to: '/albums', label: 'アルバム', icon: 'album' },
  { to: '/notifications', label: '通知', icon: 'bell' },
  { to: '/settings', label: '設定', icon: 'settings' },
]

function NavIcon({ name }: { name: NavIconName }) {
  const paths: Record<NavIconName, React.ReactNode> = {
    calendar: <><rect x="3.5" y="5" width="17" height="15.5" rx="4" /><path d="M7.5 2.75v4.5M16.5 2.75v4.5M3.5 9.25h17" /></>,
    reservation: <><path d="M5 3.5h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z" /><path d="m7.5 12 3 3 6-6" /></>,
    album: <><rect x="4" y="4" width="16" height="16" rx="4" /><path d="m7 16 3.25-3.5 2.5 2.25L15.5 11 20 16M8.5 9h.01" /></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 8.5h18C21 16 18 16 18 9Z" /><path d="M9.75 21h4.5" /></>,
    settings: <><circle cx="12" cy="12" r="3.25" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.86 2.86-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 .6 1.7 1.7 0 0 0-.4 1.1V21h-4v-.1A1.7 1.7 0 0 0 8.6 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.86-2.86.06-.06A1.7 1.7 0 0 0 4.2 15a1.7 1.7 0 0 0-.6-1 1.7 1.7 0 0 0-1.1-.4H2v-4h.5A1.7 1.7 0 0 0 4.2 8.6a1.7 1.7 0 0 0-.34-1.88l-.06-.06L6.66 3.8l.06.06A1.7 1.7 0 0 0 8.6 4.2a1.7 1.7 0 0 0 1-.6A1.7 1.7 0 0 0 10 2.5V2h4v.5a1.7 1.7 0 0 0 1 1.7 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.86 2.86-.06.06A1.7 1.7 0 0 0 19.4 8.6a1.7 1.7 0 0 0 .6 1c.3.25.7.4 1.1.4h.9v4h-.9a1.7 1.7 0 0 0-1.7 1Z" /></>,
  }
  return <svg className="nav-icon" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

export function AppShell({ user }: { user: CurrentUser }) {
  const notifications = useQuery({
    queryKey: ['notifications'],
    queryFn: () => api<{ unreadCount: number }>('/api/notifications'),
    refetchInterval: 30_000,
  })
  return (
    <div className="app-shell">
      <header className="topbar">
        <NavLink to="/schedules" className="brand" aria-label="Koselig ホーム">
          <span>Koselig</span>
        </NavLink>
        <div className="user-chip"><span>{user.nickname}</span>{user.isOperator && <b>運営</b>}</div>
      </header>
      <main className="page"><Outlet /></main>
      <nav className="bottom-nav" aria-label="メインナビゲーション">
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => isActive ? 'nav-item active' : 'nav-item'}>
            <NavIcon name={item.icon} />
            <span>{item.label}</span>
            {item.to === '/notifications' && (notifications.data?.unreadCount ?? 0) > 0 && (
              <i aria-label={`未読${notifications.data?.unreadCount}件`}>{notifications.data?.unreadCount}</i>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
