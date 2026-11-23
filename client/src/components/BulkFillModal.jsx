import { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, CalendarClock, Check, ChevronRight, UsersRound } from 'lucide-react';
import { Modal } from './Modal.jsx';
import { Spinner } from './UI.jsx';
import { api } from '../lib/api.js';
import { formatHours, monthLabel } from '../lib/format.js';

export function BulkFillModal({ open, onClose, month, employees = [], departments = [], workdayHours = 8, onFilled }) {
  const [scope, setScope] = useState('all');
  const [departmentId, setDepartmentId] = useState('');
  const [selected, setSelected] = useState([]);
  const [hours, setHours] = useState(String(workdayHours));
  const [skipExisting, setSkipExisting] = useState(true);
  const [includeFuture, setIncludeFuture] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setScope('all');
    setDepartmentId('');
    setSelected([]);
    setHours(String(workdayHours));
    setSkipExisting(true);
    setIncludeFuture(false);
    setError('');
    setSubmitting(false);
  }, [open, workdayHours]);

  const departmentOptions = useMemo(
    () => departments.filter((department) => employees.some((employee) => employee.departmentId === department.id)),
    [departments, employees]
  );

  const scopedEmployees = useMemo(() => {
    if (scope === 'department' && departmentId) {
      return employees.filter((employee) => String(employee.departmentId) === String(departmentId));
    }
    return employees;
  }, [employees, scope, departmentId]);

  const toggleEmployee = (id) => {
    setSelected((items) => (items.includes(id) ? items.filter((item) => item !== id) : [...items, id]));
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    let employeeIds;
    if (scope === 'selected') {
      if (!selected.length) {
        setError('Выберите хотя бы одного сотрудника');
        return;
      }
      employeeIds = selected;
    } else if (scope === 'department') {
      if (!departmentId) {
        setError('Выберите отдел');
        return;
      }
      employeeIds = scopedEmployees.map((employee) => employee.id);
      if (!employeeIds.length) {
        setError('В выбранном отделе нет сотрудников');
        return;
      }
    }
    setSubmitting(true);
    try {
      const result = await api.post('/timesheets/bulk-fill', {
        month,
        employeeIds,
        hours: Number(hours),
        skipExisting,
        includeFuture
      });
      onFilled?.(result);
      onClose?.();
    } catch (requestError) {
      setError(requestError.message || 'Не удалось заполнить табель');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title="Заполнить табель"
      description={`Быстрое заполнение рабочих дней за ${monthLabel(month).toLowerCase()}.`}
      icon={CalendarCheck2}
      size="md"
      dismissible={!submitting}
      footer={(
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>Отмена</button>
          <button type="submit" form="bulk-fill-form" className="btn btn-primary" disabled={submitting}>
            {submitting ? <Spinner size={17} /> : <Check size={17} />}
            {submitting ? 'Заполняем…' : 'Заполнить'}
          </button>
        </>
      )}
    >
      <form id="bulk-fill-form" className="form-stack" onSubmit={submit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <div className="field">
          <span className="field-label">Кого заполнить</span>
          <div className="scope-options">
            <button type="button" className={`scope-option ${scope === 'all' ? 'selected' : ''}`} onClick={() => setScope('all')}>
              <UsersRound size={18} />
              <span><strong>Все сотрудники</strong><small>Весь штат за выбранный месяц</small></span>
              <ChevronRight size={16} />
            </button>
            <button type="button" className={`scope-option ${scope === 'department' ? 'selected' : ''}`} onClick={() => setScope('department')}>
              <CalendarClock size={18} />
              <span><strong>Один отдел</strong><small>Сотрудники выбранного отдела</small></span>
              <ChevronRight size={16} />
            </button>
            <button type="button" className={`scope-option ${scope === 'selected' ? 'selected' : ''}`} onClick={() => setScope('selected')}>
              <Check size={18} />
              <span><strong>Выбрать вручную</strong><small>{selected.length ? `Выбрано: ${selected.length}` : 'Отметьте нужных людей'}</small></span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>

        {scope === 'department' && (
          <label className="field">
            <span className="field-label">Отдел</span>
            <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">Выберите отдел</option>
              {departmentOptions.map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
          </label>
        )}

        {scope === 'selected' && (
          <div className="field">
            <span className="field-label">Сотрудники</span>
            <div className="check-list">
              {employees.map((employee) => (
                <label key={employee.id} className="check-row">
                  <input type="checkbox" checked={selected.includes(employee.id)} onChange={() => toggleEmployee(employee.id)} />
                  <span>
                    <strong>{employee.fullName}</strong>
                    <small>{employee.departmentName || 'Без отдела'} · {employee.position}</small>
                  </span>
                </label>
              ))}
              {!employees.length && <p className="muted-text">В выбранном месяце нет доступных сотрудников.</p>}
            </div>
          </div>
        )}

        <div className="form-grid form-grid-2">
          <label className="field">
            <span className="field-label">Часы в рабочий день</span>
            <div className="input-suffix">
              <input type="number" min="0" max="24" step="0.25" value={hours} onChange={(event) => setHours(event.target.value)} required />
              <span>ч</span>
            </div>
            <span className="field-hint">Норма компании — {formatHours(workdayHours)}</span>
          </label>
          <div className="field">
            <span className="field-label">Правила</span>
            <label className="checkbox checkbox-block">
              <input type="checkbox" checked={skipExisting} onChange={(event) => setSkipExisting(event.target.checked)} />
              <span>Не перезаписывать существующие дни</span>
            </label>
            <label className="checkbox checkbox-block">
              <input type="checkbox" checked={includeFuture} onChange={(event) => setIncludeFuture(event.target.checked)} />
              <span>Включить будущие дни месяца</span>
            </label>
          </div>
        </div>

        <div className="alert alert-info">
          <CalendarCheck2 size={17} />
          <span>Заполняются только рабочие дни по производственному календарю. Отпуска, больничные и другие отметки сохраняются.</span>
        </div>
      </form>
    </Modal>
  );
}
