import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight, BadgeRussianRuble, Building2, CalendarDays, CalendarPlus,
  Check, ChevronRight, Cloud, Database, Download, ExternalLink, Globe2,
  KeyRound, Landmark, LockKeyhole, Palette, PencilLine, Plus, RefreshCw,
  Save, Server, Settings2, ShieldCheck, Sparkles, Trash2, Users, Wallet
} from 'lucide-react';
import {
  PageHeader, Badge, LoadingBlock, ErrorState, EmptyState, SectionTitle, Spinner
} from '../../components/UI.jsx';
import { Modal, ConfirmDialog } from '../../components/Modal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, downloadFile } from '../../lib/api.js';
import { currentMonth, formatDate, todayISO } from '../../lib/format.js';

const SECTIONS = [
  { id: 'general', label: 'Компания', icon: Landmark },
  { id: 'payroll', label: 'Расчёты', icon: Wallet },
  { id: 'calendar', label: 'Календарь', icon: CalendarDays },
  { id: 'structure', label: 'Отделы', icon: Building2 },
  { id: 'security', label: 'Система', icon: ShieldCheck }
];

const COLORS = ['#2F7D5B', '#4A7C9B', '#B7793C', '#8A6DA8', '#C05A4B', '#5B8C5A', '#3F7E77', '#6C7A89'];
const CURRENCIES = ['RUB', 'KZT', 'BYN', 'USD', 'EUR', 'UZS', 'KGS', 'AMD', 'GEL'];

function DepartmentModal({ open, onClose, department, employees, onSaved }) {
  const editing = Boolean(department);
  const [form, setForm] = useState({ name: '', color: COLORS[0], headEmployeeId: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm({
      name: department?.name || '',
      color: department?.color || COLORS[0],
      headEmployeeId: department?.headEmployeeId ? String(department.headEmployeeId) : ''
    });
    setError('');
    setSubmitting(false);
  }, [open, department]);

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        name: form.name,
        color: form.color,
        headEmployeeId: form.headEmployeeId ? Number(form.headEmployeeId) : null
      };
      const result = editing
        ? await api.patch(`/departments/${department.id}`, payload)
        : await api.post('/departments', payload);
      onSaved?.(result, editing ? 'Отдел обновлён' : 'Отдел создан');
      onClose?.();
    } catch (requestError) {
      setError(requestError.message || 'Не удалось сохранить отдел');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={editing ? 'Изменить отдел' : 'Новый отдел'}
      description="Название, цвет на дашборде и руководитель."
      icon={Building2}
      dismissible={!submitting}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>Отмена</button>
          <button type="submit" form="department-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? <Spinner size={17} /> : <Check size={17} />}
            {editing ? 'Сохранить' : 'Создать отдел'}
          </button>
        </>
      )}
    >
      <form id="department-form" className="form-stack" onSubmit={submit}>
        {error && <div className="alert alert-error">{error}</div>}
        <label className="field">
          <span className="field-label">Название</span>
          <input value={form.name} onChange={(event) => setForm((previous) => ({ ...previous, name: event.target.value }))} required minLength={2} placeholder="Например, Разработка" />
        </label>
        <div className="field">
          <span className="field-label">Цвет</span>
          <div className="color-options">
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`color-swatch ${form.color === color ? 'active' : ''}`}
                style={{ background: color }}
                onClick={() => setForm((previous) => ({ ...previous, color }))}
                aria-label={`Цвет ${color}`}
              >
                {form.color === color && <Check size={14} />}
              </button>
            ))}
            <label className="color-custom" title="Свой цвет">
              <Palette size={16} />
              <input type="color" value={form.color} onChange={(event) => setForm((previous) => ({ ...previous, color: event.target.value }))} />
            </label>
          </div>
        </div>
        <label className="field">
          <span className="field-label">Руководитель отдела</span>
          <select value={form.headEmployeeId} onChange={(event) => setForm((previous) => ({ ...previous, headEmployeeId: event.target.value }))}>
            <option value="">Не выбран</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>{employee.fullName} · {employee.position}</option>
            ))}
          </select>
        </label>
      </form>
    </Modal>
  );
}

export function SettingsPage() {
  const toast = useToast();
  const [section, setSection] = useState('general');
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [holidays, setHolidays] = useState([]);
  const [holidayYear, setHolidayYear] = useState(Number(currentMonth().slice(0, 4)));
  const [holidayForm, setHolidayForm] = useState({ date: '', name: '', isWorkingDay: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [holidaysLoading, setHolidaysLoading] = useState(false);
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [deptModal, setDeptModal] = useState({ open: false, department: null });
  const [deleteDept, setDeleteDept] = useState(null);
  const [deptDeleting, setDeptDeleting] = useState(false);
  const [holidayDelete, setHolidayDelete] = useState(null);
  const [holidayDeleting, setHolidayDeleting] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [testingGoogle, setTestingGoogle] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get('/settings'),
      api.get('/departments'),
      api.get('/employees?status=all')
    ])
      .then(([settingsData, departmentData, employeeData]) => {
        if (!alive) return;
        setSettings(settingsData);
        setForm({
          companyName: settingsData.settings.companyName,
          companyShort: settingsData.settings.companyShort,
          companyTagline: settingsData.settings.companyTagline,
          currency: settingsData.settings.currency,
          workdayHours: String(settingsData.settings.workdayHours),
          overtimeMultiplier: String(settingsData.settings.overtimeMultiplier),
          taxRate: String(settingsData.settings.taxRate),
          sickPayPercent: String(settingsData.settings.sickPayPercent),
          missingDaysPolicy: settingsData.settings.missingDaysPolicy,
          payoutDay: String(settingsData.settings.payoutDay),
          timezone: settingsData.settings.timezone,
          payrollNote: settingsData.settings.payrollNote || ''
        });
        setDepartments(departmentData.departments);
        setEmployees(employeeData.employees.filter((employee) => employee.status !== 'terminated'));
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

  useEffect(() => {
    let alive = true;
    setHolidaysLoading(true);
    api.get(`/settings/holidays?year=${holidayYear}`)
      .then((payload) => {
        if (alive) setHolidays(payload.holidays);
      })
      .catch((requestError) => {
        if (alive) toast.error(requestError.message || 'Не удалось загрузить календарь');
      })
      .finally(() => {
        if (alive) setHolidaysLoading(false);
      });
    return () => { alive = false; };
  }, [holidayYear, refreshKey]);

  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));

  const dirty = useMemo(() => {
    if (!settings || !form) return false;
    const source = settings.settings;
    return ['companyName', 'companyShort', 'companyTagline', 'currency', 'workdayHours', 'overtimeMultiplier', 'taxRate', 'sickPayPercent', 'missingDaysPolicy', 'payoutDay', 'timezone', 'payrollNote']
      .some((key) => String(form[key] ?? '') !== String(source[key] ?? ''));
  }, [form, settings]);

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      const payload = {
        companyName: form.companyName,
        companyShort: form.companyShort,
        companyTagline: form.companyTagline,
        currency: form.currency,
        workdayHours: Number(form.workdayHours),
        overtimeMultiplier: Number(form.overtimeMultiplier),
        taxRate: Number(form.taxRate),
        sickPayPercent: Number(form.sickPayPercent),
        missingDaysPolicy: form.missingDaysPolicy,
        payoutDay: Number(form.payoutDay),
        timezone: form.timezone,
        payrollNote: form.payrollNote
      };
      const result = await api.patch('/settings', payload);
      setSettings((previous) => ({ ...previous, settings: result.settings }));
      toast.success('Настройки сохранены');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось сохранить настройки');
    } finally {
      setSaving(false);
    }
  };

  const addHoliday = async (event) => {
    event.preventDefault();
    setHolidaySaving(true);
    try {
      await api.post('/settings/holidays', holidayForm);
      setHolidayForm({ date: '', name: '', isWorkingDay: false });
      toast.success('Дата добавлена в календарь');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось добавить дату');
    } finally {
      setHolidaySaving(false);
    }
  };

  const removeHoliday = async () => {
    if (!holidayDelete) return;
    setHolidayDeleting(true);
    try {
      await api.delete(`/settings/holidays/${holidayDelete.id}`);
      setHolidayDelete(null);
      toast.success('Дата удалена из календаря');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось удалить дату');
    } finally {
      setHolidayDeleting(false);
    }
  };

  const removeDepartment = async () => {
    if (!deleteDept) return;
    setDeptDeleting(true);
    try {
      await api.delete(`/departments/${deleteDept.id}`);
      setDeleteDept(null);
      toast.success('Отдел удалён');
      setRefreshKey((value) => value + 1);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось удалить отдел');
    } finally {
      setDeptDeleting(false);
    }
  };

  const downloadBackup = async () => {
    setBackingUp(true);
    try {
      await downloadFile('/settings/backup', `panda-backup-${todayISO()}.db`);
      toast.success('Резервная копия сохранена');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось скачать резервную копию');
    } finally {
      setBackingUp(false);
    }
  };

  const testGoogle = async () => {
    setTestingGoogle(true);
    try {
      const result = await api.post('/reports/google/test', {});
      toast.success(`Google доступен: ${result.serviceAccountEmail}`);
    } catch (requestError) {
      toast.error(requestError.message || 'Google Sheets недоступен');
    } finally {
      setTestingGoogle(false);
    }
  };

  if (loading && !form) {
    return (
      <div className="page-stack">
        <PageHeader eyebrow="Система" title="Настройки" />
        <LoadingBlock label="Загружаем настройки…" rows={7} />
      </div>
    );
  }

  if (error && !form) {
    return (
      <div className="page-stack">
        <PageHeader eyebrow="Система" title="Настройки" />
        <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />
      </div>
    );
  }

  if (!form || !settings) return null;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Система"
        title="Настройки"
        description="Правила расчётов, структура компании и производственный календарь."
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={downloadBackup} disabled={backingUp}>
              {backingUp ? <Spinner size={16} /> : <Database size={16} />}
              Резервная копия
            </button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={saving || !dirty}>
              {saving ? <Spinner size={16} /> : <Save size={16} />}
              {saving ? 'Сохраняем…' : (dirty ? 'Сохранить' : 'Сохранено')}
            </button>
          </>
        )}
      />

      <div className="settings-shell">
        <nav className="settings-nav" aria-label="Разделы настроек">
          {SECTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={section === item.id ? 'active' : ''}
                onClick={() => setSection(item.id)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
                <ChevronRight size={15} />
              </button>
            );
          })}
          <div className="settings-version">
            <span>Табель Панды</span>
            <strong>v{settings.version}</strong>
            <small>People Ops Platform</small>
          </div>
        </nav>

        <div className="settings-content">
          {section === 'general' && (
            <>
              <section className="card">
                <SectionTitle title="Компания" hint="отображается в интерфейсе" icon={Landmark} />
                <div className="form-grid form-grid-2">
                  <label className="field">
                    <span className="field-label">Полное название</span>
                    <input value={form.companyName} onChange={(event) => update('companyName', event.target.value)} placeholder="ООО «Панда»" />
                  </label>
                  <label className="field">
                    <span className="field-label">Короткое название</span>
                    <input value={form.companyShort} onChange={(event) => update('companyShort', event.target.value)} placeholder="PANDA" maxLength={30} />
                  </label>
                  <label className="field span-2">
                    <span className="field-label">Слоган</span>
                    <input value={form.companyTagline} onChange={(event) => update('companyTagline', event.target.value)} placeholder="Люди. Время. Результат." />
                  </label>
                </div>
              </section>

              <section className="card">
                <SectionTitle title="Региональные параметры" icon={Globe2} />
                <div className="form-grid form-grid-2">
                  <label className="field">
                    <span className="field-label">Валюта расчётов</span>
                    <select value={form.currency} onChange={(event) => update('currency', event.target.value)}>
                      {CURRENCIES.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                    </select>
                    <span className="field-hint">Используется в новых окладах и отображении сумм.</span>
                  </label>
                  <label className="field">
                    <span className="field-label">Часовой пояс</span>
                    <input value={form.timezone} onChange={(event) => update('timezone', event.target.value)} placeholder="Europe/Moscow" />
                    <span className="field-hint">IANA-формат, например Europe/Moscow.</span>
                  </label>
                  <label className="field span-2">
                    <span className="field-label">Примечание к выплатам</span>
                    <textarea rows={3} value={form.payrollNote} onChange={(event) => update('payrollNote', event.target.value)} placeholder="Текст для команды о правилах выплат" />
                  </label>
                </div>
              </section>

              <div className="settings-preview">
                <span className={`settings-preview-logo color-${form.companyShort?.toLowerCase().slice(0, 3)}`}>{form.companyShort?.slice(0, 1) || 'P'}</span>
                <div>
                  <strong>{form.companyName || 'Название компании'}</strong>
                  <span>{form.companyTagline || 'Слоган компании'}</span>
                </div>
                <Badge tone="success">{form.currency}</Badge>
              </div>
            </>
          )}

          {section === 'payroll' && (
            <>
              <section className="card">
                <SectionTitle title="Рабочее время" hint="основа расчёта" icon={CalendarDays} />
                <div className="form-grid form-grid-3">
                  <label className="field">
                    <span className="field-label">Норма дня, часы</span>
                    <input type="number" min="1" max="24" step="0.5" value={form.workdayHours} onChange={(event) => update('workdayHours', event.target.value)} />
                  </label>
                  <label className="field">
                    <span className="field-label">Коэффициент переработки</span>
                    <input type="number" min="1" max="5" step="0.1" value={form.overtimeMultiplier} onChange={(event) => update('overtimeMultiplier', event.target.value)} />
                    <span className="field-hint">× к часовой ставке</span>
                  </label>
                  <label className="field">
                    <span className="field-label">День выплаты</span>
                    <input type="number" min="1" max="31" value={form.payoutDay} onChange={(event) => update('payoutDay', event.target.value)} />
                    <span className="field-hint">число каждого месяца</span>
                  </label>
                </div>
              </section>

              <section className="card">
                <SectionTitle title="Налоги и отсутствия" icon={BadgeRussianRuble} />
                <div className="form-grid form-grid-2">
                  <label className="field">
                    <span className="field-label">НДФЛ по умолчанию, %</span>
                    <input type="number" min="0" max="100" step="0.1" value={form.taxRate} onChange={(event) => update('taxRate', event.target.value)} />
                    <span className="field-hint">Применяется к новым сотрудникам</span>
                  </label>
                  <label className="field">
                    <span className="field-label">Оплата больничного, %</span>
                    <input type="number" min="0" max="100" step="1" value={form.sickPayPercent} onChange={(event) => update('sickPayPercent', event.target.value)} />
                    <span className="field-hint">Доля оплачиваемых дней</span>
                  </label>
                  <label className="field span-2">
                    <span className="field-label">Если день не отмечен</span>
                    <select value={form.missingDaysPolicy} onChange={(event) => update('missingDaysPolicy', event.target.value)}>
                      <option value="standard">Оплачивать как стандартный рабочий день</option>
                      <option value="zero">Не оплачивать отсутствие отметки</option>
                    </select>
                    <span className="field-hint">Правило применяется при формировании зарплаты.</span>
                  </label>
                </div>
              </section>

              <div className="alert alert-info">
                <ShieldCheck size={18} />
                <span>Утверждение зарплаты блокирует табель за период. Верните расчёт в черновик, чтобы исправить часы.</span>
              </div>
            </>
          )}

          {section === 'calendar' && (
            <>
              <section className="card">
                <SectionTitle
                  title="Производственный календарь"
                  hint={`${holidays.length} ${holidays.length === 1 ? 'дата' : 'дат'} в году`}
                  icon={CalendarDays}
                  action={(
                    <div className="year-switcher">
                      <button type="button" onClick={() => setHolidayYear((value) => value - 1)} aria-label="Предыдущий год">−</button>
                      <strong>{holidayYear}</strong>
                      <button type="button" onClick={() => setHolidayYear((value) => value + 1)} aria-label="Следующий год">+</button>
                    </div>
                  )}
                />
                <form className="holiday-add-form" onSubmit={addHoliday}>
                  <label className="field">
                    <span className="field-label">Дата</span>
                    <input type="date" value={holidayForm.date} onChange={(event) => setHolidayForm((previous) => ({ ...previous, date: event.target.value }))} required />
                  </label>
                  <label className="field holiday-name-field">
                    <span className="field-label">Название</span>
                    <input value={holidayForm.name} onChange={(event) => setHolidayForm((previous) => ({ ...previous, name: event.target.value }))} placeholder="Например, корпоративный выходной" required minLength={2} />
                  </label>
                  <label className="checkbox holiday-checkbox">
                    <input type="checkbox" checked={holidayForm.isWorkingDay} onChange={(event) => setHolidayForm((previous) => ({ ...previous, isWorkingDay: event.target.checked }))} />
                    <span>Рабочий день</span>
                  </label>
                  <button type="submit" className="btn btn-primary" disabled={holidaySaving}>
                    {holidaySaving ? <Spinner size={16} /> : <CalendarPlus size={16} />}
                    Добавить
                  </button>
                </form>

                {holidaysLoading ? (
                  <LoadingBlock label="Загружаем календарь…" rows={5} />
                ) : holidays.length === 0 ? (
                  <EmptyState icon={CalendarDays} title="Календарь пуст" description="Добавьте праздники и особые рабочие дни для точного расчёта." compact />
                ) : (
                  <ul className="holiday-list">
                    {holidays.map((holiday) => (
                      <li key={holiday.id} className={holiday.isWorkingDay ? 'is-working' : ''}>
                        <span className="holiday-date">
                          <strong>{holiday.date.slice(8, 10)}</strong>
                          <small>{formatDate(holiday.date).slice(3, 5)}</small>
                        </span>
                        <div className="holiday-copy">
                          <strong>{holiday.name}</strong>
                          <span>{formatDate(holiday.date, { weekday: true })}</span>
                        </div>
                        <Badge tone={holiday.isWorkingDay ? 'info' : 'warning'}>
                          {holiday.isWorkingDay ? 'Рабочий' : 'Праздник'}
                        </Badge>
                        <button type="button" className="icon-button danger-hover" onClick={() => setHolidayDelete(holiday)} title="Удалить дату">
                          <Trash2 size={15} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <div className="alert alert-info">
                <Sparkles size={18} />
                <span>Даты календаря учитываются при автоматическом заполнении табеля и расчёте нормы дней.</span>
              </div>
            </>
          )}

          {section === 'structure' && (
            <section className="card">
              <SectionTitle
                title="Отделы компании"
                hint={`${departments.length} ${departments.length === 1 ? 'отдел' : 'отделов'}`}
                icon={Building2}
                action={<button type="button" className="btn btn-primary btn-sm" onClick={() => setDeptModal({ open: true, department: null })}><Plus size={15} /> Добавить</button>}
              />
              {departments.length === 0 ? (
                <EmptyState icon={Building2} title="Отделов ещё нет" description="Создайте структуру, чтобы распределять сотрудников и видеть аналитику." compact />
              ) : (
                <ul className="department-list">
                  {departments.map((department) => (
                    <li key={department.id}>
                      <span className="department-dot" style={{ background: department.color }} />
                      <div className="department-copy">
                        <strong>{department.name}</strong>
                        <span>
                          {department.headName ? `Руководитель: ${department.headName}` : 'Руководитель не назначен'}
                        </span>
                      </div>
                      <span className="department-count">
                        <Users size={14} /> {department.employeeCount}
                      </span>
                      <span className="department-fund">{new Intl.NumberFormat('ru-RU').format(department.payrollFund)} {form.currency}</span>
                      <div className="row-actions">
                        <button type="button" className="icon-button" title="Редактировать" onClick={() => setDeptModal({ open: true, department })}>
                          <PencilLine size={15} />
                        </button>
                        <button type="button" className="icon-button danger-hover" title="Удалить" onClick={() => setDeleteDept(department)}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="table-foot">
                <span>Фонд окладов считается по действующим сотрудникам.</span>
                <Link to="/admin/employees" className="link-arrow">Сотрудники <ArrowUpRight size={14} /></Link>
              </div>
            </section>
          )}

          {section === 'security' && (
            <>
              <section className="card integration-card">
                <div className="integration-head">
                  <span className={`integration-icon ${settings.google.configured ? 'is-connected' : ''}`}><Cloud size={22} /></span>
                  <div>
                    <h3>Google Sheets</h3>
                    <p>{settings.google.configured ? 'Сервисный аккаунт подключён к API' : 'Интеграция ещё не настроена'}</p>
                  </div>
                  <Badge tone={settings.google.configured ? 'success' : 'neutral'} dot>
                    {settings.google.configured ? 'Подключено' : 'Выключено'}
                  </Badge>
                </div>
                <p className="muted-text">{settings.google.message}</p>
                {settings.google.serviceAccountEmail && (
                  <div className="service-account">
                    <span>Сервисный email</span>
                    <code>{settings.google.serviceAccountEmail}</code>
                  </div>
                )}
                <div className="integration-actions">
                  {settings.google.configured && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={testGoogle} disabled={testingGoogle}>
                      {testingGoogle ? <Spinner size={15} /> : <RefreshCw size={15} />}
                      Проверить подключение
                    </button>
                  )}
                  <Link to="/admin/reports" className="btn btn-ghost btn-sm">Отчёты и обмен <ArrowUpRight size={14} /></Link>
                </div>
                {!settings.google.configured && (
                  <div className="google-help">
                    <p>Интеграция не настроена. Ключ сервисного аккаунта хранится на сервере и не отображается в интерфейсе. После настройки статус обновится автоматически.</p>
                  </div>
                )}
              </section>

              <section className="card">
                <SectionTitle title="Безопасность и данные" icon={ShieldCheck} />
                <div className="security-grid">
                  <div className="security-item">
                    <span className="security-icon"><LockKeyhole size={18} /></span>
                    <div><strong>Пароли</strong><span>{settings.legal.passwords}</span></div>
                  </div>
                  <div className="security-item">
                    <span className="security-icon"><KeyRound size={18} /></span>
                    <div><strong>Сессии</strong><span>{settings.legal.sessions}</span></div>
                  </div>
                  <div className="security-item">
                    <span className="security-icon"><Server size={18} /></span>
                    <div><strong>Данные</strong><span>{settings.legal.dataStorage}</span></div>
                  </div>
                  <div className="security-item">
                    <span className="security-icon"><Globe2 size={18} /></span>
                    <div><strong>Часовой пояс</strong><span>{settings.settings.timezone}</span></div>
                  </div>
                </div>
              </section>

              <section className="card">
                <SectionTitle title="Резервное копирование" hint="SQLite" icon={Database} />
                <div className="backup-row">
                  <div>
                    <h3>Скачать копию базы</h3>
                    <p className="muted-text">Снимок данных с сотрудниками, табелем, зарплатой и журналом. Храните копию в защищённом месте.</p>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={downloadBackup} disabled={backingUp}>
                    {backingUp ? <Spinner size={16} /> : <Download size={16} />}
                    Скачать .db
                  </button>
                </div>
                <div className="table-foot">
                  <span>Версия приложения: {settings.version}</span>
                  <span>Локальное хранилище организации</span>
                </div>
              </section>

              <div className="alert alert-warning">
                <ShieldCheck size={18} />
                <span>Для production включите HTTPS, задайте <code>COOKIE_SECURE=true</code>, уникальные пароли и регулярные резервные копии.</span>
              </div>
            </>
          )}
        </div>
      </div>

      <DepartmentModal
        open={deptModal.open}
        onClose={() => setDeptModal({ open: false, department: null })}
        department={deptModal.department}
        employees={employees}
        onSaved={(result, message) => {
          toast.success(message);
          setRefreshKey((value) => value + 1);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteDept)}
        title="Удалить отдел?"
        message={deleteDept ? `Отдел «${deleteDept.name}» будет удалён. Это возможно только если в нём нет сотрудников.` : ''}
        confirmLabel="Удалить отдел"
        onCancel={() => setDeleteDept(null)}
        onConfirm={removeDepartment}
        loading={deptDeleting}
        danger
      />

      <ConfirmDialog
        open={Boolean(holidayDelete)}
        title="Удалить дату?"
        message={holidayDelete ? `${formatDate(holidayDelete.date)} — «${holidayDelete.name}» больше не будет учитываться в календаре.` : ''}
        confirmLabel="Удалить дату"
        onCancel={() => setHolidayDelete(null)}
        onConfirm={removeHoliday}
        loading={holidayDeleting}
        danger
      />
    </div>
  );
}
