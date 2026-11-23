import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, Sparkles, UsersRound, CalendarCheck2, WalletCards } from 'lucide-react';
import { Brand, PandaMark } from '../components/Brand.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { Spinner } from '../components/UI.jsx';

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '', remember: true });
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!loading && user) {
      navigate(user.mustChangePassword ? '/change-password' : (user.role === 'admin' ? '/admin' : '/portal'), { replace: true });
    }
  }, [user, loading, navigate]);

  const update = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError('Введите email и пароль');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const payload = await login(form);
      if (payload.user?.mustChangePassword) {
        navigate('/change-password', { replace: true });
      } else {
        navigate(payload.redirectTo || (payload.user?.role === 'admin' ? '/admin' : '/portal'), { replace: true });
      }
    } catch (requestError) {
      setError(requestError.message || 'Не удалось войти');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <section className="login-art">
        <div className="login-art-bg" aria-hidden="true">
          <span className="bamboo bamboo-1" />
          <span className="bamboo bamboo-2" />
          <span className="login-orbit login-orbit-1" />
          <span className="login-orbit login-orbit-2" />
        </div>
        <div className="login-art-top">
          <Brand variant="dark" size={44} />
          <span className="login-version">v1.0</span>
        </div>
        <div className="login-art-copy">
          <span className="eyebrow eyebrow-light">Рабочее пространство</span>
          <h1>Порядок в команде<br />начинается <em>с табеля.</em></h1>
          <p>Единая система PANDA для учёта времени, расчёта зарплаты и прозрачных отношений с командой.</p>
          <div className="login-features">
            <span><CalendarCheck2 size={18} /> Табель без Excel-хаоса</span>
            <span><WalletCards size={18} /> Зарплата без ошибок</span>
            <span><ShieldCheck size={18} /> Личный кабинет под защитой</span>
          </div>
        </div>
        <div className="login-panda-card" aria-hidden="true">
          <div className="login-panda">
            <PandaMark size={112} />
          </div>
          <div className="login-panda-copy">
            <strong>Панда всё видит.</strong>
            <span>Часы, переработки и выплаты — в одном месте.</span>
          </div>
          <Sparkles size={20} className="login-spark" />
        </div>
        <div className="login-art-foot">
          <span>PANDA · PEOPLE OPS</span>
          <span>Сделано для людей и точных расчётов</span>
        </div>
      </section>

      <section className="login-panel">
        <div className="login-mobile-brand">
          <Brand variant="light" size={42} />
        </div>
        <div className="login-card">
          <div className="login-card-head">
            <span className="login-icon"><LockKeyhole size={21} /></span>
            <div>
              <span className="eyebrow">Безопасный вход</span>
              <h2>С возвращением</h2>
              <p>Войдите в рабочее пространство или личный кабинет сотрудника.</p>
            </div>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <ShieldCheck size={18} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={submit} className="login-form">
            <label className="field">
              <span className="field-label">Рабочий email</span>
              <span className="input-with-icon">
                <Mail size={18} />
                <input
                  type="email"
                  autoComplete="username"
                  value={form.email}
                  onChange={(event) => update('email', event.target.value)}
                  placeholder="name@panda.ru"
                  required
                />
              </span>
            </label>
            <label className="field">
              <span className="field-label">Пароль</span>
              <span className="input-with-icon">
                <LockKeyhole size={18} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={form.password}
                  onChange={(event) => update('password', event.target.value)}
                  placeholder="Введите пароль"
                  required
                />
                <button
                  type="button"
                  className="input-action"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
            <div className="login-form-row">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={form.remember}
                  onChange={(event) => update('remember', event.target.checked)}
                />
                <span>Запомнить меня на 30 дней</span>
              </label>
            </div>
            <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={submitting}>
              {submitting ? <Spinner size={18} /> : null}
              {submitting ? 'Проверяем…' : 'Войти в систему'}
              {!submitting && <ArrowRight size={18} />}
            </button>
          </form>

          <div className="login-help">
            <ShieldCheck size={17} />
            <p>
              <strong>Забыли пароль?</strong> Обратитесь к администратору PANDA — он выдаст новый временный пароль.
            </p>
          </div>
          <div className="login-note">
            <UsersRound size={16} />
            <span>Учётные записи создаются администратором. Регистрация недоступна.</span>
          </div>
        </div>
        <span className="login-panel-foot">© 2026 PANDA · Табель Панды 1.0 · <Link to="/login">Политика безопасности</Link></span>
      </section>
    </div>
  );
}
