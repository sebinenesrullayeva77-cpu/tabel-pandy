import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, Building2, CalendarCheck2, CalendarDays,
  Clock3, Download, Filter, Search, ShieldCheck, Sparkles, TrendingUp, X
} from 'lucide-react';
import {
  PageHeader, StatCard, Badge, LoadingBlock, ErrorState, EmptyState, Spinner
} from '../../components/UI.jsx';
import { MonthPicker } from '../../components/MonthPicker.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { EntryDrawer } from '../../components/EntryDrawer.jsx';
import { BulkFillModal } from '../../components/BulkFillModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, downloadFile } from '../../lib/api.js';
import { currentMonth, formatHours, monthLabel, plural } from '../../lib/format.js';
import { ENTRY_TYPES, PAYROLL_STATUSES } from '../../lib/constants.js';

const WEEKDAY_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

function dayWeekday(date) {
  return WEEKDAY_SHORT[new Date(`${date}T00:00:00Z`).getUTCDay()];
}

export function TimesheetPage() {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [departmentId, setDepartmentId] = useState('');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [entryTarget, setEntryTarget] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    api.get('/departments')
      .then((payload) => setDepartments(payload.departments))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({ month });
    if (departmentId) params.set('departmentId', departmentId);
    if (search) params.set('search', search);
    api.get(`/timesheets?${params.toString()}`)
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
  }, [month, departmentId, search, refreshKey]);

  const refresh = (message) => {
    if (message) toast.success(message);
    setRefreshKey((value) => value + 1);
  };

  const download = async () => {
    setExporting(true);
    try {
      await downloadFile(`/reports/export?type=timesheet&format=xlsx&month=${month}${departmentId ? `&departmentId=${departmentId}` : ''}`, `panda-timesheet-${month}.xlsx`);
      toast.success('Табель выгружен в Excel');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось выгрузить табель');
    } finally {
      setExporting(false);
    }
  };

  const days = data?.days || [];
  const employees = data?.employees || [];
  const locked = Boolean(data?.locked);
  const payrollStatus = data?.payrollStatus ? PAYROLL_STATUSES[data.payrollStatus] : null;
  const summary = data?.summary;

  const filtered = Boolean(search || departmentId);
  const totalMissing = summary?.missingDays || 0;

  const monthStats = useMemo(() => {
    if (!summary) return [];
    return [
      { label: 'Отработано', value: formatHours(summary.hours), icon: Clock3, tone: 'blue', sub: `${employees.length} ${plural(employees.length, 'сотрудник', 'сотрудника', 'сотрудников')}` },
      { label: 'Переработки', value: formatHours(summary.overtimeHours), icon: TrendingUp, tone: 'amber', sub: 'доплачиваются по коэффициенту' },
      { label: 'Отсутствия', value: (summary.vacationDays || 0) + (summary.sickDays || 0) + (summary.absentDays || 0) + (summary.businessTripDays || 0), icon: CalendarDays, tone: 'rose', sub: 'отпуск, больничный, прогул' },
      { label: 'Без отметки', value: totalMissing, icon: AlertTriangle, tone: totalMissing > 0 ? 'amber' : 'green', sub: totalMissing > 0 ? 'рабочих дней до сегодня' : 'табель заполнен' }
    ];
  }, [summary, employees.length, totalMissing]);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Рабочее время"
        title="Табель"
        description={`Месячная сетка отметок команды. ${monthLabel(month)} · ${data?.workdays || 0} рабочих дней.`}
        actions={(
          <>
            <MonthPicker month={month} onChange={setMonth} />
            <button type="button" className="btn btn-secondary" onClick={download} disabled={exporting}>
              {exporting ? <Spinner size={16} /> : <Download size={16} />} Excel
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setBulkOpen(true)} disabled={locked}>
              <Sparkles size={17} /> Заполнить месяц
            </button>
          </>
        )}
      />

      {locked && (
        <div className="alert alert-warning alert-inline">
          <ShieldCheck size={18} />
          <span>
            Табель закрыт: период зарплаты {payrollStatus ? `«${payrollStatus.label.toLowerCase()}»` : 'утверждён'}.
            Чтобы изменить отметки, верните расчёт в черновик.
          </span>
          <Link to="/admin/payroll" className="alert-link">Перейти к зарплате <ArrowUpRight size={14} /></Link>
        </div>
      )}

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}
      {loading && !data && <LoadingBlock label="Загружаем табель…" rows={8} />}

      {data && (
        <>
          <div className="kpi-grid kpi-grid-compact">
            {monthStats.map((item) => (
              <StatCard
                key={item.label}
                label={item.label}
                value={item.value}
                icon={item.icon}
                tone={item.tone}
                sub={<span>{item.sub}</span>}
              />
            ))}
          </div>

          <section className="card timesheet-card">
            <div className="toolbar">
              <div className="toolbar-search">
                <Search size={17} />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Найти сотрудника…"
                  aria-label="Поиск по табелю"
                />
                {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить"><X size={15} /></button>}
              </div>
              <div className="toolbar-filters">
                <label className="select-inline">
                  <Building2 size={16} />
                  <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                    <option value="">Все отделы</option>
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>{department.name}</option>
                    ))}
                  </select>
                </label>
                <span className={`lock-indicator ${locked ? 'locked' : 'open'}`}>
                  {locked ? <ShieldCheck size={14} /> : <CalendarCheck2 size={14} />}
                  {locked ? 'Период закрыт' : 'Можно редактировать'}
                </span>
              </div>
            </div>

            {employees.length === 0 ? (
              <EmptyState
                icon={filtered ? Filter : CalendarDays}
                title={filtered ? 'Сотрудники не найдены' : 'Нет сотрудников в этом месяце'}
                description={filtered ? 'Сбросьте поиск или выберите другой отдел.' : 'Добавьте сотрудников в разделе «Сотрудники» — они появятся здесь автоматически.'}
                action={filtered ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setQuery(''); setSearch(''); setDepartmentId(''); }}>Сбросить фильтры</button> : null}
              />
            ) : (
              <>
                <div className="timesheet-scroll">
                  <table className="timesheet-table">
                    <thead>
                      <tr>
                        <th className="ts-person-col">Сотрудник</th>
                        {days.map((day) => (
                          <th
                            key={day.date}
                            className={[
                              day.isWeekend ? 'is-weekend' : '',
                              day.isHoliday ? 'is-holiday' : '',
                              day.isToday ? 'is-today' : ''
                            ].filter(Boolean).join(' ')}
                            title={day.holidayName || undefined}
                          >
                            <span className="ts-day">{day.day}</span>
                            <small>{day.weekdayShort || dayWeekday(day.date)}</small>
                          </th>
                        ))}
                        <th className="ts-total-col">Итого</th>
                      </tr>
                    </thead>
                    <tbody>
                      {employees.map((employee) => (
                        <tr key={employee.id}>
                          <td className="ts-person-col">
                            <div className="ts-person">
                              <Avatar name={employee.fullName} size={34} color={employee.departmentColor} />
                              <div>
                                <Link to={`/admin/employees/${employee.id}`}>{employee.fullName}</Link>
                                <span>{employee.departmentName || 'Без отдела'} · {employee.position}</span>
                              </div>
                            </div>
                          </td>
                          {days.map((day) => {
                            const entry = employee.entries[day.date];
                            const meta = entry ? ENTRY_TYPES[entry.type] : null;
                            const title = entry
                              ? `${meta?.label}: ${entry.type === 'work' ? formatHours(entry.hours) : 'без часов'}${entry.overtimeHours ? `, переработка ${formatHours(entry.overtimeHours)}` : ''}${entry.comment ? ` · ${entry.comment}` : ''}`
                              : `Отметить ${day.date}`;
                            return (
                              <td
                                key={day.date}
                                className={[
                                  'ts-cell',
                                  day.isWeekend ? 'is-weekend' : '',
                                  day.isHoliday ? 'is-holiday' : '',
                                  day.isToday ? 'is-today' : '',
                                  day.isFuture ? 'is-future' : ''
                                ].filter(Boolean).join(' ')}
                              >
                                <button
                                  type="button"
                                  className={`ts-entry ${entry ? `has-entry entry-tone-${meta?.tone}` : ''}`}
                                  onClick={() => setEntryTarget({ employee, date: day.date, entry: entry || null })}
                                  title={title}
                                  aria-label={title}
                                  disabled={locked}
                                >
                                  {entry ? (
                                    <>
                                      <span className="ts-entry-type">{meta?.short}</span>
                                      {entry.type === 'work' && (
                                        <span className="ts-entry-hours">
                                          {Number(entry.hours) % 1 === 0 ? entry.hours : entry.hours.toFixed(2).replace(/0$/, '')}
                                        </span>
                                      )}
                                      {entry.overtimeHours > 0 && <i className="ts-overtime-dot" title={`Переработка ${entry.overtimeHours} ч`} />}
                                    </>
                                  ) : (
                                    <span className="ts-entry-empty">+</span>
                                  )}
                                </button>
                              </td>
                            );
                          })}
                          <td className="ts-total-col">
                            <div className="ts-total">
                              <strong>{formatHours(employee.totals.hours)}</strong>
                              <span>
                                {employee.totals.overtimeHours > 0 && <small className="positive">+{formatHours(employee.totals.overtimeHours)}</small>}
                                {employee.totals.missingDays > 0 && <small className="text-warning">{employee.totals.missingDays} б/о</small>}
                                {employee.totals.overtimeHours === 0 && employee.totals.missingDays === 0 && <small>норма</small>}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="timesheet-foot">
                  <div className="entry-legend">
                    {['work', 'vacation', 'sick', 'business_trip', 'absent'].map((type) => (
                      <span key={type}>
                        <i className={`legend-dot legend-${ENTRY_TYPES[type].tone}`} />
                        {ENTRY_TYPES[type].label}
                      </span>
                    ))}
                    <span><i className="legend-dot legend-amber" /> Переработка</span>
                  </div>
                  <span className="timesheet-hint">Нажмите на день, чтобы поставить или изменить отметку.</span>
                </div>
              </>
            )}
          </section>

          <div className="info-strip">
            <span><ShieldCheck size={17} /> Утверждённая зарплата автоматически закрывает табель от изменений.</span>
            <span><Clock3 size={17} /> Часы сверх нормы отмечайте отдельно — так они попадут в доплату.</span>
            <Link to="/admin/payroll">Рассчитать зарплату <ArrowUpRight size={14} /></Link>
          </div>
        </>
      )}

      <BulkFillModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        month={month}
        employees={data?.employees || []}
        departments={departments}
        workdayHours={data?.settings?.workdayHours || 8}
        onFilled={(result) => refresh(result.message || 'Табель заполнен')}
      />

      <EntryDrawer
        open={Boolean(entryTarget)}
        onClose={() => setEntryTarget(null)}
        employee={entryTarget?.employee}
        date={entryTarget?.date}
        entry={entryTarget?.entry}
        locked={locked}
        workdayHours={data?.settings?.workdayHours || 8}
        onChanged={(result, message) => refresh(message)}
      />
    </div>
  );
}
