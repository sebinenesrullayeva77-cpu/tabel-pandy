import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, CalendarDays, Check, Clock3, Coffee, FileText, Palmtree,
  Plane, Plus, Trash2, UserRound, X
} from 'lucide-react';
import { Drawer, ConfirmDialog } from './Modal.jsx';
import { Spinner } from './UI.jsx';
import { api } from '../lib/api.js';
import { ENTRY_TYPES } from '../lib/constants.js';
import { formatDate, formatHours } from '../lib/format.js';

const TYPE_ICONS = {
  work: Clock3,
  vacation: Palmtree,
  sick: Plus,
  business_trip: Plane,
  dayoff: Coffee,
  holiday: CalendarDays,
  absent: AlertTriangle
};

const TYPE_ORDER = ['work', 'vacation', 'sick', 'business_trip', 'dayoff', 'absent'];

function timeForHours(start, hours) {
  if (!start) return '';
  const [hour, minute] = start.split(':').map(Number);
  const total = hour * 60 + minute + Math.round(Number(hours) * 60);
  const endHour = Math.floor(total / 60) % 24;
  return `${String(endHour).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function EntryDrawer({
  open,
  onClose,
  employee,
  date,
  entry = null,
  locked = false,
  workdayHours = 8,
  onChanged
}) {
  const [form, setForm] = useState({ type: 'work', hours: String(workdayHours), overtimeHours: '0', startTime: '09:00', endTime: timeForHours('09:00', workdayHours), comment: '' });
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (entry) {
      setForm({
        type: entry.type,
        hours: String(entry.hours ?? 0),
        overtimeHours: String(entry.overtimeHours ?? 0),
        startTime: entry.startTime || '',
        endTime: entry.endTime || '',
        comment: entry.comment || ''
      });
    } else {
      setForm({
        type: 'work',
        hours: String(workdayHours),
        overtimeHours: '0',
        startTime: '09:00',
        endTime: timeForHours('09:00', workdayHours),
        comment: ''
      });
    }
    setError('');
    setSubmitting(false);
    setDeleting(false);
    setConfirmDelete(false);
  }, [open, entry, workdayHours]);

  const currentMeta = ENTRY_TYPES[form.type] || ENTRY_TYPES.work;
  const isWork = form.type === 'work';
  const weekday = useMemo(() => {
    if (!date) return '';
    return new Date(`${date}T00:00:00Z`).getUTCDay();
  }, [date]);
  const isWeekend = weekday === 0 || weekday === 6;

  const update = (key, value) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setError('');
  };

  const changeType = (type) => {
    setForm((previous) => {
      if (type !== 'work') {
        return { ...previous, type, overtimeHours: '0', startTime: '', endTime: '' };
      }
      return {
        ...previous,
        type,
        startTime: previous.startTime || '09:00',
        endTime: previous.endTime || timeForHours('09:00', previous.hours || workdayHours),
        hours: Number(previous.hours) > 0 ? previous.hours : String(workdayHours)
      };
    });
    setError('');
  };

  const changeTime = (key, value) => {
    setForm((previous) => {
      const next = { ...previous, [key]: value };
      if (next.startTime && next.endTime) {
        const [sh, sm] = next.startTime.split(':').map(Number);
        const [eh, em] = next.endTime.split(':').map(Number);
        const minutes = eh * 60 + em - (sh * 60 + sm);
        if (minutes > 0) next.hours = String(Math.round((minutes / 60) * 100) / 100);
      }
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        employeeId: employee.id,
        date,
        type: form.type,
        hours: isWork ? Number(form.hours || 0) : 0,
        overtimeHours: isWork ? Number(form.overtimeHours || 0) : 0,
        startTime: isWork ? (form.startTime || null) : null,
        endTime: isWork ? (form.endTime || null) : null,
        comment: form.comment
      };
      if (isWork && payload.hours === 0 && !form.comment.trim()) {
        setError('Укажите часы работы или добавьте комментарий');
        setSubmitting(false);
        return;
      }
      const result = await api.put('/timesheets/entry', payload);
      onChanged?.(result, entry ? 'Запись табеля обновлена' : 'Запись добавлена в табель');
      onClose?.();
    } catch (requestError) {
      setError(requestError.message || 'Не удалось сохранить запись');
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async () => {
    if (!entry) return;
    setDeleting(true);
    setError('');
    try {
      await api.delete(`/timesheets/entry/${entry.id}`);
      setConfirmDelete(false);
      onChanged?.(null, 'Запись удалена из табеля');
      onClose?.();
    } catch (requestError) {
      setError(requestError.message || 'Не удалось удалить запись');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Drawer
        open={open}
        onClose={submitting || deleting ? undefined : onClose}
        title={entry ? 'Редактировать день' : 'Отметить день'}
        subtitle={employee ? `${employee.fullName} · ${formatDate(date, { weekday: true })}` : null}
        icon={UserRound}
        width={520}
        footer={(
          <>
            {entry && !locked && (
              <button type="button" className="btn btn-danger-ghost drawer-delete" onClick={() => setConfirmDelete(true)} disabled={submitting || deleting}>
                <Trash2 size={16} /> Удалить
              </button>
            )}
            <span className="drawer-footer-spacer" />
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting || deleting}>Отмена</button>
            {!locked && (
              <button type="submit" form="entry-form" className="btn btn-primary" disabled={submitting || deleting}>
                {submitting ? <Spinner size={17} /> : <Check size={17} />}
                {submitting ? 'Сохраняем…' : 'Сохранить'}
              </button>
            )}
          </>
        )}
      >
        {locked ? (
          <div className="state-box state-empty state-compact">
            <span className="state-icon"><CalendarDays size={22} /></span>
            <div>
              <h3>Табель закрыт</h3>
              <p>Период зарплаты утверждён. Верните расчёт в черновик в разделе «Зарплата», чтобы изменить записи.</p>
            </div>
          </div>
        ) : (
          <form id="entry-form" className="form-stack" onSubmit={submit}>
            {error && <div className="alert alert-error" role="alert">{error}</div>}

            <div className="entry-summary">
              <div>
                <span className="eyebrow">День в табеле</span>
                <strong>{formatDate(date)}</strong>
              </div>
              <div className="entry-summary-meta">
                {isWeekend && <span className="badge badge-neutral">Выходной</span>}
                {entry && <span className="badge badge-success">Запись есть</span>}
                <span>{employee?.position}</span>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Тип записи</span>
              <div className="entry-type-grid">
                {TYPE_ORDER.map((type) => {
                  const meta = ENTRY_TYPES[type];
                  const Icon = TYPE_ICONS[type] || Clock3;
                  return (
                    <button
                      key={type}
                      type="button"
                      className={`entry-type-option ${form.type === type ? 'selected' : ''} entry-option-${meta.tone}`}
                      onClick={() => changeType(type)}
                    >
                      <Icon size={18} />
                      <span>{meta.label}</span>
                      <small>{meta.short}</small>
                    </button>
                  );
                })}
              </div>
            </div>

            {isWork && (
              <>
                <div className="form-grid form-grid-2">
                  <label className="field">
                    <span className="field-label">Начало</span>
                    <input type="time" value={form.startTime} onChange={(event) => changeTime('startTime', event.target.value)} />
                  </label>
                  <label className="field">
                    <span className="field-label">Окончание</span>
                    <input type="time" value={form.endTime} onChange={(event) => changeTime('endTime', event.target.value)} />
                  </label>
                  <label className="field">
                    <span className="field-label">Рабочие часы</span>
                    <input
                      type="number"
                      min="0"
                      max="24"
                      step="0.25"
                      value={form.hours}
                      onChange={(event) => update('hours', event.target.value)}
                    />
                    <span className="field-hint">Норма — {formatHours(workdayHours)}</span>
                  </label>
                  <label className="field">
                    <span className="field-label">Переработка</span>
                    <div className="input-suffix">
                      <input
                        type="number"
                        min="0"
                        max="24"
                        step="0.25"
                        value={form.overtimeHours}
                        onChange={(event) => update('overtimeHours', event.target.value)}
                      />
                      <span>ч</span>
                    </div>
                  </label>
                </div>
                {Number(form.hours) > Number(workdayHours) && Number(form.overtimeHours) === 0 && (
                  <div className="alert alert-warning alert-inline">
                    <AlertTriangle size={17} />
                    <span>Часы сверх нормы лучше отметить как переработку — на неё начисляется доплата.</span>
                  </div>
                )}
              </>
            )}

            {!isWork && (
              <div className="alert alert-info">
                <FileText size={17} />
                <span>Для типа «{currentMeta.label}» рабочие часы и переработка не начисляются. Укажите причину или комментарий при необходимости.</span>
              </div>
            )}

            <label className="field">
              <span className="field-label">Комментарий</span>
              <textarea
                rows={3}
                maxLength={500}
                value={form.comment}
                onChange={(event) => update('comment', event.target.value)}
                placeholder="Например, отпуск по графику или причина отсутствия"
              />
              <span className="field-hint">{form.comment.length}/500</span>
            </label>

            {entry && (
              <div className="entry-history-note">
                <Clock3 size={15} />
                <span>Создано {formatDate(entry.createdAt)} · последнее изменение {formatDate(entry.updatedAt)}</span>
              </div>
            )}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmDelete}
        title="Удалить запись?"
        message={`Запись за ${formatDate(date)} будет удалена из табеля. Это действие можно отменить, создав запись заново.`}
        confirmLabel="Удалить запись"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={remove}
        loading={deleting}
        danger
      />
    </>
  );
}
