import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { CalendarDays, LayoutDashboard, LogOut, MessageSquare, UserRound, Wallet } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const NAV = [
  { to: '/portal', end: true, icon: LayoutDashboard, label: 'Обзор' },
  { to: '/portal/timesheet', icon: CalendarDays, label: 'Мой табель' },
  { to: '/portal/salary', icon: Wallet, label: 'Зарплата' },
  { to: '/portal/feedback', icon: MessageSquare, label: 'Обратная связь' },
  { to: '/portal/profile', icon: UserRound, label: 'Профиль' }
];

export function PortalLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();

  return (
    <div className="portal-shell">
      <header className="portal-header">
        <div className="portal-header-inner">
          <NavLink to="/portal" className="portal-brand" aria-label="Табель Панды">
            <Brand variant="light" size={38} caption={false} />
          </NavLink>
          <nav className="portal-nav" aria-label="Личный кабинет">
            {NAV.map(({ to, end, icon: Icon, label }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `portal-nav-link ${isActive ? 'active' : ''}`}>
                <Icon size={17} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="portal-user">
            <span className="portal-user-copy">
              <strong>{user?.employee?.fullName || user?.displayName}</strong>
              <small>{user?.employee?.position || 'Сотрудник'}</small>
            </span>
            <Avatar name={user?.displayName} size={36} />
            <button type="button" className="icon-button" onClick={logout} title="Выйти">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </header>
      <main className="portal-content" key={location.pathname}>
        <Outlet />
      </main>
      <footer className="portal-footer">
        <span>Табель Панды · личный кабинет</span>
        <span>Данные защищены. Доступ только для вас.</span>
      </footer>
      <nav className="portal-mobile-nav" aria-label="Мобильная навигация">
        {NAV.map(({ to, end, icon: Icon, label }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `portal-mobile-link ${isActive ? 'active' : ''}`}>
            <Icon size={19} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
