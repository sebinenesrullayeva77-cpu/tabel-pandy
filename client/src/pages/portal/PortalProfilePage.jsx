import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight, BriefcaseBusiness, Building2, CalendarDays, CheckCircle2,
  Clock3, Globe2, KeyRound, Laptop, LogOut, Mail, MapPin, Phone, ShieldCheck,
  UserRound, Wallet
} from 'lucide-react';
import {
  Badge, ErrorState, KeyValue, LoadingBlock, SectionTitle
} from '../../components/UI.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { ConfirmDialog } from '../../components/Modal.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import {
  formatDate, formatDateTime, formatMoney, timeAgo
} from '../../lib/format.js';
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES } from '../../lib/constants.js';

function describeAgent(agent) {
  const value = String(agent || '');
  const browser = value.includes('Edg/') ? 'Edge'
    : value.includes('Chrome/') ? 'Chrome'
      : value.includes('Firefox/') ? 'Firefox'
        : value.includes('Safari/') ? 'Safari'
          : 'Браузер';
  const os = value.includes('Windows') ? 'Windows'
    : value.includes('Mac OS') ? 'macOS'
      : value.includes('Android') ? 'Android'
        : value.includes('iPhone') || value.includes('iPad') ? 'iOS'
          : 'устройство';
  return `${browser} · ${os}`;
}

export function PortalProfilePage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get('/portal/profile')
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

  const revoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      const result = await api.delete(`/auth/sessions/${revokeTarget.id}`);
      toast.success('Сеанс завершён');
      setRevokeTarget(null);
      if (result.current) {
        await logout();
      } else {
        setRefreshKey((value) => value + 1);
      }
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось завершить сеанс');
    } finally {
      setRevoking(false);
    }
  };

  const employee = data?.employee;
  const account = data?.account;
  const statusMeta = employee ? (EMPLOYEE_STATUSES[employee.status] || EMPLOYEE_STATUSES.active) : null;
  const otherSessions = data?.sessions.filter((session) => !session.current) || [];

  return (
    <div className="portal-page">
      <header className="portal-page-head">
        <div>
          <span className="eyebrow">Профиль</span>
          <h1>Обо мне</h1>
          <p>Личные данные, занятость и безопасность учётной записи.</p>
        </div>
        <div className="portal-page-actions">
          <Link to="/change-password" className="btn btn-secondary">
            <KeyRound size={16} /> Сменить пароль
          </Link>
        </div>
      </header>

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}
      {loading && !data && <LoadingBlock label="Загружаем профиль…" rows={7} />}

      {data && (
        <>
          <section className="portal-profile-hero">
            <Avatar name={employee.fullName} size={84} color={employee.departmentColor} />
            <div className="portal-profile-main">
              <div className="portal-profile-name">
                <h2>{employee.fullName}</h2>
                <Badge tone={statusMeta.tone} dot>{statusMeta.label}</Badge>
              </div>
              <p>{employee.position} · {employee.departmentName || 'Без отдела'}</p>
              <div className="portal-profile-meta">
                <span><BriefcaseBusiness size={15} /> {employee.employeeNumber}</span>
                <span><CalendarDays size={15} /> с {formatDate(employee.hireDate)}</span>
                <span><Building2 size={15} /> {data.company.name}</span>
              </div>
            </div>
            <div className="portal-profile-salary">
              <span>Оклад</span>
              <strong>{formatMoney(employee.baseSalary, data.company.currency)}</strong>
              <small>НДФЛ {employee.taxRate}%</small>
            </div>
          </section>

          <div className="portal-profile-grid">
            <section className="portal-card">
              <SectionTitle title="Личные данные" hint="управляет администратор" icon={UserRound} />
              <dl className="kv-grid">
                <KeyValue label="Рабочий email"><span className="kv-with-icon"><Mail size={14} /> {employee.email || '—'}</span></KeyValue>
                <KeyValue label="Телефон"><span className="kv-with-icon"><Phone size={14} /> {employee.phone || '—'}</span></KeyValue>
                <KeyValue label="Отдел">{employee.departmentName || 'Без отдела'}</KeyValue>
                <KeyValue label="Должность">{employee.position}</KeyValue>
                <KeyValue label="Табельный номер">{employee.employeeNumber}</KeyValue>
                <KeyValue label="Дата приёма">{formatDate(employee.hireDate)}</KeyValue>
              </dl>
              <p className="portal-card-note">Чтобы изменить контактные данные или должность, обратитесь к администратору PANDA.</p>
            </section>

            <section className="portal-card">
              <SectionTitle title="Занятость и выплаты" icon={BriefcaseBusiness} />
              <dl className="kv-grid">
                <KeyValue label="Тип занятости">{EMPLOYMENT_TYPES[employee.employmentType] || '—'}</KeyValue>
                <KeyValue label="Статус">{statusMeta.label}</KeyValue>
                <KeyValue label="Оклад">{formatMoney(employee.baseSalary, data.company.currency)}</KeyValue>
                <KeyValue label="Ставка НДФЛ">{employee.taxRate}%</KeyValue>
                <KeyValue label="День выплаты">{data.settings.payoutDay} число</KeyValue>
                <KeyValue label="Компания">{data.company.name}</KeyValue>
              </dl>
              <div className="portal-mini-actions">
                <Link to="/portal/salary" className="portal-mini-link">История выплат <ArrowUpRight size={14} /></Link>
                <Link to="/portal/timesheet" className="portal-mini-link">Мой табель <ArrowUpRight size={14} /></Link>
              </div>
            </section>

            <section className="portal-card">
              <SectionTitle title="Учётная запись" icon={ShieldCheck} />
              <div className="portal-account-card">
                <span className="portal-account-icon"><Mail size={19} /></span>
                <div>
                  <strong>{account.email}</strong>
                  <span>Логин для входа в личный кабинет</span>
                </div>
                <Badge tone="success" dot>Активна</Badge>
              </div>
              <dl className="kv-grid">
                <KeyValue label="Последний вход">{account.lastLoginAt ? formatDateTime(account.lastLoginAt) : '—'}</KeyValue>
                <KeyValue label="Пароль изменён">{account.passwordUpdatedAt ? formatDate(account.passwordUpdatedAt.slice(0, 10)) : 'При первом входе'}</KeyValue>
                <KeyValue label="Аккаунт создан">{formatDate(account.createdAt.slice(0, 10))}</KeyValue>
              </dl>
              <Link to="/change-password" className="btn btn-secondary btn-sm">
                <KeyRound size={15} /> Изменить пароль
              </Link>
            </section>

            <section className="portal-card">
              <SectionTitle title="Безопасность" hint="ваши сеансы" icon={ShieldCheck} />
              <div className="portal-security-note">
                <CheckCircle2 size={18} />
                <p>Пароль хранится в виде scrypt-хэша. Администратор не видит его и может только сбросить.</p>
              </div>
              <div className="session-list">
                {data.sessions.map((session) => (
                  <div key={session.id} className={`session-row ${session.current ? 'current' : ''}`}>
                    <span className="session-icon">{session.current ? <Laptop size={18} /> : <Globe2 size={18} />}</span>
                    <div>
                      <strong>
                        {describeAgent(session.userAgent)}
                        {session.current && <Badge tone="success">Текущий</Badge>}
                      </strong>
                      <span>{session.ip || 'IP не определён'} · {timeAgo(session.lastSeenAt)}</span>
                    </div>
                    {!session.current && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRevokeTarget(session)}>
                        Завершить
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {otherSessions.length > 0 && (
                <p className="portal-card-note">Если вы не узнаёте устройство, завершите сеанс и смените пароль.</p>
              )}
              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={logout}>
                <LogOut size={15} /> Выйти из аккаунта
              </button>
            </section>
          </div>

          <footer className="portal-privacy">
            <ShieldCheck size={16} />
            <span>Данные вашего профиля доступны только вам и администраторам PANDA. Все изменения фиксируются в журнале безопасности.</span>
          </footer>
        </>
      )}

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Завершить сеанс?"
        message={revokeTarget ? `Устройство «${describeAgent(revokeTarget.userAgent)}» потеряет доступ к личному кабинету.` : ''}
        confirmLabel="Завершить сеанс"
        onCancel={() => setRevokeTarget(null)}
        onConfirm={revoke}
        loading={revoking}
        danger
      />
    </div>
  );
}
