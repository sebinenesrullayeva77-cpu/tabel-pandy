import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';

let lockCount = 0;

function lockBody() {
  lockCount += 1;
  document.body.classList.add('no-scroll');
}

function unlockBody() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.classList.remove('no-scroll');
}

function useDialogBehavior(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    lockBody();
    const timer = window.setTimeout(() => {
      const focusable = ref.current?.querySelector('input, select, textarea, button:not(.icon-button)');
      focusable?.focus({ preventScroll: true });
    }, 40);
    const onKey = (event) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      unlockBody();
    };
  }, [open, onClose]);
  return ref;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  icon: Icon,
  dismissible = true,
  className = ''
}) {
  const titleId = useId();
  const ref = useDialogBehavior(open, dismissible ? onClose : null);
  if (!open) return null;
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose?.();
      }}
    >
      <div ref={ref} className={`modal modal-${size} ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal-head">
          <div className="modal-head-copy">
            {Icon && <span className="modal-icon"><Icon size={20} /></span>}
            <div>
              <h2 id={titleId}>{title}</h2>
              {description && <p>{description}</p>}
            </div>
          </div>
          {dismissible && (
            <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть">
              <X size={18} />
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Подтвердить',
  cancelLabel = 'Отмена',
  onConfirm,
  onCancel,
  loading = false,
  danger = false,
  children
}) {
  return (
    <Modal
      open={open}
      onClose={loading ? undefined : onCancel}
      title={title}
      icon={danger ? AlertTriangle : undefined}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <span className="btn-spinner" />}
            {confirmLabel}
          </button>
        </>
      )}
    >
      {message && <p className="confirm-message">{message}</p>}
      {children}
    </Modal>
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer, width = 440, icon: Icon, className = '' }) {
  const titleId = useId();
  const ref = useDialogBehavior(open, onClose);
  if (!open) return null;
  return createPortal(
    <div
      className="drawer-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <aside
        ref={ref}
        className={`drawer ${className}`}
        style={{ '--drawer-width': `${width}px` }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="drawer-head">
          <div className="drawer-head-copy">
            {Icon && <span className="drawer-icon"><Icon size={20} /></span>}
            <div>
              <h2 id={titleId}>{title}</h2>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть">
            <X size={18} />
          </button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-footer">{footer}</div>}
      </aside>
    </div>,
    document.body
  );
}
