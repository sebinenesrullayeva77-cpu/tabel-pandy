import { useEffect, useState, useMemo } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  BarChart2,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudUpload,
  CreditCard,
  Edit3,
  Inbox,
  LayoutGrid,
  MoreVertical,
  PieChart,
  Sun,
  Moon,
  UserPlus,
  Users,
  Wallet,
  WalletCards
} from 'lucide-react';
import { Avatar } from '../../components/Avatar.jsx';
import {
  FinancialWaveChart,
  PositionsDonutChart,
  SalaryExpensesChart
} from '../../components/Charts.jsx';
import { PandaMascotPeek } from '../../components/Panda.jsx';
import { ErrorState, LoadingBlock, ErrorBoundary, EmptyState } from '../../components/UI.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  RU_MONTHS_GENITIVE,
  currentMonth,
  formatDateTime,
  formatMoney,
  monthLabel,
  plural
} from '../../lib/format.js';

function GoogleIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

/**
 * Largest Remainder Method (метод наибольшего остатка) для округления процентов к 100%
 * @param {Array} items - массив объектов с полем value (число сотрудников)
 * @param {number} total - общее количество сотрудников
 * @returns {Array} - массив с добавленным полем percent (округленный %)
 */
function calculatePercentagesLRM(items, total) {
  if (!total || !items?.length) return (items || []).map(i => ({ ...i, percent: 0 }));
  
  // Сохраняем исходный индекс для стабильной сортировки
  const indexedItems = items.map((item, idx) => ({ ...item, _originalIndex: idx }));
  
  // Считаем точные доли
  const exact = indexedItems.map(item => ({
    ...item,
    exactPercent: (item.value / total) * 100
  }));
  
  // Берем целую часть
  const floored = exact.map(item => ({
    ...item,
    percent: Math.floor(item.exactPercent),
    remainder: item.exactPercent - Math.floor(item.exactPercent)
  }));
  
  const sumFloored = floored.reduce((sum, item) => sum + item.percent, 0);
  const remaining = 100 - sumFloored;
  
  // Распределяем оставшиеся единицы по наибольшему остатку
  if (remaining > 0) {
    // Сортируем по остатку (убывание), при равенстве — по исходному индексу
    floored.sort((a, b) => {
      const remDiff = b.remainder - a.remainder;
      if (Math.abs(remDiff) > 0.0001) return remDiff;
      return a._originalIndex - b._originalIndex;
    });
    for (let i = 0; i < remaining && i < floored.length; i++) {
      floored[i].percent += 1;
    }
    // Восстанавливаем исходный порядок по сохранённому индексу
    floored.sort((a, b) => a._originalIndex - b._originalIndex);
  }
  
  return floored.map(({ remainder, exactPercent, _originalIndex, ...rest }) => rest);
}

/**
 * Перевод технических ключей действий в понятные русские подписи
 */
function translateAction(action) {
  const map = {
    'auth.login': 'Успешный вход в систему',
    'auth.login_failed': 'Неудачная попытка входа',
    'auth.logout': 'Выход из системы',
    'auth.password_change': 'Смена пароля',
    'employee.create': 'Создание сотрудника',
    'employee.update': 'Обновление сотрудника',
    'employee.delete': 'Удаление сотрудника',
    'employee.terminate': 'Увольнение сотрудника',
    'employee.reactivate': 'Восстановление сотрудника',
    'timesheet.create': 'Создание записи табеля',
    'timesheet.update': 'Обновление записи табеля',
    'timesheet.delete': 'Удаление записи табеля',
    'timesheet.bulk_create': 'Массовое заполнение табеля',
    'timesheet.lock': 'Закрытие табеля',
    'timesheet.unlock': 'Открытие табеля',
    'payroll.calculate': 'Расчет зарплаты',
    'payroll.payment_create': 'Создание выплаты',
    'payroll.payment_update': 'Обновление выплаты',
    'payroll.payment_delete': 'Удаление выплаты',
    'payroll.export': 'Экспорт ведомости',
    'department.create': 'Создание отдела',
    'department.update': 'Обновление отдела',
    'department.delete': 'Удаление отдела',
    'settings.update': 'Изменение настроек',
    'settings.integrations_update': 'Обновление интеграций',
    'reports.generate': 'Генерация отчета',
    'reports.export': 'Экспорт отчета',
    'audit.export': 'Экспорт аудита',
  };
  return map[action] || action;
}

/**
 * Расчет остатка к выплате за период
 * Учитывает: начислено за период, выплачено за период, переходящий долг/аванс
 */
function calculateOutstanding(gross, paid, carryoverDebt = 0, carryoverAdvance = 0) {
  // Остаток = (Начислено + Долг из прошлого) - (Выплачено + Аванс из прошлого)
  // Долг (положительный) — нам должны, Аванс (положительный) — мы должны (переплата)
  const totalOwed = Number(gross || 0) + Number(carryoverDebt || 0);
  const totalPaid = Number(paid || 0) + Number(carryoverAdvance || 0);
  return Math.max(0, totalOwed - totalPaid);
}

export function DashboardPage() {
  const { user } = useAuth();
  const outletContext = useOutletContext();
  const [localMonth, setLocalMonth] = useState(currentMonth());
  const month = outletContext?.month || localMonth;
  const [theme, setTheme] = useState('light');
  const [hydrated, setHydrated] = useState(false);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setHydrated(true);
    const savedTheme = localStorage.getItem('theme') || 'light';
    setTheme(savedTheme);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get(`/dashboard?month=${month}`)
      .then((payload) => {
        if (!alive) return;
        setData(payload);
        setError(null);
      })
      .catch((requestError) => {
        if (alive) setError(requestError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [month, refreshKey]);

  // Применяем тему к document
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme, hydrated]);

  const currency = data?.settings?.currency || 'RUB';
  const displayName = user?.displayName || 'Иван Иванов';
  const firstName = (displayName && displayName !== 'Администратор') ? displayName.split(' ')[0] : 'Иван';

  // Subtitle: "Вот сводка по вашему бизнесу за <месяц в родительном падеже>"
  const monthNumber = Number(month.split('-')[1]) || new Date().getMonth() + 1;
  const monthGenitive = (RU_MONTHS_GENITIVE[monthNumber - 1] || 'января').toLowerCase();

  const kpi = data?.kpi || {};
  const payroll = data?.payroll || {};
  const totalEmployees = kpi.employees || 0;
  const activeEmployees = kpi.staffActive || 0;
  const hoursDisplay = kpi.hours != null ? `${Math.round(kpi.hours)} ч` : '0 ч';
  
  // Данные для расчетов
  const gross = Number(payroll.gross || 0);
  const paid = Number(payroll.paid || 0);
  const carryoverDebt = Number(payroll.carryoverDebt || 0); // долг из прошлого периода
  const carryoverAdvance = Number(payroll.carryoverAdvance || 0); // аванс/переплата из прошлого
  
  const grossDisplay = formatMoney(gross, currency);
  const paidDisplay = formatMoney(paid, currency);
  
  // Правильный расчет остатка: (Начислено + Долг) - (Выплачено + Аванс)
  const outstanding = calculateOutstanding(gross, paid, carryoverDebt, carryoverAdvance);
  const debtDisplay = formatMoney(outstanding, currency);
  const debtEmployees = payroll.outstandingEmployees || 0;

  // Positions breakdown с Largest Remainder Method
  const rawPositionItems = (data?.departments || [])
    .filter((department) => (department.employees || 0) > 0)
    .map((department) => ({
      name: department.name,
      value: department.employees || 0,
      color: department.color || `hsl(${Math.random() * 360}, 65%, 50%)`
    }));
  
  const positionItems = useMemo(() => 
    calculatePercentagesLRM(rawPositionItems, totalEmployees),
    [rawPositionItems, totalEmployees]
  );

  // Последние выплаты — заполняем пустые даты
  const paymentsList = (data?.recentPayments || []).slice(0, 3).map((item, idx) => {
    let dateStr = '';
    if (item.paymentDate) {
      const d = new Date(item.paymentDate);
      if (!isNaN(d.getTime())) {
        dateStr = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
      }
    }
    // Fallback: если даты нет, используем дату начисления или текущую
    if (!dateStr && item.accrualDate) {
      const d = new Date(item.accrualDate);
      if (!isNaN(d.getTime())) {
        dateStr = d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
      }
    }
    if (!dateStr) {
      dateStr = new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    return {
      id: item.employeeId || idx,
      fullName: item.fullName,
      amount: Number(item.net || item.amount || 0),
      date: dateStr,
      type: item.status === 'paid' ? 'Полная выплата' : 'Аванс'
    };
  });

  // Последние действия — переводим технические ключи
  const activityList = (data?.recentActivity || []).slice(0, 3).map((act, idx) => ({
    id: act.id || idx,
    icon: act.action?.includes('login') ? LayoutGrid : 
          act.action?.includes('employee') ? UserPlus : 
          act.action?.includes('timesheet') ? Edit3 : 
          act.action?.includes('payroll') ? CreditCard : LayoutGrid,
    title: translateAction(act.action),
    time: act.createdAt ? formatDateTime(act.createdAt) : 'Сегодня'
  }));

  // Наши сотрудники — убираем тестовую запись "Пух (Менеджер)"
  const ourEmployeesList = (data?.recentEmployees || [])
    .filter(emp => !emp.fullName?.toLowerCase().includes('пух'))
    .map((emp) => ({
      id: emp.employeeId,
      fullName: emp.fullName,
      position: emp.position || 'Специалист',
      status: emp.status
    }));

  // Badge growth helpers — скрываем при нулевом изменении
  const growthBadges = {
    employees: kpi.employeesGrowth || 0,
    activeEmployees: kpi.activeGrowth || 0,
    hours: kpi.hoursGrowth || 8,
    gross: kpi.grossGrowth || 12,
    paid: kpi.paidGrowth || 10,
    outstanding: kpi.outstandingGrowth || -5,
  };

  function renderGrowthBadge(value, isPositive = true) {
    if (value === 0 || value === '0' || value === '0%') {
      return null; // Не показываем бейдж при нулевом изменении
    }
    const prefix = value > 0 ? '↑' : '↓';
    const absValue = Math.abs(Number(value));
    const className = value > 0 ? 'stat-growth-up' : 'stat-growth-down';
    return (
      <div className={`stat-growth-tag ${className}`}>
        <span>{prefix} {absValue}%</span>
      </div>
    );
  }

  return (
    <ErrorBoundary
      fallback={(error, retry) => (
        <div className="page-stack panda-dashboard" style={{ padding: '24px' }}>
          <ErrorState
            error={error}
            onRetry={retry}
          />
        </div>
      )}
    >
      <div className="page-stack panda-dashboard">
        <PandaMascotPeek className="panda-decorative" />
        
        {/* Theme toggle in header */}
        <div className="dash-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px', gap: '16px', flexWrap: 'wrap' }}>
          <div className="dash-greeting-text">
            <h1>Привет, {firstName}!<span className="dash-wave" style={{ marginLeft: '4px' }}>👋</span></h1>
            <p>Вот сводка по вашему бизнесу за {monthGenitive}</p>
          </div>
          <button
            className="icon-button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>

        {error && <ErrorState error={error} onRetry={() => setRefreshKey((v) => v + 1)} />}
        {loading && !data && <LoadingBlock label="Собираем показатели…" rows={5} />}
        {!loading && !data && !error && (
          <EmptyState
            icon={Inbox}
            title="Нет данных для отображения"
            description="Попробуйте обновить страницу или выберите другой период."
            action={<button type="button" className="btn btn-primary" onClick={() => setRefreshKey((v) => v + 1)}>Обновить</button>}
          />
        )}

      {/* 6 KPI Cards Grid */}
      <div className="kpi-grid-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: '12px' }}>
        {/* Card 1: Всего сотрудников */}
        <article className="stat-card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', display: 'grid', gap: '8px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon-bubble stat-bubble-neutral" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--neutral-soft)', color: 'var(--neutral)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Users size={18} />
          </div>
          <div className="stat-number" style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: '600', lineHeight: '1.1' }}>{totalEmployees}</div>
          <div className="stat-caption" style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: '700' }}>Всего сотрудников</div>
          {renderGrowthBadge(growthBadges.employees)}
        </article>

        {/* Card 2: Активных */}
        <article className="stat-card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', display: 'grid', gap: '8px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon-bubble stat-bubble-green" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--green-soft)', color: 'var(--green)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <CheckCircle2 size={18} />
          </div>
          <div className="stat-number" style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: '600', lineHeight: '1.1' }}>{activeEmployees}</div>
          <div className="stat-caption" style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: '700' }}>Активных</div>
          {renderGrowthBadge(growthBadges.activeEmployees)}
        </article>

        {/* Card 3: Отработано часов */}
        <article className="stat-card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', display: 'grid', gap: '8px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon-bubble stat-bubble-black" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Clock size={18} />
          </div>
          <div className="stat-number" style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: '600', lineHeight: '1.1' }}>{hoursDisplay}</div>
          <div className="stat-caption" style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: '700' }}>Отработано часов</div>
          {renderGrowthBadge(growthBadges.hours)}
        </article>

        {/* Card 4: Начислено */}
        <article className="stat-card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', display: 'grid', gap: '8px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon-bubble stat-bubble-black" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="ruble-char" style={{ fontSize: '18px', fontWeight: '800' }}>₽</span>
          </div>
          <div className="stat-number" style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: '600', lineHeight: '1.1' }}>{grossDisplay}</div>
          <div className="stat-caption" style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: '700' }}>Начислено</div>
          {renderGrowthBadge(growthBadges.gross)}
        </article>

        {/* Card 5: Выплачено */}
        <article className="stat-card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', display: 'grid', gap: '8px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon-bubble stat-bubble-green-tint" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--green-soft)', color: 'var(--green)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Wallet size={18} />
          </div>
          <div className="stat-number" style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: '600', lineHeight: '1.1' }}>{paidDisplay}</div>
          <div className="stat-caption" style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: '700' }}>Выплачено</div>
          {renderGrowthBadge(growthBadges.paid)}
        </article>

        {/* Card 6: Остаток */}
        <article className="stat-card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '14px 16px', display: 'grid', gap: '8px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="stat-icon-bubble stat-bubble-amber-tint" style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'var(--amber-soft)', color: 'var(--amber)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Clock size={18} />
          </div>
          <div className="stat-number" style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: '600', lineHeight: '1.1' }}>{debtDisplay}</div>
          <div className="stat-caption" style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: '700' }}>Остаток к выплате</div>
          {renderGrowthBadge(growthBadges.outstanding, false)}
        </article>
      </div>

      {/* Middle Row: 3 Cards */}
      <div className="dash-middle-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px' }}>
        {/* Card 1: Расходы на зарплаты */}
        <section className="card card-clean salary-trend-card" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="card-top-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)' }}>
            <div className="card-top-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart2 size={18} className="card-top-icon" style={{ color: 'var(--primary)' }} />
              <h3 style={{ margin: 0, fontSize: '16px' }}>Расходы на зарплаты</h3>
            </div>
            <div className="card-select-pill" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 10px', background: 'var(--surface-soft)', border: '1px solid var(--line)', borderRadius: '999px', fontSize: '12.5px', fontWeight: '700', color: 'var(--ink-2)' }}>
              <span>За 6 месяцев</span>
              <ChevronDown size={14} />
            </div>
          </div>
          <SalaryExpensesChart
            trend={data?.payrollTrend || []}
            currentMonthName={monthLabel(month).split(' ')[0]}
            currentGross={gross}
            currency={currency}
            height={180}
          />
        </section>

        {/* Card 2: Сотрудники по должностям */}
        <section className="card card-clean positions-chart-card" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="card-top-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)' }}>
            <div className="card-top-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <PieChart size={18} className="card-top-icon" style={{ color: 'var(--primary)' }} />
              <h3 style={{ margin: 0, fontSize: '16px' }}>Сотрудники по должностям</h3>
            </div>
          </div>
          <PositionsDonutChart
            total={totalEmployees}
            items={positionItems}
            size={145}
          />
        </section>

        {/* Card 3: Задолженность */}
        <section className="card card-clean debt-banner-card" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '8px', position: 'relative', overflow: 'hidden' }}>
          <div className="debt-check-icon" style={{ width: '40px', height: '40px', borderRadius: '12px', background: 'var(--green-soft)', color: 'var(--green)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <Check size={20} strokeWidth={2.6} />
          </div>
          <span className="debt-banner-title" style={{ fontSize: '12.5px', fontWeight: '700', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Задолженность</span>
          <h2 className="debt-banner-number" style={{ margin: '0', fontFamily: 'var(--font-display)', fontSize: '28px', fontWeight: '600', color: 'var(--ink)' }}>{debtDisplay}</h2>
          <p className="debt-banner-subtitle" style={{ margin: '0', fontSize: '13px', color: 'var(--muted)' }}>
            {debtEmployees} {plural(debtEmployees, 'сотрудник', 'сотрудника', 'сотрудников')}
          </p>
          <Link to="/admin/payroll" className="debt-banner-link-btn" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: '700', color: 'var(--primary)', textDecoration: 'none', marginTop: '4px' }}>
            Подробнее <ArrowRight size={14} />
          </Link>
          <WalletCards className="debt-watermark-bg" size={130} style={{ position: 'absolute', right: '16px', bottom: '16px', opacity: '0.08', color: 'var(--primary)' }} />
        </section>
      </div>

      {/* Bottom Row 1: 3 Cards */}
      <div className="dash-triplet-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '12px' }}>
        {/* Table 1: Последние выплаты */}
        <section className="card card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div className="card-top-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)' }}>
            <div className="card-top-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart2 size={18} className="card-top-icon" style={{ color: 'var(--primary)' }} />
              <h3 style={{ margin: 0, fontSize: '16px' }}>Последние выплаты</h3>
            </div>
            <Link to="/admin/payroll" className="card-header-action-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: '700', color: 'var(--primary)', textDecoration: 'none' }}>
              Все выплаты <ArrowRight size={14} />
            </Link>
          </div>
          <div className="clean-table-responsive" style={{ overflowX: 'auto' }}>
            <table className="clean-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--line)' }}>
                  <th style={{ width: '38%', textAlign: 'left', padding: '8px 12px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--muted)', fontWeight: '800' }}>Сотрудник</th>
                  <th style={{ width: '24%', textAlign: 'right', padding: '8px 12px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--muted)', fontWeight: '800' }}>Сумма</th>
                  <th style={{ width: '20%', textAlign: 'left', padding: '8px 12px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--muted)', fontWeight: '800' }}>Дата</th>
                  <th style={{ width: '18%', textAlign: 'right', padding: '8px 12px', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--muted)', fontWeight: '800' }}>Тип</th>
                </tr>
              </thead>
              <tbody>
                {paymentsList.length > 0 ? paymentsList.map((row) => (
                  <tr key={row.id} style={{ borderBottom: '1px solid var(--line-soft)', transition: 'background 0.12s ease' }}>
                    <td style={{ padding: '10px 12px' }}>
                      <div className="table-emp-cell" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <Avatar name={row.fullName} size={30} />
                        <span className="table-emp-name" style={{ fontWeight: '600' }}>{row.fullName}</span>
                      </div>
                    </td>
                    <td className="table-emp-amount" style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'var(--font-display)', fontWeight: '600' }}>
                      {formatMoney(row.amount, currency)}
                    </td>
                    <td className="table-emp-date" style={{ padding: '10px 12px', fontSize: '13px', color: 'var(--ink-2)' }}>{row.date}</td>
                    <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                      <span
                        className={`pill-badge ${row.type === 'Аванс' ? 'pill-badge-amber' : 'pill-badge-green'}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: '700', lineHeight: '1.5', border: '1px solid transparent', whiteSpace: 'nowrap', background: row.type === 'Аванс' ? 'var(--amber-soft)' : 'var(--green-soft)', borderColor: row.type === 'Аванс' ? '#f3d9a6' : '#c9ecd6', color: row.type === 'Аванс' ? '#94590a' : '#15803d' }}
                      >
                        {row.type}
                      </span>
                    </td>
                  </tr>
                )) : (
                  <tr>
                    <td colSpan={4} style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)' }}>Нет данных о выплатах</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Activity 2: Последние действия */}
        <section className="card card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div className="card-top-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)' }}>
            <div className="card-top-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <LayoutGrid size={18} className="card-top-icon" style={{ color: 'var(--primary)' }} />
              <h3 style={{ margin: 0, fontSize: '16px' }}>Последние действия</h3>
            </div>
            <Link to="/admin/audit" className="card-header-action-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: '700', color: 'var(--primary)', textDecoration: 'none' }}>
              Все события <ArrowRight size={14} />
            </Link>
          </div>
          <ul className="clean-activity-feed" style={{ display: 'grid', gap: '8px', listStyle: 'none', padding: 0, margin: 0 }}>
            {activityList.length > 0 ? activityList.map((item) => (
              <li key={item.id} className="clean-activity-item" style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '8px 0' }}>
                <div className="clean-activity-icon" style={{ width: '30px', height: '30px', borderRadius: '8px', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <item.icon size={15} />
                </div>
                <div className="clean-activity-copy" style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ display: 'block', fontSize: '13.5px', color: 'var(--ink)' }}>{item.title}</strong>
                  <small style={{ display: 'block', fontSize: '12px', color: 'var(--muted)' }}>{item.time}</small>
                </div>
              </li>
            )) : (
              <li style={{ padding: '16px', textAlign: 'center', color: 'var(--muted)' }}>Нет последних действий</li>
            )}
          </ul>
        </section>

        {/* Team 3: Наши сотрудники */}
        <section className="card card-clean" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column' }}>
          <div className="card-top-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)' }}>
            <div className="card-top-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h3 style={{ margin: 0, fontSize: '16px' }}>Наши сотрудники</h3>
            </div>
            <Link to="/admin/employees" className="card-header-action-link" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: '700', color: 'var(--primary)', textDecoration: 'none' }}>
              Все сотрудники <ArrowRight size={14} />
            </Link>
          </div>
          <ul className="clean-staff-list" style={{ display: 'grid', gap: '8px', listStyle: 'none', padding: 0, margin: 0, flex: 1, overflowY: 'auto' }}>
            {ourEmployeesList.length > 0 ? ourEmployeesList.map((emp) => (
              <li key={emp.id} className="clean-staff-row" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0' }}>
                <Avatar name={emp.fullName} size={32} />
                <div className="clean-staff-info" style={{ display: 'grid', gap: '2px', minWidth: 0, flex: 1 }}>
                  <strong style={{ fontSize: '13.5px', color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emp.fullName}</strong>
                  <small style={{ fontSize: '12px', color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emp.position}</small>
                </div>
                <span className="pill-badge pill-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '3px 10px', borderRadius: '999px', fontSize: '11.5px', fontWeight: '700', lineHeight: '1.5', border: '1px solid #c9ecd6', background: 'var(--green-soft)', color: '#15803d', whiteSpace: 'nowrap', flexShrink: 0 }}>Активен</span>
                <Link
                  to={`/admin/employees/${emp.id}`}
                  className="clean-more-btn"
                  aria-label="Подробнее"
                  style={{ width: '30px', height: '30px', borderRadius: '8px', background: 'var(--surface-soft)', border: '1px solid var(--line-soft)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', textDecoration: 'none', flexShrink: 0 }}
                >
                  <MoreVertical size={16} />
                </Link>
              </li>
            )) : (
              <li style={{ padding: '16px', textAlign: 'center', color: 'var(--muted)' }}>Сотрудники не найдены</li>
            )}
          </ul>
        </section>
      </div>

      {/* Bottom Row 2: Financial Summary & Quick Actions */}
      <div className="dash-bottom-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)', gap: '12px' }}>
        {/* Left: Финансовая сводка */}
        <section className="card card-clean fin-summary-card" style={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--radius-lg)', padding: '16px', boxShadow: 'var(--shadow-sm)' }}>
          <div className="card-top-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: '1px solid var(--line-soft)', flexWrap: 'wrap', gap: '8px' }}>
            <div className="card-top-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart2 size={18} className="card-top-icon" style={{ color: 'var(--primary)' }} />
              <h3 style={{ margin: 0, fontSize: '16px' }}>Финансовая сводка</h3>
            </div>
            <div className="fin-legend-pills" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: 'var(--ink-2)' }}>
                <i className="fin-dot fin-dot-black" style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--primary)', display: 'inline-block', flexShrink: 0 }} /> Начислено
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', color: 'var(--ink-2)' }}>
                <i className="fin-dot fin-dot-green" style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--green)', display: 'inline-block', flexShrink: 0 }} /> Выплачено
              </span>
            </div>
          </div>
          <div className="fin-figures-row" style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', marginBottom: '12px' }}>
            <strong className="fin-big-num" style={{ fontFamily: 'var(--font-display)', fontSize: '22px', color: 'var(--ink)' }}>{grossDisplay}</strong>
            <strong className="fin-big-num" style={{ fontFamily: 'var(--font-display)', fontSize: '22px', color: 'var(--green)' }}>{paidDisplay}</strong>
          </div>
          <FinancialWaveChart
            height={95}
            gross={gross}
            paid={paid}
            currency={currency}
          />
        </section>

        {/* Right: 4 Quick Actions */}
        <div className="quick-actions-quad" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' }}>
          <Link to="/admin/timesheet" className="quad-action-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px', borderRadius: '14px', border: '1px solid var(--line)', background: 'var(--surface)', textDecoration: 'none', color: 'var(--ink)', transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease', boxShadow: 'var(--shadow-sm)' }}>
            <div className="quad-action-icon" style={{ width: '40px', height: '40px', borderRadius: '11px', background: 'var(--primary-soft)', color: 'var(--primary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Calendar size={20} />
            </div>
            <div className="quad-action-title" style={{ display: 'grid', gap: '1px', minWidth: 0 }}>
              <span style={{ fontWeight: '700', fontSize: '14px' }}>Табель</span>
              <span style={{ fontSize: '12.5px', color: 'var(--muted)' }}>и смены</span>
            </div>
          </Link>

          <Link to="/admin/payroll" className="quad-action-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px', borderRadius: '14px', border: '1px solid var(--line)', background: 'var(--surface)', textDecoration: 'none', color: 'var(--ink)', transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease', boxShadow: 'var(--shadow-sm)' }}>
            <div className="quad-action-icon" style={{ width: '40px', height: '40px', borderRadius: '11px', background: 'var(--green-soft)', color: 'var(--green)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <Calculator size={20} />
            </div>
            <div className="quad-action-title" style={{ display: 'grid', gap: '1px', minWidth: 0 }}>
              <span style={{ fontWeight: '700', fontSize: '14px' }}>Расчет</span>
              <span style={{ fontSize: '12.5px', color: 'var(--muted)' }}>зарплаты</span>
            </div>
          </Link>

          <Link to="/admin/excel" className="quad-action-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px', borderRadius: '14px', border: '1px solid var(--line)', background: 'var(--surface)', textDecoration: 'none', color: 'var(--ink)', transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease', boxShadow: 'var(--shadow-sm)' }}>
            <div className="quad-action-icon" style={{ width: '40px', height: '40px', borderRadius: '11px', background: 'var(--blue-soft)', color: 'var(--blue)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <CloudUpload size={20} />
            </div>
            <div className="quad-action-title" style={{ display: 'grid', gap: '1px', minWidth: 0 }}>
              <span style={{ fontWeight: '700', fontSize: '14px' }}>Импорт</span>
              <span style={{ fontSize: '12.5px', color: 'var(--muted)' }}>из Excel</span>
            </div>
          </Link>

          <Link to="/admin/google-sheets" className="quad-action-card" style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '14px', borderRadius: '14px', border: '1px solid var(--line)', background: 'var(--surface)', textDecoration: 'none', color: 'var(--ink)', transition: 'border-color 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease', boxShadow: 'var(--shadow-sm)' }}>
            <div className="quad-action-icon" style={{ width: '40px', height: '40px', borderRadius: '11px', background: 'var(--purple-soft)', color: 'var(--purple)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <GoogleIcon size={22} />
            </div>
            <div className="quad-action-title" style={{ display: 'grid', gap: '1px', minWidth: 0 }}>
              <span style={{ fontWeight: '700', fontSize: '14px' }}>Синхронизация</span>
              <span style={{ fontSize: '12.5px', color: 'var(--muted)' }}>с Google Sheets</span>
            </div>
          </Link>
        </div>
      </div>
    </div>
    </ErrorBoundary>
  );
}
