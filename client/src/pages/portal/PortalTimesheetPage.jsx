import { useEffect, useState } from 'react';
import {
  CalendarDays, Clock3, LockKeyhole, Palmtree, Printer, ShieldCheck, TrendingUp
} from 'lucide-react';
import {
  Badge, ErrorState, LoadingBlock, ProgressBar, SectionTitle
} from '../../components/UI.jsx';
import { CalendarMonth } from '../../components/CalendarMonth.jsx';
import { MonthPicker } from '../../components/MonthPicker.jsx';
import { api } from '../../lib/api.js';
import {
  currentMonth, formatDate, formatHours, monthLabel, plural
} from '../../lib/format.js';
import { ENTRY_TYPES, PAYROLL_STATUSES } from '../../lib/constants.js';

export function PortalTimesheetPage() {
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get(`/portal/timesheet?month=${month}`)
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

  const entryRows = data ? Object.values(data.entries).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const attendance = data && data.plannedHours > 0 ? Math.min(100, Math.round((data.totals.hours / data.plannedHours) * 100)) : 0;
  const payrollMeta = data?.payrollStatus ? PAYROLL_STATUSES[data.payrollStatus] : null;

  return (
    <div className="portal-page">
      <header className="portal-page-head">
        <div>
          <span className="eyebrow">Личный табель</span>
          <h1>Мой табель</h1>
          <p>{data ? `${data.employee.position} · ${data.employee.departmentName || 'Без отдела'}` : 'Рабочее время и отсутствия'}</p>
        </div>
        <div className="portal-page-actions">
          <MonthPicker month={month} onChange={setMonth} allowFuture={false} />
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> Печать
          </button>
        </div>
      </header>

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}
      {loading && !data && <LoadingBlock label="Загружаем ваш табель…" rows={8} />}

      {data && (
        <>
          {data.locked && (
            <div className="portal-lock-banner">
              <span className="portal-lock-icon"><LockKeyhole size={19} /></span>
              <div>
                <strong>Табель закрыт</strong>
                <p>
                  Расчёт за {monthLabel(month).toLowerCase()} {payrollMeta ? `«${payrollMeta.label.toLowerCase()}»` : 'утверждён'}.
                  Изменения вносит администратор при необходимости.
                </p>
              </div>
              <Badge tone="success" dot>Зафиксирован</Badge>
            </div>
          )}

          <div className="portal-summary-strip">
            <div className="portal-summary-main">
              <span className="eyebrow">Отработано за {monthLabel(month).toLowerCase()}</span>
              <strong>{formatHours(data.totals.hours)}</strong>
              <div className="portal-progress-row">
                <ProgressBar value={attendance} tone={attendance >= 90 ? 'green' : 'amber'} />
                <span>{attendance}% плана</span>
              </div>
              <small>{data.totals.workedDays} из {data.plannedDays} {plural(data.plannedDays, 'рабочего дня', 'рабочих дней', 'рабочих дней')} · норма {formatHours(data.plannedHours)}</small>
            </div>
            <div className="portal-summary-metrics">
              <span><Clock3 size={17} /><strong>{formatHours(data.totals.overtimeHours)}</strong><small>переработки</small></span>
              <span><Palmtree size={17} /><strong>{data.totals.vacationDays}</strong><small>отпуск</small></span>
              <span><TrendingUp size={17} /><strong>{data.totals.missingDays}</strong><small>без отметки</small></span>
              <span><CalendarDays size={17} /><strong>{data.totals.businessTripDays}</strong><small>командировки</small></span>
            </div>
          </div>

          <div className="portal-timesheet-layout">
            <section className="portal-card portal-calendar-card printable-area">
              <SectionTitle
                title={monthLabel(month)}
                hint={`${data.workdays} ${plural(data.workdays, 'рабочий день', 'рабочих дня', 'рабочих дней')}`}
                icon={CalendarDays}
                action={<Badge tone={data.locked ? 'success' : 'neutral'}>{data.locked ? 'Закрыт' : 'Открыт'}</Badge>}
              />
              <CalendarMonth month={month} days={data.days} entries={data.entries} />
            </section>

            <aside className="portal-timesheet-side">
              <section className="portal-card">
                <SectionTitle title="Состав месяца" icon={ShieldCheck} />
                <div className="portal-breakdown-list">
                  <span><i className="legend-dot legend-success" /> Рабочие дни <strong>{data.totals.workedDays}</strong></span>
                  <span><i className="legend-dot legend-info" /> Отпуск <strong>{data.totals.vacationDays}</strong></span>
                  <span><i className="legend-dot legend-warning" /> Больничный <strong>{data.totals.sickDays}</strong></span>
                  <span><i className="legend-dot legend-purple" /> Командировки <strong>{data.totals.businessTripDays}</strong></span>
                  <span><i className="legend-dot legend-danger" /> Прогулы <strong>{data.totals.absentDays}</strong></span>
                  {data.totals.missingDays > 0 && (
                    <span><i className="legend-dot legend-muted" /> Без отметки <strong>{data.totals.missingDays}</strong></span>
                  )}
                </div>
              </section>

              <section className="portal-card portal-hint-card">
                <span className="portal-note-icon"><ShieldCheck size={19} /></span>
                <div>
                  <strong>Данные вносит администратор</strong>
                  <p>Если отметка неверна, сообщите руководителю или администратору. Самостоятельное редактирование табеля недоступно.</p>
                </div>
              </section>
            </aside>
          </div>

          <section className="portal-card">
            <SectionTitle title="Отметки месяца" hint={`${entryRows.length} ${plural(entryRows.length, 'запись', 'записи', 'записей')}`} icon={CalendarDays} />
            {entryRows.length === 0 ? (
              <p className="muted-text portal-empty-text">За этот месяц отметок пока нет.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table portal-table">
                  <thead>
                    <tr><th>Дата</th><th>Тип</th><th>Часы</th><th>Переработка</th><th>Комментарий</th></tr>
                  </thead>
                  <tbody>
                    {entryRows.map((entry) => {
                      const meta = ENTRY_TYPES[entry.type] || ENTRY_TYPES.work;
                      return (
                        <tr key={entry.id}>
                          <td><strong>{formatDate(entry.date, { weekday: true })}</strong></td>
                          <td><Badge tone={meta.tone}>{meta.label}</Badge></td>
                          <td>{entry.type === 'work' ? formatHours(entry.hours) : '—'}</td>
                          <td>{entry.overtimeHours > 0 ? `+${formatHours(entry.overtimeHours)}` : '—'}</td>
                          <td className="muted-cell">{entry.comment || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="portal-inline-note">
            <span>Данные защищены. Видны только вам и администратору PANDA.</span>
            <span>По вопросам выплат: {data.employee.departmentName || 'администратор'}.</span>
          </div>
        </>
      )}
    </div>
  );
}
