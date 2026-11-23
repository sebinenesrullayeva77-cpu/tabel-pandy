import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Banknote,
  BarChart3,
  Bell,
  Calendar,
  ChevronDown,
  Clock,
  CreditCard,
  FileSpreadsheet,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  PieChart,
  Search,
  Settings,
  Sun,
  Table2,
  Users,
  X
} from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { currentMonth, monthLabel } from '../lib/format.js';

const NAV_ITEMS = [
  { to: '/admin', end: true, icon: Home, label: 'Главная' },
  { to: '/admin/employees', icon: Users, label: 'Сотрудники' },
  { to: '/admin/timesheet', icon: Clock, label: 'Рабочее время' },
  { to: '/admin/payroll', icon: Banknote, label: 'Зарплаты' },
  { to: '/admin/payroll?tab=payouts', icon: CreditCard, label: 'Выплаты' },
  { to: '/admin/finance', icon: PieChart, label: 'Финансы' },
  { to: '/admin/reports', icon: BarChart3, label: 'Отчеты' },
  { to: '/admin/google-sheets', icon: Table2, label: 'Google Sheets' },
  { to: '/admin/excel', icon: FileSpreadsheet, label: 'Excel' },
  { to: '/admin/feedback', icon: MessageSquare, label: 'Обратная связь' },
  { to: '/admin/settings', icon: Settings, label: 'Настройки' }
];

// NavLink считает активными все пункты с одинаковым путём, поэтому проверяем
// путь вместе с query-параметрами вручную — подсвечивается только один раздел.
function isNavItemActive(item, location) {
  const [itemPath, itemQuery = ''] = item.to.split('?');
  const pathMatches = item.end
    ? location.pathname === itemPath
    : location.pathname === itemPath || location.pathname.startsWith(`${itemPath}/`);
  if (!pathMatches) return false;

  if (!itemQuery) return !location.search;

  const expected = new URLSearchParams(itemQuery);
  const actual = new URLSearchParams(location.search);
  return Array.from(expected.entries()).every(([key, value]) => actual.get(key) === value);
}

export function AdminLayout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const [theme, setTheme] = useState('light');
  const [compact, setCompact] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setHydrated(true);
    const savedTheme = localStorage.getItem('theme') || 'light';
    const savedCompact = localStorage.getItem('compact') === 'true';
    setTheme(savedTheme);
    setCompact(savedCompact);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    const adminMain = document.querySelector('.admin-main');
    if (adminMain) {
      adminMain.classList.toggle('compact', compact);
    }
    localStorage.setItem('compact', compact);
  }, [compact, hydrated]);

  const submitSearch = (event) => {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? `/admin/employees?search=${encodeURIComponent(query)}` : '/admin/employees');
  };

  const displayName = user?.displayName || 'Иван Иванов';

  return (
    <div className="admin-shell">
      {mobileOpen && (
        <button
          type="button"
          className="sidebar-scrim"
          onClick={() => setMobileOpen(false)}
          aria-label="Закрыть меню"
        />
      )}

      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-head">
          <NavLink to="/admin" className="sidebar-brand" aria-label="На главную">
            <Brand variant="dark" size={40} />
          </NavLink>
          <button
            type="button"
            className="icon-button sidebar-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Закрыть"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Основная навигация">
          <div className="nav-group">
            {NAV_ITEMS.map((item) => {
              const active = isNavItemActive(item, location);
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`nav-link ${active ? 'active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={18} strokeWidth={1.9} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-user">
            <Avatar name={displayName} size={36} />
            <div className="sidebar-user-meta">
              <strong>{displayName}</strong>
              <span>Администратор</span>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-logout"
            onClick={logout}
            title="Выйти"
            style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: '600' }}
          >
            <LogOut size={16} />
            <span>Выйти</span>
          </button>
        </div>
      </aside>

      <div className="admin-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button mobile-menu"
              onClick={() => setMobileOpen(true)}
              aria-label="Открыть меню"
            >
              <Menu size={20} />
            </button>
            <form className="topbar-search" onSubmit={submitSearch} role="search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Поиск по сотрудникам..."
                aria-label="Поиск по сотрудникам"
              />
            </form>
          </div>

          <div className="topbar-right">
            {/* Month selector pill */}
            <label className="topbar-month-pill" title="Выбрать месяц">
              <Calendar size={15} />
              <span>{monthLabel(month)}</span>
              <ChevronDown size={14} />
              <input
                type="month"
                value={month}
                onChange={(e) => e.target.value && setMonth(e.target.value)}
                aria-label="Выбор периода"
              />
            </label>

            {/* Theme toggle */}
            <button
              type="button"
              className="topbar-icon-pill"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            {/* Compact density toggle */}
            <button
              type="button"
              className="topbar-icon-pill"
              onClick={() => setCompact(!compact)}
              title={compact ? 'Обычная плотность' : 'Компактная плотность'}
              aria-label={compact ? 'Обычная плотность' : 'Компактная плотность'}
              aria-pressed={compact}
            >
              <div style={{ width: 18, height: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {compact
                  ? <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg>
                  : <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/><path d="M12 7v10"/></svg>
                }
              </div>
            </button>

            {/* Notification bell with count badge */}
            <NavLink
              to="/admin/audit"
              className="topbar-icon-pill"
              title="Уведомления"
              aria-label="Уведомления"
            >
              <Bell size={18} />
              <span className="topbar-badge-count">3</span>
            </NavLink>

            {/* Settings button */}
            <NavLink
              to="/admin/settings"
              className="topbar-icon-pill"
              title="Настройки"
              aria-label="Настройки"
            >
              <Settings size={18} />
            </NavLink>
          </div>
        </header>

        <main className="admin-content">
          <Outlet context={{ month, setMonth }} />
        </main>
      </div>
    </div>
  );
}
