import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, CalendarCheck2, CalendarDays, Clock3, Coffee,
  Coins, FileText, Palmtree, Sparkles, TrendingUp, Wallet
} from 'lucide-react';
import {
  Badge, ErrorState, LoadingBlock, ProgressBar, SectionTitle, StatCard
} from '../../components/UI.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import {
  firstName, formatDate, formatDateLong, formatHours, formatMoney, greeting,
  monthLabel, plural, todayISO
} from '../../lib/format.js';
import { ENTRY_TYPES, PAYROLL_STATUSES } from '../../lib/constants.js';

export function PortalOverviewPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get('/portal/overview')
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
  }, [refreshKey]);

  if (error) {
    return (
      <div className="portal-page">
        <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="portal-page">
        <LoadingBlock label="Открываем ваш день…" rows={7} />
      </div>
    );
  }

  if (!data) return null;

  const { employee, summary, payroll, todayEntry, company } = data;
  const currency = company.currency;
  const attendance = summary.attendancePercent;
  const todayMeta = todayEntry ? ENTRY_TYPES[todayEntry.type] : null;
  const payrollStatus = payroll.status === 'processing' ? 'processing' : payroll.status;
  const payrollMeta = payroll.item ? PAYROLL_STATUSES[payroll.status] : null;

  return (
    <div className="portal-page portal-overview">
      <header className="portal-greeting">
        <div>
          <span className="eyebrow">{formatDateLong(todayISO())}</span>
          <h1>{greeting()}, {firstName(employee.fullName)}</h1>
          <p>Вот что происходит с вашим табелем и выплатами в {monthLabel(data.month).toLowerCase()}.</p>
        </div>
        <div className="portal-greeting-user">
          <Avatar name={employee.fullName} size={44} color={employee.departmentColor} />
          <span>
            <strong>{employee.position}</strong>
            <small>{employee.departmentName || company.name}</small>
          </span>
        </div>
      </header>

      <section className="portal-hero">
        <div className="portal-hero-main">
          <span className="portal-hero-chip"><Sparkles size={14} /> {company.short} · личный кабинет</span>
          <h2>{todayEntry ? (todayEntry.type === 'work' ? 'Сегодня вы в рабочем ритме' : `Сегодня: ${todayMeta?.label.toLowerCase()}`) : 'Сегодня ещё нет отметки'}</h2>
          <p>
            {todayEntry
              ? todayEntry.type === 'work'
                ? `В табеле отмечено ${formatHours(todayEntry.hours)}${todayEntry.overtimeHours ? ` и ${formatHours(todayEntry.overtimeHours)} переработки` : ''}. Хорошего дня!`
                : `Тип отметки — «${todayMeta?.label}». Если это ошибка, свяжитесь с администратором.`
              : 'Администратор ещё не внёс сегодняшнюю отметку. Она появится здесь автоматически.'}
          </p>
          <div className="portal-hero-actions">
            <Link to="/portal/timesheet" className="btn btn-light btn-sm">Мой табель <ArrowRight size={15} /></Link>
            <Link to="/portal/salary" className="btn btn-outline-light btn-sm">Мои выплаты</Link>
          </div>
        </div>
        <div className="portal-hero-side">
          <div className="portal-date-block">
            <span className="portal-date-day">{new Date(`${data.today}T00:00:00`).getDate()}</span>
            <span className="portal-date-month">{monthLabel(data.month, { short: true }).split(' ')[0].toUpperCase()}</span>
            <span className="portal-date-weekday">{formatDate(data.today, { weekday: true }).split(', ')[1]}</span>
          </div>
          <div className="portal-attendance">
            <div>
              <span>Посещаемость</span>
              <strong>{attendance}%</strong>
            </div>
            <ProgressBar value={attendance} tone={attendance >= 90 ? 'green' : attendance >= 60 ? 'amber' : 'rose'} />
            <small>{formatHours(summary.hours)} из {formatHours(summary.plannedHours)}</small>
          </div>
        </div>
      </section>

      <div className="portal-kpi-grid">
        <StatCard
          label="Отработано"
          value={formatHours(summary.hours)}
          icon={Clock3}
          tone="green"
          sub={<span>{summary.workedDays} из {summary.plannedDays} {plural(summary.plannedDays, 'рабочего дня', 'рабочих дней', 'рабочих дней')}</span>}
        />
        <StatCard
          label="Переработки"
          value={formatHours(summary.overtimeHours)}
          icon={TrendingUp}
          tone="amber"
          sub={<span>доплата в расчёте</span>}
        />
        <StatCard
          label="Отсутствия"
          value={summary.vacationDays + summary.sickDays + summary.absentDays + summary.businessTripDays}
          icon={Palmtree}
          tone="blue"
          sub={<span>{summary.vacationDays} отпуск · {summary.sickDays} больничный</span>}
        />
        <StatCard
          label="Следующая выплата"
          value={formatDate(data.nextPayday).slice(0, 5)}
          icon={Wallet}
          tone="rose"
          sub={<span>{formatDate(data.nextPayday, { weekday: true }).split(', ')[1]}</span>}
        />
      </div>

      <div className="portal-grid">
        <section className="portal-payroll-card">
          <div className="portal-payroll-head">
            <span className="portal-payroll-icon"><Wallet size={21} /></span>
            <div>
              <span className="eyebrow">Ваша выплата</span>
              <h2>{payroll.item ? formatMoney(payroll.item.net, currency) : 'Пока не готова'}</h2>
            </div>
            {payrollMeta && <Badge tone={payrollMeta.tone} dot>{payrollMeta.label}</Badge>}
            {payroll.status === 'processing' && <Badge tone="warning" dot>На согласовании</Badge>}
          </div>
          {payroll.item ? (
            <>
              <div className="portal-payroll-breakdown">
                <span><small>Оклад</small><strong>{formatMoney(payroll.item.basePay, currency)}</strong></span>
                <span><small>Переработка</small><strong>{formatMoney(payroll.item.overtimePay, currency)}</strong></span>
                <span><small>НДФЛ</small><strong>− {formatMoney(payroll.item.tax, currency)}</strong></span>
              </div>
              <div className="portal-payroll-foot">
                <span>{payrollMeta?.description || ''}</span>
                <Link to="/portal/salary">Все выплаты <ArrowUpRight size={14} /></Link>
              </div>
            </>
          ) : (
            <>
              <p className="portal-payroll-note">
                {payroll.status === 'processing'
                  ? 'Расчёт за этот месяц формируется. Суммы появятся здесь после утверждения администратором.'
                  : 'За этот месяц утверждённого расчёта пока нет. Следующая выплата запланирована на указанную дату.'}
              </p>
              <div className="portal-payroll-foot">
                <span>День выплаты — {employee.payoutDay} число</span>
                <Link to="/portal/salary">История <ArrowUpRight size={14} /></Link>
              </div>
            </>
          )}
        </section>

        <section className="portal-card">
          <SectionTitle title="Сегодня" hint={formatDate(data.today, { weekday: true })} icon={CalendarDays} />
          {todayEntry ? (
            <div className="todays-entry">
              <span className={`todays-entry-icon entry-${ENTRY_TYPES[todayEntry.type]?.tone || 'neutral'}`}>
                {todayEntry.type === 'work' ? <Clock3 size={20} /> : <Coffee size={20} />}
              </span>
              <div>
                <strong>{ENTRY_TYPES[todayEntry.type]?.label || todayEntry.type}</strong>
                <span>{todayEntry.type === 'work' ? `${formatHours(todayEntry.hours)}${todayEntry.overtimeHours ? ` + ${formatHours(todayEntry.overtimeHours)}` : ''}` : todayEntry.comment || 'Без комментария'}</span>
              </div>
              <Badge tone={ENTRY_TYPES[todayEntry.type]?.tone || 'neutral'}>{ENTRY_TYPES[todayEntry.type]?.short}</Badge>
            </div>
          ) : (
            <div className="portal-empty-mini">
              <span className="mini-empty-icon"><CalendarCheck2 size={18} /></span>
              <div>
                <strong>Отметки пока нет</strong>
                <p>Это нормально, если рабочий день ещё не закрыт.</p>
              </div>
            </div>
          )}
          <div className="portal-mini-actions">
            <Link to="/portal/timesheet" className="portal-mini-link">Открыть календарь <ArrowRight size={14} /></Link>
            <Link to="/portal/profile" className="portal-mini-link">Мой профиль <ArrowRight size={14} /></Link>
          </div>
        </section>

        <section className="portal-card">
          <SectionTitle
            title="Последние отметки"
            hint="свежие записи"
            icon={FileText}
            action={<Link className="link-arrow" to="/portal/timesheet">Табель <ArrowUpRight size={14} /></Link>}
          />
          {data.recentEntries.length === 0 ? (
            <div className="portal-empty-mini"><span className="mini-empty-icon"><CalendarDays size={18} /></span><p>В табеле пока нет записей.</p></div>
          ) : (
            <ul className="portal-entry-list">
              {data.recentEntries.map((entry) => {
                const meta = ENTRY_TYPES[entry.type] || ENTRY_TYPES.work;
                return (
                  <li key={entry.id}>
                    <span className={`timeline-mark timeline-${meta.tone}`}>{meta.short}</span>
                    <div>
                      <strong>{formatDate(entry.date, { weekday: true })}</strong>
                      <span>{meta.label}{entry.comment ? ` · ${entry.comment}` : ''}</span>
                    </div>
                    <span className="portal-entry-value">{entry.type === 'work' ? formatHours(entry.hours) : '—'}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="portal-note-card">
          <span className="portal-note-icon"><Coins size={20} /></span>
          <div>
            <span className="eyebrow">Памятка</span>
            <h3>Выплаты и табель</h3>
            <p>Сотрудник видит только утверждённые расчёты. Вопросы по часам или суммам решает администратор — изменения фиксируются в журнале.</p>
          </div>
          <Link to="/portal/salary" className="btn btn-secondary btn-sm">Мои выплаты</Link>
        </section>
      </div>
    </div>
  );
}
