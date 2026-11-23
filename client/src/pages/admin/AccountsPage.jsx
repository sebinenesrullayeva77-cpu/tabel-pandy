import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle, CheckCircle2, Copy, KeyRound, LockKeyhole, Mail, PencilLine,
  Plus, RotateCcw, Search, ShieldCheck, ShieldOff, Trash2, Unlock,
  UserCog, Users, X
} from 'lucide-react';
import {
  PageHeader, Badge, LoadingBlock, ErrorState, EmptyState, SectionTitle, Spinner
} from '../../components/UI.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { Modal, ConfirmDialog } from '../../components/Modal.jsx';
import { CredentialsCard } from '../../components/EmployeeModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { api } from '../../lib/api.js';
import { formatDateTime, plural } from '../../lib/format.js';

function accountStatus(account) {
  const locked = account.lockedUntil && new Date(account.lockedUntil) > new Date();
  if (locked) return { label: 'Заблокирован', tone: 'danger' };
  if (!account.isActive) return { label: 'Отключён', tone: 'neutral' };
  if (account.mustChangePassword) return { label: 'Нужна смена пароля', tone: 'warning' };
  return { label: 'Активен', tone: 'success' };
}

function AccountModal({ open, onClose, account = null, employees = [], presetEmployeeId = null, onSaved }) {
  const editing = Boolean(account);
  const [form, setForm] = useState({ role: 'employee', employeeId: '', email: '', password: '', mustChangePassword: true });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const presetEmployee = presetEmployeeId ? employees.find((item) => String(item.id) === String(presetEmployeeId)) : null;
    setForm({
      role: account?.role || 'employee',
      employeeId: account?.employeeId ? String(account.employeeId) : (presetEmployee ? String(presetEmployee.id) : ''),
      email: account?.email || presetEmployee?.email || '',
      password: '',
      mustChangePassword: true
    });
    setError('');
    setSubmitting(false);
  }, [open, account, presetEmployeeId, employees]);

  const update = (key, value) => {
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      if (key === 'employeeId') {
        const employee = employees.find((item) => String(item.id) === String(value));
        if (employee?.email && !previous.email) next.email = employee.email;
      }
      return next;
    });
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      if (editing) {
        const result = await api.patch(`/users/${account.id}`, { email: form.email });
        onSaved?.(result, 'Email доступа обновлён', null);
        onClose?.();
      } else {
        const result = await api.post('/users', {
          role: form.role,
          employeeId: form.role === 'employee' ? Number(form.employeeId) : null,
          email: form.email,
          password: form.password || null,
          mustChangePassword: form.mustChangePassword
        });
        onSaved?.(result, 'Доступ создан', result.temporaryPassword ? { email: result.account.email, password: result.temporaryPassword } : null);
        if (!result.temporaryPassword) onClose?.();
      }
    } catch (requestError) {
      setError(requestError.message || 'Не удалось сохранить доступ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={editing ? 'Изменить доступ' : 'Новый доступ'}
      description={editing ? 'Измените email для входа в систему.' : 'Создайте учётную запись администратора или сотрудника.'}
      icon={editing ? PencilLine : KeyRound}
      dismissible={!submitting}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>Отмена</button>
          <button type="submit" form="account-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? <Spinner size={17} /> : <ShieldCheck size={17} />}
            {submitting ? 'Сохраняем…' : (editing ? 'Сохранить' : 'Создать доступ')}
          </button>
        </>
      )}
    >
      <form id="account-form" className="form-stack" onSubmit={submit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}

        {!editing && (
          <>
            <div className="field">
              <span className="field-label">Тип учётной записи</span>
              <div className="role-options">
                <button
                  type="button"
                  className={`role-option ${form.role === 'employee' ? 'selected' : ''}`}
                  onClick={() => update('role', 'employee')}
                >
                  <Users size={18} />
                  <span><strong>Сотрудник</strong><small>Личный кабинет: табель и выплаты</small></span>
                </button>
                <button
                  type="button"
                  className={`role-option ${form.role === 'admin' ? 'selected' : ''}`}
                  onClick={() => update('role', 'admin')}
                >
                  <UserCog size={18} />
                  <span><strong>Администратор</strong><small>Полный доступ к системе</small></span>
                </button>
              </div>
            </div>

            {form.role === 'employee' && (
              <label className="field">
                <span className="field-label">Сотрудник</span>
                <select value={form.employeeId} onChange={(event) => update('employeeId', event.target.value)} required>
                  <option value="">Выберите сотрудника без доступа</option>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.fullName} · {employee.departmentName || 'без отдела'}
                    </option>
                  ))}
                </select>
                {!employees.length && <span className="field-hint">Все активные сотрудники уже имеют доступ.</span>}
              </label>
            )}
          </>
        )}

        <label className="field">
          <span className="field-label">Email для входа</span>
          <span className="input-with-icon">
            <Mail size={17} />
            <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} required placeholder="name@panda.ru" />
          </span>
        </label>

        {!editing && (
          <>
            <label className="field">
              <span className="field-label">Начальный пароль</span>
              <span className="input-with-icon">
                <LockKeyhole size={17} />
                <input
                  type="text"
                  value={form.password}
                  onChange={(event) => update('password', event.target.value)}
                  placeholder="Оставьте пустым — сгенерируем автоматически"
                  autoComplete="new-password"
                />
              </span>
              <span className="field-hint">Не менее 10 символов, заглавные и строчные латинские буквы, цифра.</span>
            </label>
            <label className="checkbox checkbox-block">
              <input type="checkbox" checked={form.mustChangePassword} onChange={(event) => update('mustChangePassword', event.target.checked)} />
              <span>Потребовать смену пароля при первом входе</span>
            </label>
          </>
        )}
      </form>
    </Modal>
  );
}

export function AccountsPage() {
  const toast = useToast();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [accounts, setAccounts] = useState([]);
  const [summary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [accountModal, setAccountModal] = useState({ open: false, account: null });
  const [credentials, setCredentials] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [resetLoading, setResetLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([api.get('/users'), api.get('/employees?status=active')])
      .then(([accountData, employeeData]) => {
        if (!alive) return;
        setAccounts(accountData.accounts);
        setSummary(accountData.summary);
        setEmployees(employeeData.employees.filter((employee) => !employee.account));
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

  const refresh = (message, newCredentials = null) => {
    if (message) toast.success(message);
    if (newCredentials) setCredentials(newCredentials);
    setRefreshKey((value) => value + 1);
  };

  useEffect(() => {
    const employeeId = searchParams.get('employee');
    if (!employeeId || !employees.length) return;
    const employee = employees.find((item) => String(item.id) === employeeId);
    if (employee) {
      setAccountModal({ open: true, account: null, presetEmployeeId: employee.id });
      setQuery('');
    }
    const next = new URLSearchParams(searchParams);
    next.delete('employee');
    setSearchParams(next, { replace: true });
  }, [employees, searchParams, setSearchParams]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return accounts.filter((account) => {
      if (roleFilter !== 'all' && account.role !== roleFilter) return false;
      if (!term) return true;
      return account.email.toLowerCase().includes(term) ||
        String(account.fullName || '').toLowerCase().includes(term) ||
        String(account.departmentName || '').toLowerCase().includes(term);
    });
  }, [accounts, query, roleFilter]);

  const toggleActive = async (account) => {
    setBusyId(account.id);
    try {
      await api.patch(`/users/${account.id}`, { isActive: !account.isActive });
      toast.success(account.isActive ? 'Доступ отключён, сеансы завершены' : 'Доступ снова активен');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось изменить доступ');
    } finally {
      setBusyId(null);
    }
  };

  const unlock = async (account) => {
    setBusyId(account.id);
    try {
      await api.patch(`/users/${account.id}`, { unlock: true });
      toast.success('Блокировка снята');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось снять блокировку');
    } finally {
      setBusyId(null);
    }
  };

  const resetPassword = async () => {
    if (!resetTarget) return;
    setResetLoading(true);
    try {
      const result = await api.post(`/users/${resetTarget.id}/reset-password`, {});
      setCredentials({ email: resetTarget.email, password: result.temporaryPassword });
      setResetTarget(null);
      toast.success('Временный пароль создан. Старые сеансы завершены.');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось сбросить пароль');
    } finally {
      setResetLoading(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/users/${deleteTarget.id}`);
      setDeleteTarget(null);
      toast.success('Учётная запись удалена');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось удалить учётную запись');
    } finally {
      setDeleteLoading(false);
    }
  };

  const accountStats = summary ? [
    { label: 'Всего доступов', value: summary.total, sub: 'администраторы и сотрудники' },
    { label: 'Сотрудники', value: summary.employees, sub: 'личные кабинеты' },
    { label: 'Активны', value: summary.active, sub: 'могут войти сейчас' },
    { label: 'Требуют внимания', value: (summary.locked || 0) + (summary.mustChange || 0), sub: 'блокировки и пароли' }
  ] : [];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Безопасность"
        title="Доступы"
        description="Учётные записи администраторов и сотрудников. Пароли хранятся только в виде scrypt-хэша."
        actions={(
          <>
            <select className="select-control" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}>
              <option value="all">Все учётные записи</option>
              <option value="employee">Сотрудники</option>
              <option value="admin">Администраторы</option>
            </select>
            <button type="button" className="btn btn-primary" onClick={() => setAccountModal({ open: true, account: null })}>
              <Plus size={17} /> Создать доступ
            </button>
          </>
        )}
      />

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}

      {summary && (
        <div className="kpi-grid kpi-grid-compact">
          {accountStats.map((item) => (
            <article key={item.label} className="mini-stat">
              <span className="mini-stat-label">{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.sub}</small>
            </article>
          ))}
        </div>
      )}

      <section className="card">
        <div className="toolbar">
          <div className="toolbar-search">
            <Search size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Поиск по email или сотруднику…" aria-label="Поиск доступов" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить"><X size={15} /></button>}
          </div>
          <span className="toolbar-note">
            <ShieldCheck size={15} />
            {filtered.length} {plural(filtered.length, 'запись', 'записи', 'записей')}
          </span>
        </div>

        {loading && !accounts.length ? (
          <LoadingBlock label="Загружаем доступы…" rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={query ? Search : KeyRound}
            title={query ? 'Ничего не найдено' : 'Доступов пока нет'}
            description={query ? 'Измените поисковый запрос.' : 'Создайте учётную запись для администратора или сотрудника.'}
            action={!query && <button type="button" className="btn btn-primary btn-sm" onClick={() => setAccountModal({ open: true, account: null })}><Plus size={15} /> Создать доступ</button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="data-table accounts-table">
              <thead>
                <tr>
                  <th>Учётная запись</th>
                  <th>Роль</th>
                  <th>Статус</th>
                  <th>Последний вход</th>
                  <th className="numeric">Пароль</th>
                  <th aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((account) => {
                  const status = accountStatus(account);
                  const isSelf = account.id === user?.id;
                  const locked = account.lockedUntil && new Date(account.lockedUntil) > new Date();
                  return (
                    <tr key={account.id} className={!account.isActive ? 'row-muted' : ''}>
                      <td>
                        <div className="person-cell">
                          <Avatar name={account.fullName || account.email} size={36} />
                          <span>
                            <strong>{account.fullName || account.email}</strong>
                            <small>{account.email}{account.departmentName ? ` · ${account.departmentName}` : ''}</small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <Badge tone={account.role === 'admin' ? 'purple' : 'info'}>
                          {account.role === 'admin' ? 'Администратор' : 'Сотрудник'}
                        </Badge>
                      </td>
                      <td>
                        <span className="cell-stack">
                          <Badge tone={status.tone} dot>{status.label}</Badge>
                          {locked && <small>до {formatDateTime(account.lockedUntil)}</small>}
                        </span>
                      </td>
                      <td className="muted-cell">{account.lastLoginAt ? formatDateTime(account.lastLoginAt) : 'Ещё не входил'}</td>
                      <td className="numeric">
                        <span className="cell-stack align-end">
                          <strong className="password-age">{account.passwordUpdatedAt ? formatDateTime(account.passwordUpdatedAt) : 'Не менялся'}</strong>
                          <small>{account.mustChangePassword ? 'временный' : 'обновлён'}</small>
                        </span>
                      </td>
                      <td>
                        <div className="row-actions">
                          {locked && (
                            <button type="button" className="icon-button" title="Снять блокировку" onClick={() => unlock(account)} disabled={busyId === account.id}>
                              <Unlock size={16} />
                            </button>
                          )}
                          <button type="button" className="icon-button" title="Сбросить пароль" onClick={() => setResetTarget(account)}>
                            <RotateCcw size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            title={account.role === 'admin' ? 'Изменить email' : 'Изменить email доступа'}
                            onClick={() => setAccountModal({ open: true, account })}
                          >
                            <PencilLine size={16} />
                          </button>
                          <button
                            type="button"
                            className={`icon-button ${account.isActive ? 'danger-hover' : ''}`}
                            title={account.isActive ? 'Отключить доступ' : 'Включить доступ'}
                            onClick={() => toggleActive(account)}
                            disabled={isSelf || busyId === account.id}
                          >
                            {account.isActive ? <ShieldOff size={16} /> : <ShieldCheck size={16} />}
                          </button>
                          <button
                            type="button"
                            className="icon-button danger-hover"
                            title="Удалить учётную запись"
                            onClick={() => setDeleteTarget(account)}
                            disabled={isSelf}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-foot">
          <span><LockKeyhole size={14} /> Пароли не отображаются администратору — доступен только сброс.</span>
          {summary?.mustChange > 0 && <span className="text-warning">{summary.mustChange} {plural(summary.mustChange, 'аккаунт ждёт', 'аккаунта ждут', 'аккаунтов ждут')} смены пароля</span>}
        </div>
      </section>

      <div className="info-strip">
        <span><ShieldCheck size={17} /> После 5 неверных попыток учётная запись блокируется на 15 минут.</span>
        <span><AlertTriangle size={17} /> Сброс пароля завершает все активные сеансы.</span>
      </div>

      <AccountModal
        open={accountModal.open}
        onClose={() => setAccountModal({ open: false, account: null })}
        account={accountModal.account}
        employees={employees}
        presetEmployeeId={accountModal.presetEmployeeId}
        onSaved={(result, message, newCredentials) => {
          refresh(message, newCredentials);
          if (newCredentials) setAccountModal({ open: false, account: null });
        }}
      />

      <Modal
        open={Boolean(credentials)}
        onClose={() => setCredentials(null)}
        title="Данные для входа"
        icon={KeyRound}
        footer={<button type="button" className="btn btn-primary" onClick={() => setCredentials(null)}>Готово</button>}
      >
        {credentials && <CredentialsCard email={credentials.email} password={credentials.password} />}
      </Modal>

      <ConfirmDialog
        open={Boolean(resetTarget)}
        title="Сбросить пароль?"
        message={resetTarget ? `Для ${resetTarget.email} будет создан новый временный пароль. Все активные сеансы завершатся.` : ''}
        confirmLabel="Сбросить пароль"
        onCancel={() => setResetTarget(null)}
        onConfirm={resetPassword}
        loading={resetLoading}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Удалить учётную запись?"
        message={deleteTarget ? `Доступ ${deleteTarget.email} будет удалён без возможности восстановления. Данные сотрудника и история выплат сохранятся.` : ''}
        confirmLabel="Удалить доступ"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={remove}
        loading={deleteLoading}
        danger
      />
    </div>
  );
}
