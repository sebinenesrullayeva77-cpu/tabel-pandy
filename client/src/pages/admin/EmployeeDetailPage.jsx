import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowUpRight, BriefcaseBusiness, Building2, CalendarDays,
  Clock3, KeyRound, Mail, PencilLine, Phone, RotateCcw, ShieldCheck,
  TrendingUp, UserMinus, Wallet
} from 'lucide-react';
import {
  PageHeader, Badge, LoadingBlock, ErrorState, EmptyState, SectionTitle,
  KeyValue, StatCard, Spinner
} from '../../components/UI.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { EmployeeModal } from '../../components/EmployeeModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import {
  formatDate, formatDateTime, formatHours, formatMoney, monthLabel, plural, todayISO
} from '../../lib/format.js';
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, ENTRY_TYPES, PAYROLL_STATUSES, PAYMENT_TYPES } from '../../lib/constants.js';

const TABS = [
  { id: 'overview', label: 'Обзор' },
  { id: 'timesheet', label: 'Табель' },
  { id: 'payroll', label: 'Выплаты' },
  { id: 'salary', label: 'История оклада' }
];

export function EmployeeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [terminateOpen, setTerminateOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [terminateForm, setTerminateForm] = useState({ terminationDate: todayISO(), reason: '' });
  const [actionLoading, setActionLoading] = useState(false);

  useEffect(() => {
    api.get('/departments')
      .then((payload) => setDepartments(payload.departments))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get(`/employees/${id}`)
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
  }, [id, refreshKey]);

  const refresh = (message) => {
    if (message) toast.success(message);
    setRefreshKey((value) => value + 1);
  };

  const terminate = async () => {
    setActionLoading(true);
    try {
      await api.post(`/employees/${id}/terminate`, terminateForm);
      setTerminateOpen(false);
      refresh('Сотрудник уволен, доступ в кабинет закрыт');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось уволить сотрудника');
    } finally {
      setActionLoading(false);
    }
  };

  const restore = async () => {
    setActionLoading(true);
    try {
      await api.post(`/employees/${id}/restore`, {});
      setRestoreOpen(false);
      refresh('Сотрудник восстановлен в штате');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось восстановить сотрудника');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="page-stack">
        <Link to="/admin/employees" className="back-link"><ArrowLeft size={16} /> Все сотрудники</Link>
        <LoadingBlock label="Открываем карточку сотрудника…" rows={8} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="page-stack">
        <Link to="/admin/employees" className="back-link"><ArrowLeft size={16} /> Все сотрудники</Link>
        <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />
      </div>
    );
  }

  const { employee, salaryHistory = [], payrollHistory = [], recentEntries = [], totals, currency } = data;
  const statusMeta = EMPLOYEE_STATUSES[employee.status] || EMPLOYEE_STATUSES.active;
  const isTerminated = employee.status === 'terminated';
  const account = employee.account;
  const paymentType = Number(employee.hourlyRate) > 0 ? 'hourly' : 'salary';

  return (
    <div className="page-stack">
      <Link to="/admin/employees" className="back-link"><ArrowLeft size={16} /> Все сотрудники</Link>

      <section className={`profile-hero ${isTerminated ? 'is-terminated' : ''}`}>
        <div className="profile-hero-main">
          <Avatar name={employee.fullName} size={78} color={employee.departmentColor} />
          <div className="profile-hero-copy">
            <div className="profile-name-row">
              <h1>{employee.fullName}</h1>
              <Badge tone={statusMeta.tone} dot>{statusMeta.label}</Badge>
            </div>
            <p>{employee.position} · {employee.departmentName || 'Без отдела'}</p>
            <div className="profile-meta">
              <span><BriefcaseBusiness size={15} /> {employee.employeeNumber}</span>
              <span><CalendarDays size={15} /> в PANDA с {formatDate(employee.hireDate)}</span>
              {employee.email && <span><Mail size={15} /> {employee.email}</span>}
            </div>
          </div>
        </div>
        <div className="profile-hero-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setEditOpen(true)}>
            <PencilLine size={16} /> Редактировать
          </button>
          {!isTerminated && (
            <button type="button" className="btn btn-danger-ghost" onClick={() => setTerminateOpen(true)}>
              <UserMinus size={16} /> Уволить
            </button>
          )}
          {isTerminated && (
            <button type="button" className="btn btn-secondary" onClick={() => setRestoreOpen(true)}>
              <RotateCcw size={16} /> Восстановить
            </button>
          )}
        </div>
      </section>

      {isTerminated && (
        <div className="alert alert-warning alert-inline">
          <UserMinus size={18} />
          <span>
            Сотрудник уволен {formatDate(employee.terminationDate)}. История табеля и расчётов сохранена,
            доступ в личный кабинет {account?.isActive ? 'всё ещё активен — отключите его в разделе «Доступы».' : 'отключён.'}
          </span>
          {account?.isActive && <Link to="/admin/accounts" className="alert-link">Доступы <ArrowUpRight size={14} /></Link>}
        </div>
      )}

      <div className="tabs">
        {TABS.map((item) => (
          <button key={item.id} type="button" className={tab === item.id ? 'active' : ''} onClick={() => setTab(item.id)}>
            {item.label}
            {item.id === 'payroll' && payrollHistory.length > 0 && <span>{payrollHistory.length}</span>}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="detail-grid">
          <div className="detail-main">
            <section className="card">
              <SectionTitle title="Контакты и занятость" hint="данные сотрудника" icon={BriefcaseBusiness} />
              <dl className="kv-grid">
                <KeyValue label="Телефон">{employee.phone || '—'}</KeyValue>
                <KeyValue label="Рабочий email">{employee.email || '—'}</KeyValue>
                <KeyValue label="Тип занятости">{EMPLOYMENT_TYPES[employee.employmentType] || '—'}</KeyValue>
                <KeyValue label="Тип оплаты">{PAYMENT_TYPES[paymentType] || 'Оклад'}</KeyValue>
                <KeyValue label="Почасовая ставка">{Number(employee.hourlyRate) > 0 ? `${formatMoney(employee.hourlyRate, employee.currency || currency)} / ч` : '—'}</KeyValue>
                <KeyValue label="Отдел">{employee.departmentName || 'Без отдела'}</KeyValue>
                <KeyValue label="Дата приёма">{formatDate(employee.hireDate)}</KeyValue>
                <KeyValue label="Дата увольнения">{employee.terminationDate ? formatDate(employee.terminationDate) : '—'}</KeyValue>
                <KeyValue label="Табельный номер">{employee.employeeNumber}</KeyValue>
                <KeyValue label="День выплаты">{employee.payoutDay} число</KeyValue>
              </dl>
              {employee.notes && (
                <div className="note-box">
                  <span>Заметка администратора</span>
                  <p>{employee.notes}</p>
                </div>
              )}
            </section>

            <section className="card">
              <SectionTitle
                title="Последние отметки"
                hint={`${totals.entries} всего записей`}
                icon={Clock3}
                action={<Link className="link-arrow" to="/admin/timesheet">Открыть табель <ArrowUpRight size={14} /></Link>}
              />
              {recentEntries.length === 0 ? (
                <EmptyState icon={Clock3} title="Записей пока нет" description="Отметьте рабочие дни в разделе «Табель»." compact />
              ) : (
                <div className="timeline-list">
                  {recentEntries.slice(0, 8).map((entry) => {
                    const meta = ENTRY_TYPES[entry.type] || ENTRY_TYPES.work;
                    return (
                      <div key={entry.id} className="timeline-row">
                        <span className={`timeline-mark timeline-${meta.tone}`}>{meta.short}</span>
                        <div>
                          <strong>{formatDate(entry.date, { weekday: true })}</strong>
                          <span>{meta.label}{entry.comment ? ` · ${entry.comment}` : ''}</span>
                        </div>
                        <span className="timeline-value">
                          {entry.type === 'work' ? formatHours(entry.hours) : '—'}
                          {entry.overtimeHours > 0 && <small>+{formatHours(entry.overtimeHours)}</small>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <aside className="detail-side">
            <section className="card salary-highlight">
              <span className="salary-highlight-label">Текущий оклад</span>
              <strong>{formatMoney(employee.baseSalary, employee.currency || currency)}</strong>
              <span className="salary-highlight-note">НДФЛ {employee.taxRate}% · выплата {employee.payoutDay} числа</span>
              {Number(employee.hourlyRate) > 0 && (
                <span className="salary-highlight-note">Почасовая ставка: {formatMoney(employee.hourlyRate, employee.currency || currency)} / ч</span>
              )}
              <button type="button" className="btn btn-light btn-sm" onClick={() => setEditOpen(true)}>Изменить оклад</button>
            </section>

            <section className="card">
              <SectionTitle title="Доступ в кабинет" icon={ShieldCheck} />
              {account ? (
                <div className="account-detail">
                  <span className={`account-state-dot ${account.isActive ? 'active' : ''}`} />
                  <div>
                    <strong>{account.isActive ? 'Активен' : 'Отключён'}</strong>
                    <span>{account.email}</span>
                    <small>
                      {account.lastLoginAt ? `Последний вход: ${formatDateTime(account.lastLoginAt)}` : 'Ещё не входил в систему'}
                    </small>
                  </div>
                  <Link to="/admin/accounts" className="icon-button" title="Управлять доступом"><ArrowUpRight size={16} /></Link>
                </div>
              ) : (
                <div className="account-detail is-empty">
                  <span className="account-state-dot" />
                  <div>
                    <strong>Личный кабинет не создан</strong>
                    <span>Сотрудник не видит свой табель и выплаты.</span>
                  </div>
                  <Link to={`/admin/accounts?employee=${employee.id}`} className="btn btn-secondary btn-sm">
                    <KeyRound size={14} /> Создать
                  </Link>
                </div>
              )}
            </section>

            <section className="card">
              <SectionTitle title="За всё время" icon={TrendingUp} />
              <div className="side-stats">
                <span><strong>{formatHours(totals.hours)}</strong><small>рабочих часов</small></span>
                <span><strong>{formatHours(totals.overtime)}</strong><small>переработки</small></span>
                <span><strong>{totals.entries}</strong><small>{plural(totals.entries, 'запись', 'записи', 'записей')}</small></span>
              </div>
            </section>
          </aside>
        </div>
      )}

      {tab === 'timesheet' && (
        <section className="card">
          <SectionTitle
            title="История табеля"
            hint="последние 12 отметок"
            icon={CalendarDays}
            action={<Link className="btn btn-secondary btn-sm" to="/admin/timesheet">Открыть месячный табель <ArrowUpRight size={14} /></Link>}
          />
          {recentEntries.length === 0 ? (
            <EmptyState icon={CalendarDays} title="Отметок ещё нет" description="Добавьте рабочие дни сотрудника в месячном табеле." compact />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Дата</th><th>Тип</th><th>Часы</th><th>Переработка</th><th>Комментарий</th></tr>
                </thead>
                <tbody>
                  {recentEntries.map((entry) => {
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
      )}

      {tab === 'payroll' && (
        <section className="card">
          <SectionTitle title="История выплат" hint="последние 12 расчётов" icon={Wallet} />
          {payrollHistory.length === 0 ? (
            <EmptyState icon={Wallet} title="Расчётов пока нет" description="Сформируйте зарплату в разделе «Зарплата»." compact />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Период</th><th>Статус</th><th className="numeric">Начислено</th><th className="numeric">НДФЛ</th><th className="numeric">К выплате</th></tr>
                </thead>
                <tbody>
                  {payrollHistory.map((item) => {
                    const meta = PAYROLL_STATUSES[item.status] || PAYROLL_STATUSES.draft;
                    return (
                      <tr key={item.id}>
                        <td><strong>{monthLabel(item.period)}</strong></td>
                        <td><Badge tone={meta.tone} dot>{meta.label}</Badge></td>
                        <td className="numeric">{formatMoney(item.gross, currency)}</td>
                        <td className="numeric">{formatMoney(item.tax, currency)}</td>
                        <td className="numeric"><strong>{formatMoney(item.net, currency)}</strong></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'salary' && (
        <section className="card">
          <SectionTitle title="История оклада" hint={`${salaryHistory.length} ${plural(salaryHistory.length, 'изменение', 'изменения', 'изменений')}`} icon={TrendingUp} />
          {salaryHistory.length === 0 ? (
            <EmptyState icon={Wallet} title="История пуста" description="Изменения оклада будут появляться здесь автоматически." compact />
          ) : (
            <div className="salary-history">
              {salaryHistory.map((item, index) => (
                <div key={item.id} className={`salary-history-row ${index === 0 ? 'latest' : ''}`}>
                  <span className="salary-history-dot" />
                  <div className="salary-history-copy">
                    <strong>{formatMoney(item.baseSalary, item.currency || currency)}</strong>
                    <span>{item.reason || 'Изменение оклада'}</span>
                  </div>
                  <div className="salary-history-meta">
                    <span>с {formatDate(item.effectiveDate)}</span>
                    <small>{item.createdByEmail ? `изменил ${item.createdByEmail}` : 'первичная запись'}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <EmployeeModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        employee={employee}
        departments={departments}
        currency={currency}
        onSaved={(result, message) => refresh(message)}
      />

      <ConfirmDialog
        open={terminateOpen}
        title="Уволить сотрудника?"
        message={account ? 'Доступ в личный кабинет будет отключён, активные сеансы завершены. История табеля и выплат сохранится.' : 'История табеля и выплат сохранится. Сотрудника можно будет восстановить.'}
        confirmLabel="Уволить"
        onCancel={() => setTerminateOpen(false)}
        onConfirm={terminate}
        loading={actionLoading}
        danger
      >
        <div className="form-stack">
          <label className="field">
            <span className="field-label">Дата увольнения</span>
            <input
              type="date"
              value={terminateForm.terminationDate}
              onChange={(event) => setTerminateForm((previous) => ({ ...previous, terminationDate: event.target.value }))}
              required
            />
          </label>
          <label className="field">
            <span className="field-label">Причина (необязательно)</span>
            <textarea
              rows={2}
              value={terminateForm.reason}
              maxLength={500}
              onChange={(event) => setTerminateForm((previous) => ({ ...previous, reason: event.target.value }))}
              placeholder="Внутренняя заметка"
            />
          </label>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={restoreOpen}
        title="Восстановить сотрудника?"
        message="Сотрудник вернётся в штат с прежними данными. Доступ в личный кабинет нужно будет включить отдельно в разделе «Доступы»."
        confirmLabel="Восстановить"
        onCancel={() => setRestoreOpen(false)}
        onConfirm={restore}
        loading={actionLoading}
      />
    </div>
  );
}
