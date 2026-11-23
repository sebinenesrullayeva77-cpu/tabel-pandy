import React from 'react';
import { AlertCircle, Inbox, Loader2, RefreshCw, Bug } from 'lucide-react';

export function Spinner({ size = 18, className = '' }) {
  return <Loader2 size={size} className={`spin ${className}`} aria-hidden="true" />;
}

export function LoadingScreen({ label = 'Загружаем данные…' }) {
  return (
    <div className="loading-screen">
      <span className="loading-mark"><span className="loading-panda" /></span>
      <span>{label}</span>
    </div>
  );
}

export function LoadingBlock({ label = 'Загружаем данные…', rows = 4 }) {
  return (
    <div className="loading-block" aria-busy="true">
      <div className="loading-block-head">
        <Spinner size={16} />
        <span>{label}</span>
      </div>
      <div className="skeleton-lines">
        {Array.from({ length: rows }, (_, index) => (
          <span key={index} className="skeleton-line" style={{ width: `${100 - (index % 3) * 12}%` }} />
        ))}
      </div>
    </div>
  );
}

export function ErrorState({ error, onRetry, compact = false }) {
  return (
    <div className={`state-box state-error ${compact ? 'state-compact' : ''}`}>
      <span className="state-icon"><AlertCircle size={22} /></span>
      <div>
        <h3>Не удалось загрузить</h3>
        <p>{error?.message || 'Попробуйте ещё раз.'}</p>
        {onRetry && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
            Повторить
          </button>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, compact = false }) {
  return (
    <div className={`state-box state-empty ${compact ? 'state-compact' : ''}`}>
      <span className="state-icon"><Icon size={22} /></span>
      <div>
        <h3>{title}</h3>
        {description && <p>{description}</p>}
        {action}
      </div>
    </div>
  );
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    this.setState({ errorInfo });
    console.error('ErrorBoundary caught:', error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.handleRetry);
      }
      return (
        <div className="state-box state-error" style={{ padding: '24px', textAlign: 'center', maxWidth: '500px', margin: '40px auto' }}>
          <span className="state-icon" style={{ fontSize: '40px' }}><Bug size={40} /></span>
          <h3 style={{ margin: '16px 0 8px' }}>Произошла ошибка</h3>
          <p style={{ color: 'var(--muted)', marginBottom: '16px' }}>
            {this.state.error?.message || 'Неизвестная ошибка при рендере'}
          </p>
          {process.env.NODE_ENV !== 'production' && this.state.errorInfo && (
            <details style={{ textAlign: 'left', marginTop: '16px', padding: '12px', background: 'var(--surface-soft)', borderRadius: '8px', fontSize: '12px' }}>
              <summary style={{ cursor: 'pointer', color: 'var(--muted)' }}>Детали ошибки</summary>
              <pre style={{ marginTop: '8px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {this.state.error?.stack || 'Нет стека'}
                {this.state.errorInfo?.componentStack && '\n\n' + this.state.errorInfo.componentStack}
              </pre>
            </details>
          )}
          <button type="button" className="btn btn-primary" onClick={this.handleRetry}>
            <RefreshCw size={16} /> Попробовать снова
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function Badge({ children, tone = 'neutral', dot = false, className = '' }) {
  return (
    <span className={`badge badge-${tone} ${className}`}>
      {dot && <span className="badge-dot" />}
      {children}
    </span>
  );
}

export function PageHeader({ eyebrow, title, description, actions, children }) {
  return (
    <header className="page-header">
      <div className="page-header-copy">
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export function StatCard({ label, value, sub, icon: Icon, tone = 'green', children }) {
  return (
    <article className={`stat-card stat-${tone}`}>
      {Icon ? (
        <span className="stat-icon"><Icon size={18} /></span>
      ) : null}
      <div className="stat-value">{value}</div>
      <span className="stat-label">{label}</span>
      {sub && <div className="stat-sub">{sub}</div>}
      {children}
    </article>
  );
}

export function SectionTitle({ title, hint, action, icon: Icon }) {
  return (
    <div className="section-title">
      <div className="section-title-copy">
        {Icon && <span className="section-icon"><Icon size={17} /></span>}
        <h2>{title}</h2>
        {hint && <span className="section-hint">{hint}</span>}
      </div>
      {action}
    </div>
  );
}

export function ProgressBar({ value = 0, tone = 'green' }) {
  const safe = Math.min(100, Math.max(0, Number(value) || 0));
  return (
    <span className={`progress progress-${tone}`} aria-label={`${safe}%`}>
      <span style={{ width: `${safe}%` }} />
    </span>
  );
}

export function KeyValue({ label, value, children }) {
  return (
    <div className="key-value">
      <dt>{label}</dt>
      <dd>{children ?? (value || '—')}</dd>
    </div>
  );
}
