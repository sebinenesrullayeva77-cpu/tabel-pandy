import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Check, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Brand } from '../components/Brand.jsx';
import { Spinner } from '../components/UI.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { api } from '../lib/api.js';

const RULES = [
  { id: 'length', label: 'Не менее 10 символов', test: (value) => value.length >= 10 },
  { id: 'upper', label: 'Заглавная латинская буква', test: (value) => /[A-Z]/.test(value) },
  { id: 'lower', label: 'Строчная латинская буква', test: (value) => /[a-z]/.test(value) },
  { id: 'digit', label: 'Хотя бы одна цифра', test: (value) => /\d/.test(value) }
];

export function ChangePasswordPage() {
  const { user, loading, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const forced = Boolean(user?.mustChangePassword);

  useEffect(() => {
    if (!loading && !user) navigate('/login', { replace: true });
  }, [loading, user, navigate]);

  if (loading) return <div className="auth-loading"><Spinner size={24} /> Загрузка…</div>;

  const update = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (form.newPassword !== form.confirm) {
      setError('Новые пароли не совпадают');
      return;
    }
    const failedRule = RULES.find((rule) => !rule.test(form.newPassword));
    if (failedRule) {
      setError(failedRule.label);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await api.post('/auth/change-password', {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword
      });
      const updated = await refresh();
      toast.success('Пароль обновлён. Другие сеансы завершены.');
      navigate(updated?.role === 'admin' ? '/admin' : '/portal', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Не удалось изменить пароль');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="password-page">
      <div className="password-shell">
        <header className="password-head">
          <Brand variant="light" size={44} />
          <button type="button" className="btn btn-ghost btn-sm" onClick={logout}>
            Выйти
          </button>
        </header>

        <div className="password-card">
          <span className="login-icon"><KeyRound size={22} /></span>
          <span className="eyebrow">{forced ? 'Обязательный шаг' : 'Безопасность аккаунта'}</span>
          <h1>{forced ? 'Смените временный пароль' : 'Новый пароль'}</h1>
          <p className="password-intro">
            {forced
              ? 'Администратор выдал вам временный пароль. Придумайте собственный — он понадобится для входа в личный кабинет.'
              : 'Регулярно меняйте пароль и не используйте его на других сервисах.'}
          </p>

          {forced && (
            <div className="alert alert-info">
              <ShieldCheck size={18} />
              <span>До смены пароля доступ к данным закрыт.</span>
            </div>
          )}
          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={submit} className="password-form">
            <label className="field">
              <span className="field-label">{forced ? 'Временный пароль' : 'Текущий пароль'}</span>
              <span className="input-with-icon">
                <LockKeyhole size={18} />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={form.currentPassword}
                  onChange={(event) => update('currentPassword', event.target.value)}
                  required
                  placeholder="Введите текущий пароль"
                />
              </span>
            </label>
            <label className="field">
              <span className="field-label">Новый пароль</span>
              <span className="input-with-icon">
                <KeyRound size={18} />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={form.newPassword}
                  onChange={(event) => update('newPassword', event.target.value)}
                  required
                  placeholder="Минимум 10 символов"
                />
              </span>
            </label>
            <div className="password-rules">
              {RULES.map((rule) => {
                const passed = rule.test(form.newPassword);
                return (
                  <span key={rule.id} className={`password-rule ${passed ? 'passed' : ''}`}>
                    <Check size={14} /> {rule.label}
                  </span>
                );
              })}
            </div>
            <label className="field">
              <span className="field-label">Повторите новый пароль</span>
              <span className="input-with-icon">
                <KeyRound size={18} />
                <input
                  type="password"
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={(event) => update('confirm', event.target.value)}
                  required
                  placeholder="Ещё раз"
                />
              </span>
            </label>
            <button type="submit" className="btn btn-primary btn-lg" disabled={submitting}>
              {submitting ? <Spinner size={18} /> : <ShieldCheck size={18} />}
              {submitting ? 'Сохраняем…' : 'Сохранить новый пароль'}
            </button>
          </form>

          {!forced && (
            <button type="button" className="password-back" onClick={() => navigate(-1)}>
              <ArrowLeft size={15} /> Вернуться назад
            </button>
          )}
        </div>
        <p className="password-foot">Пароли хранятся в виде scrypt-хэша и недоступны администратору.</p>
      </div>
    </div>
  );
}
