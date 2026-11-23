import { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck, BriefcaseBusiness, CalendarDays, Check, Clock, Copy, KeyRound,
  Mail, Phone, ShieldCheck, UserRound, Wallet
} from 'lucide-react';
import { Modal } from './Modal.jsx';
import { Spinner } from './UI.jsx';
import { api } from '../lib/api.js';
import { todayISO } from '../lib/format.js';
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, PAYMENT_TYPES } from '../lib/constants.js';

const emptyForm = () => ({
  fullName: '',
  employeeNumber: '',
  email: '',
  phone: '',
  position: '',
  departmentId: '',
  hireDate: todayISO(),
  terminationDate: '',
  status: 'active',
  employmentType: 'full',
  paymentType: 'salary',
  baseSalary: '',
  hourlyRate: '',
  taxRate: '13',
  payoutDay: '10',
  notes: '',
  createAccount: false,
  accountEmail: '',
  accountPassword: '',
  salaryEffectiveDate: todayISO(),
  salaryReason: ''
});

function fromEmployee(employee) {
  if (!employee) return emptyForm();
  return {
    fullName: employee.fullName || '',
    employeeNumber: employee.employeeNumber || '',
    email: employee.email || '',
    phone: employee.phone || '',
    position: employee.position || '',
    departmentId: employee.departmentId ? String(employee.departmentId) : '',
    hireDate: employee.hireDate || todayISO(),
    terminationDate: employee.terminationDate || '',
    status: employee.status || 'active',
    employmentType: employee.employmentType || 'full',
    paymentType: Number(employee.hourlyRate) > 0 ? 'hourly' : 'salary',
    baseSalary: String(employee.baseSalary ?? ''),
    hourlyRate: String(employee.hourlyRate ?? ''),
    taxRate: String(employee.taxRate ?? '13'),
    payoutDay: String(employee.payoutDay ?? '10'),
    notes: employee.notes || '',
    createAccount: false,
    accountEmail: employee.email || '',
    accountPassword: '',
    salaryEffectiveDate: todayISO(),
    salaryReason: ''
  };
}

function Field({ label, hint, icon: Icon, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {Icon ? (
        <span className="input-with-icon">
          <Icon size={17} />
          {children}
        </span>
      ) : children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function CredentialsCard({ email, password }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Email: ${email}\nПароль: ${password}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="credentials-card">
      <span className="credentials-icon"><KeyRound size={22} /></span>
      <div>
        <h3>Временный доступ создан</h3>
        <p>Передайте сотруднику эти данные по защищённому каналу. При первом входе система попросит сменить пароль.</p>
        <dl className="credentials-list">
          <div><dt>Email</dt><dd>{email}</dd></div>
          <div><dt>Временный пароль</dt><dd><code>{password}</code></dd></div>
        </dl>
        <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Скопировано' : 'Скопировать доступ'}
        </button>
      </div>
    </div>
  );
}

export function EmployeeModal({ open, onClose, employee = null, departments = [], currency = 'RUB', onSaved }) {
  const editing = Boolean(employee);
  const [form, setForm] = useState(() => fromEmployee(employee));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [credentials, setCredentials] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm(fromEmployee(employee));
    setError('');
    setCredentials(null);
    setSubmitting(false);
  }, [open, employee]);

  const departmentOptions = useMemo(
    () => [...departments].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [departments]
  );

  const update = (key, value) => {
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      if (key === 'status' && value === 'terminated' && !previous.terminationDate) {
        next.terminationDate = todayISO();
      }
      if (key === 'email' && !previous.accountEmail) {
        next.accountEmail = value;
      }
      return next;
    });
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.status === 'terminated' && !form.terminationDate) {
      setError('Укажите дату увольнения');
      return;
    }
    setSubmitting(true);
    try {
      if (editing) {
        const payload = {
          fullName: form.fullName,
          employeeNumber: form.employeeNumber,
          email: form.email,
          phone: form.phone,
          position: form.position,
          departmentId: form.departmentId ? Number(form.departmentId) : null,
          hireDate: form.hireDate,
          status: form.status,
          terminationDate: form.status === 'terminated' ? form.terminationDate : null,
          employmentType: form.employmentType,
          baseSalary: Number(form.baseSalary || 0),
          hourlyRate: form.paymentType === 'hourly' ? Number(form.hourlyRate || 0) : 0,
          paymentType: form.paymentType === 'hourly' ? 'hourly' : 'salary',
          taxRate: Number(form.taxRate || 0),
          payoutDay: Number(form.payoutDay || 1),
          notes: form.notes
        };
        if (Number(form.baseSalary || 0) !== Number(employee.baseSalary || 0)) {
          payload.salaryEffectiveDate = form.salaryEffectiveDate || todayISO();
          payload.salaryReason = form.salaryReason;
        }
        const result = await api.patch(`/employees/${employee.id}`, payload);
        onSaved?.(result, 'Данные сотрудника обновлены');
        onClose?.();
      } else {
        const payload = {
          fullName: form.fullName,
          employeeNumber: form.employeeNumber || undefined,
          email: form.email,
          phone: form.phone,
          position: form.position,
          departmentId: form.departmentId ? Number(form.departmentId) : null,
          hireDate: form.hireDate,
          status: form.status,
          terminationDate: form.status === 'terminated' ? form.terminationDate : undefined,
          employmentType: form.employmentType,
          baseSalary: Number(form.baseSalary || 0),
          hourlyRate: form.paymentType === 'hourly' ? Number(form.hourlyRate || 0) : 0,
          paymentType: form.paymentType === 'hourly' ? 'hourly' : 'salary',
          taxRate: Number(form.taxRate || 0),
          payoutDay: Number(form.payoutDay || 1),
          notes: form.notes,
          createAccount: form.createAccount
        };
        if (form.createAccount) {
          payload.accountEmail = form.accountEmail || form.email;
          if (form.accountPassword) payload.accountPassword = form.accountPassword;
        }
        const result = await api.post('/employees', payload);
        onSaved?.(result, 'Сотрудник добавлен в команду');
        if (result.temporaryPassword) {
          setCredentials({ email: result.accountEmail, password: result.temporaryPassword });
        } else {
          onClose?.();
        }
      }
    } catch (requestError) {
      setError(requestError.message || 'Не удалось сохранить данные');
    } finally {
      setSubmitting(false);
    }
  };

  const salaryChanged = editing && Number(form.baseSalary || 0) !== Number(employee.baseSalary || 0);
  const hasAccount = Boolean(editing && employee?.account);

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={credentials ? 'Доступ готов' : (editing ? 'Карточка сотрудника' : 'Новый сотрудник')}
      description={credentials ? null : (editing ? 'Обновите данные, отдел, оплату или статус.' : 'Добавьте человека в штат PANDA и при необходимости сразу создайте доступ.')}
      icon={credentials ? ShieldCheck : UserRound}
      size="lg"
      dismissible={!submitting}
      footer={credentials ? (
        <button type="button" className="btn btn-primary" onClick={onClose}>Готово</button>
      ) : (
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>Отмена</button>
          <button type="submit" form="employee-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? <Spinner size={17} /> : <BadgeCheck size={17} />}
            {submitting ? 'Сохраняем…' : (editing ? 'Сохранить изменения' : 'Добавить сотрудника')}
          </button>
        </>
      )}
    >
      {credentials ? (
        <CredentialsCard email={credentials.email} password={credentials.password} />
      ) : (
        <form id="employee-form" className="form-stack" onSubmit={submit}>
          {error && <div className="alert alert-error" role="alert">{error}</div>}

          <section className="form-section">
            <div className="form-section-head">
              <h3>Личные данные</h3>
              <span>Основная информация о сотруднике</span>
            </div>
            <div className="form-grid">
              <Field label="ФИО" className="span-2">
                <input value={form.fullName} onChange={(event) => update('fullName', event.target.value)} required minLength={2} placeholder="Например, Анна Волкова" />
              </Field>
              <Field label="Табельный номер" hint={editing ? 'Можно изменить при необходимости' : 'Оставьте пустым — номер создастся автоматически'}>
                <input value={form.employeeNumber} onChange={(event) => update('employeeNumber', event.target.value)} placeholder="PAN-011" />
              </Field>
              <Field label="Статус">
                <select value={form.status} onChange={(event) => update('status', event.target.value)}>
                  {Object.entries(EMPLOYEE_STATUSES).map(([value, meta]) => (
                    <option key={value} value={value}>{meta.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Рабочий email" icon={Mail}>
                <input type="email" value={form.email} onChange={(event) => update('email', event.target.value)} placeholder="name@panda.ru" />
              </Field>
              <Field label="Телефон" icon={Phone}>
                <input value={form.phone} onChange={(event) => update('phone', event.target.value)} placeholder="+7 999 000-00-00" />
              </Field>
              <Field label="Дата приёма" icon={CalendarDays}>
                <input type="date" value={form.hireDate} onChange={(event) => update('hireDate', event.target.value)} required />
              </Field>
              {form.status === 'terminated' && (
                <Field label="Дата увольнения" icon={CalendarDays}>
                  <input type="date" value={form.terminationDate} onChange={(event) => update('terminationDate', event.target.value)} required />
                </Field>
              )}
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-head">
              <h3>Роль в команде</h3>
              <span>Должность, отдел и формат занятости</span>
            </div>
            <div className="form-grid">
              <Field label="Должность" className="span-2" icon={BriefcaseBusiness}>
                <input value={form.position} onChange={(event) => update('position', event.target.value)} required placeholder="Например, Product Designer" />
              </Field>
              <Field label="Отдел">
                <select value={form.departmentId} onChange={(event) => update('departmentId', event.target.value)}>
                  <option value="">Без отдела</option>
                  {departmentOptions.map((department) => (
                    <option key={department.id} value={department.id}>{department.name}</option>
                  ))}
                </select>
              </Field>
              <Field label="Тип занятости">
                <select value={form.employmentType} onChange={(event) => update('employmentType', event.target.value)}>
                  {Object.entries(EMPLOYMENT_TYPES).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Заметки" className="span-2">
                <textarea rows={2} value={form.notes} onChange={(event) => update('notes', event.target.value)} placeholder="Внутренние примечания, не видны сотруднику в табеле" />
              </Field>
            </div>
          </section>

          <section className="form-section">
            <div className="form-section-head">
              <h3>Оклад и выплаты</h3>
              <span>Суммы в {currency}</span>
            </div>
            <div className="form-grid">
              <Field label="Тип оплаты">
                <select value={form.paymentType} onChange={(event) => update('paymentType', event.target.value)}>
                  {Object.entries(PAYMENT_TYPES).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </select>
              </Field>
              {form.paymentType === 'hourly' ? (
                <Field label="Почасовая ставка, ₽/ч" icon={Clock}>
                  <input type="number" min="0" step="50" value={form.hourlyRate} onChange={(event) => update('hourlyRate', event.target.value)} placeholder="0" />
                </Field>
              ) : (
                <Field label={`Оклад, ${currency}`} icon={Wallet}>
                  <input type="number" min="0" step="1000" value={form.baseSalary} onChange={(event) => update('baseSalary', event.target.value)} placeholder="0" />
                </Field>
              )}
              <Field label="Ставка НДФЛ, %">
                <input type="number" min="0" max="100" step="1" value={form.taxRate} onChange={(event) => update('taxRate', event.target.value)} />
              </Field>
              <Field label="День выплаты" hint="Используется в напоминаниях и личном кабинете">
                <input type="number" min="1" max="31" value={form.payoutDay} onChange={(event) => update('payoutDay', event.target.value)} />
              </Field>
              {salaryChanged && (
                <>
                  <Field label="Оклад действует с" icon={CalendarDays}>
                    <input type="date" value={form.salaryEffectiveDate} onChange={(event) => update('salaryEffectiveDate', event.target.value)} />
                  </Field>
                  <Field label="Причина изменения" className="span-2">
                    <input value={form.salaryReason} onChange={(event) => update('salaryReason', event.target.value)} placeholder="Например, ежегодная индексация" />
                  </Field>
                </>
              )}
            </div>
          </section>

          {!editing && (
            <section className="form-section">
              <div className="form-section-head">
                <h3>Доступ в личный кабинет</h3>
                <span>Email и временный пароль для входа сотрудника</span>
              </div>
              <label className="switch-row">
                <input type="checkbox" checked={form.createAccount} onChange={(event) => update('createAccount', event.target.checked)} />
                <span className="switch-ui" />
                <span>
                  <strong>Создать учётную запись</strong>
                  <small>Сотрудник увидит свой табель и утверждённые выплаты</small>
                </span>
              </label>
              {form.createAccount && (
                <div className="form-grid form-grid-compact">
                  <Field label="Email для входа" icon={Mail} hint="Если не указан, используется рабочий email">
                    <input type="email" value={form.accountEmail} onChange={(event) => update('accountEmail', event.target.value)} placeholder={form.email || 'name@panda.ru'} />
                  </Field>
                  <Field label="Пароль" icon={KeyRound} hint="Оставьте пустым — сгенерируем надёжный временный пароль">
                    <input type="text" value={form.accountPassword} onChange={(event) => update('accountPassword', event.target.value)} placeholder="Минимум 10 символов" autoComplete="new-password" />
                  </Field>
                </div>
              )}
            </section>
          )}

          {hasAccount && (
            <div className={`account-summary ${employee.account.isActive ? '' : 'is-disabled'}`}>
              <span className="account-summary-icon"><ShieldCheck size={19} /></span>
              <div>
                <strong>{employee.account.isActive ? 'Доступ в кабинет активен' : 'Доступ в кабинет отключён'}</strong>
                <span>{employee.account.email}{employee.account.mustChangePassword ? ' · ожидает смены временного пароля' : ''}</span>
              </div>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
