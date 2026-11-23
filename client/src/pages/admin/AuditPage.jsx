import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Filter, History,
  KeyRound, RotateCcw, Search, ShieldCheck, UserRound, X
} from 'lucide-react';
import {
  PageHeader, Badge, LoadingBlock, ErrorState, EmptyState, Spinner
} from '../../components/UI.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import { formatDateTime, timeAgo, truncate } from '../../lib/format.js';
import { ACTION_LABELS, ACTION_TONES } from '../../lib/constants.js';

const ENTITY_LABELS = {
  auth: 'Авторизация',
  employee: 'Сотрудник',
  user: 'Учётная запись',
  timesheet: 'Табель',
  timesheet_entry: 'Запись табеля',
  payroll_period: 'Период зарплаты',
  payroll_item: 'Строка расчёта',
  department: 'Отдел',
  settings: 'Настройки',
  holiday: 'Календарь',
  report: 'Отчёт',
  session: 'Сеанс',
  system: 'Система'
};

function DetailsPreview({ details }) {
  if (!details) return <span className="muted-text">—</span>;
  if (details.changes) return <span className="details-preview">Изменено: {details.changes.join(', ')}</span>;
  if (details.month) return <span className="details-preview">Период: {details.month}</span>;
  if (details.email) return <span className="details-preview">{details.email}</span>;
  if (details.fullName) return <span className="details-preview">{details.fullName}</span>;
  if (details.name) return <span className="details-preview">{details.name}</span>;
  if (details.fileName) return <span className="details-preview">{details.fileName}</span>;
  const text = JSON.stringify(details);
  return <span className="details-preview">{truncate(text, 70)}</span>;
}

export function AuditPage() {
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0, limit: 25 });
  const [actions, setActions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [entity, setEntity] = useState('');
  const [actor, setActor] = useState('');
  const [actorSearch, setActorSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [expanded, setExpanded] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setActor(actorSearch.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [actorSearch]);

  useEffect(() => {
    api.get('/audit/actions')
      .then((payload) => setActions(payload.actions))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '25' });
    if (action) params.set('action', action);
    if (entity) params.set('entity', entity);
    if (actor) params.set('actor', actor);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    api.get(`/audit?${params.toString()}`)
      .then((payload) => {
        if (!alive) return;
        setLogs(payload.logs);
        setPagination(payload.pagination);
        setError(null);
      })
      .catch((requestError) => {
        if (alive) setError(requestError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [page, action, entity, actor, dateFrom, dateTo, refreshKey]);

  const reset = () => {
    setAction('');
    setEntity('');
    setActorSearch('');
    setActor('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setExpanded(null);
  };

  const hasFilters = Boolean(action || entity || actorSearch || dateFrom || dateTo);

  const entities = useMemo(() => {
    const known = new Set([...Object.keys(ENTITY_LABELS), ...logs.map((log) => log.entity)]);
    return [...known].sort();
  }, [logs]);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Безопасность"
        title="Журнал действий"
        description="Каждое изменение в системе фиксируется: кто, когда, что изменил и с какого IP."
        actions={(
          <button type="button" className="btn btn-secondary" onClick={() => setRefreshKey((value) => value + 1)}>
            <History size={16} /> Обновить
          </button>
        )}
      />

      <div className="audit-summary">
        <span className="audit-summary-icon"><ShieldCheck size={20} /></span>
        <div>
          <strong>{pagination.total.toLocaleString('ru-RU')}</strong>
          <span>записей в журнале</span>
        </div>
        <span className="audit-summary-note">Журнал доступен только администраторам и не очищается автоматически.</span>
      </div>

      <section className="card">
        <div className="audit-filters">
          <div className="toolbar-search">
            <Search size={17} />
            <input value={actorSearch} onChange={(event) => setActorSearch(event.target.value)} placeholder="Автор действия…" aria-label="Поиск по автору" />
            {actorSearch && <button type="button" onClick={() => setActorSearch('')} aria-label="Очистить"><X size={15} /></button>}
          </div>
          <label className="select-inline">
            <Filter size={16} />
            <select value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }}>
              <option value="">Все действия</option>
              {actions.map((item) => (
                <option key={item.action} value={item.action}>
                  {ACTION_LABELS[item.action] || item.action} ({item.count})
                </option>
              ))}
            </select>
          </label>
          <label className="select-inline">
            <select value={entity} onChange={(event) => { setEntity(event.target.value); setPage(1); }}>
              <option value="">Все объекты</option>
              {entities.map((item) => (
                <option key={item} value={item}>{ENTITY_LABELS[item] || item}</option>
              ))}
            </select>
          </label>
          <label className="date-filter">
            <CalendarDays size={15} />
            <input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} aria-label="С даты" />
          </label>
          <span className="date-filter-dash">—</span>
          <label className="date-filter">
            <input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} aria-label="По дату" />
          </label>
          {hasFilters && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={reset}>
              <RotateCcw size={14} /> Сбросить
            </button>
          )}
        </div>

        {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} compact />}
        {loading && !logs.length ? (
          <LoadingBlock label="Загружаем журнал…" rows={8} />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={hasFilters ? Filter : History}
            title={hasFilters ? 'Событий не найдено' : 'Журнал пока пуст'}
            description={hasFilters ? 'Попробуйте изменить фильтры или период.' : 'Первые события появятся после действий в системе.'}
            action={hasFilters ? <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Сбросить фильтры</button> : null}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table audit-table">
                <thead>
                  <tr>
                    <th>Время</th>
                    <th>Автор</th>
                    <th>Действие</th>
                    <th>Объект</th>
                    <th>Детали</th>
                    <th>IP</th>
                    <th aria-label="Подробности" />
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const tone = ACTION_TONES[log.action] || (log.action.includes('delete') ? 'danger' : 'neutral');
                    const isOpen = expanded === log.id;
                    return (
                      <Fragment key={log.id}>
                        <tr className={isOpen ? 'row-expanded' : ''}>
                          <td>
                            <span className="cell-stack">
                              <strong className="audit-time">{formatDateTime(log.createdAt)}</strong>
                              <small>{timeAgo(log.createdAt)}</small>
                            </span>
                          </td>
                          <td>
                            <span className="audit-actor">
                              <span className="audit-actor-icon"><UserRound size={13} /></span>
                              {log.actorName}
                            </span>
                          </td>
                          <td>
                            <Badge tone={tone}>{ACTION_LABELS[log.action] || log.action}</Badge>
                          </td>
                          <td>
                            <span className="cell-stack">
                              <strong>{ENTITY_LABELS[log.entity] || log.entity}</strong>
                              {log.entityId && <small>#{log.entityId}</small>}
                            </span>
                          </td>
                          <td><DetailsPreview details={log.details} /></td>
                          <td className="audit-ip">{log.ip || '—'}</td>
                          <td>
                            <button
                              type="button"
                              className={`icon-button ${isOpen ? 'active' : ''}`}
                              onClick={() => setExpanded(isOpen ? null : log.id)}
                              title="Показать подробности"
                              aria-expanded={isOpen}
                            >
                              <ChevronDown size={16} className={isOpen ? 'rotate-180' : ''} />
                            </button>
                          </td>
                        </tr>
                        {isOpen && (
                          <tr className="audit-detail-row">
                            <td colSpan={7}>
                              <div className="audit-detail">
                                <div className="audit-detail-head">
                                  <strong>Событие #{log.id}</strong>
                                  <span>{formatDateTime(log.createdAt)}</span>
                                </div>
                                {log.details ? (
                                  <pre>{JSON.stringify(log.details, null, 2)}</pre>
                                ) : (
                                  <p>Дополнительных данных нет.</p>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="pagination-bar">
              <span>
                Строки {Math.min((pagination.page - 1) * pagination.limit + 1, pagination.total)}–{Math.min(pagination.page * pagination.limit, pagination.total)} из {pagination.total}
              </span>
              <div className="pagination">
                <button type="button" className="icon-button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} aria-label="Предыдущая страница">
                  <ChevronLeft size={16} />
                </button>
                {Array.from({ length: Math.min(5, pagination.pages) }, (_, index) => {
                  let value = pagination.page - 2 + index;
                  if (pagination.pages <= 5) value = index + 1;
                  else if (pagination.page <= 3) value = index + 1;
                  else if (pagination.page >= pagination.pages - 2) value = pagination.pages - 4 + index;
                  return (
                    <button key={value} type="button" className={pagination.page === value ? 'active' : ''} onClick={() => setPage(value)}>
                      {value}
                    </button>
                  );
                })}
                <button type="button" className="icon-button" onClick={() => setPage((value) => Math.min(pagination.pages, value + 1))} disabled={page >= pagination.pages} aria-label="Следующая страница">
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
