import { useEffect, useState } from 'react';
import {
  BadgeRussianRuble, CalendarDays, Check, Minus, PencilLine, Printer,
  ReceiptText, TrendingUp, Wallet
} from 'lucide-react';
import { Drawer } from './Modal.jsx';
import { Spinner } from './UI.jsx';
import { api } from '../lib/api.js';
import { formatHours, formatMoney, monthLabel } from '../lib/format.js';
import { PAYROLL_STATUSES } from '../lib/constants.js';

function SlipRow({ label, value, hint, tone = '' }) {
  return (
    <div className={`slip-row ${tone}`}>
      <span>{label}{hint && <small>{hint}</small>}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function PayslipDrawer({
  open,
  onClose,
  item,
  month,
  currency = 'RUB',
  editable = false,
  onSaved
}) {
  const [bonus, setBonus] = useState('0');
  const [deduction, setDeduction] = useState('0');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !item) return;
    setBonus(String(item.bonus ?? 0));
    setDeduction(String(item.deduction ?? 0));
    setNote(item.note || '');
    setEditing(false);
    setSubmitting(false);
    setError('');
  }, [open, item]);

  if (!item) return null;
  const status = PAYROLL_STATUSES[item.status] || (month ? null : null);

  const submit = async (event) => {
    event.preventDefault();
    if (!item.id) return;
    setSubmitting(true);
    setError('');
    try {
      const result = await api.patch(`/payroll/items/${item.id}`, {
        bonus: Number(bonus || 0),
        deduction: Number(deduction || 0),
        note
      });
      setEditing(false);
      onSaved?.(result, 'Строка расчёта обновлена');
    } catch (requestError) {
      setError(requestError.message || 'Не удалось сохранить изменения');
    } finally {
      setSubmitting(false);
    }
  };

  const printSlip = () => {
    window.print();
  };

  return (
    <Drawer
      open={open}
      onClose={submitting ? undefined : onClose}
      title={`Расчётный лист · ${monthLabel(month)}`}
      subtitle={`${item.fullName} · ${item.position || 'Сотрудник'}`}
      icon={ReceiptText}
      width={560}
      className="payslip-drawer printable-slip"
      footer={(
        <>
          <button type="button" className="btn btn-ghost btn-icon-text" onClick={printSlip}>
            <Printer size={16} /> Печать
          </button>
          <span className="drawer-footer-spacer" />
          {editable && item.id && !editing && (
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              <PencilLine size={16} /> Корректировка
            </button>
          )}
          {editing && (
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)} disabled={submitting}>Отмена</button>
              <button type="submit" form="payslip-form" className="btn btn-primary" disabled={submitting}>
                {submitting ? <Spinner size={17} /> : <Check size={17} />}
                Сохранить
              </button>
            </>
          )}
          {!editing && <button type="button" className="btn btn-primary" onClick={onClose}>Закрыть</button>}
        </>
      )}
    >
      <div className="slip-head">
        <div>
          <span className="eyebrow">К выплате</span>
          <strong className="slip-net">{formatMoney(item.net, currency)}</strong>
          <span className="slip-net-note">НДФЛ {formatMoney(item.tax, currency)} уже удержан</span>
        </div>
        <span className="slip-mark"><Wallet size={26} /></span>
      </div>

      {status && (
        <div className="slip-status-row">
          <span className="badge badge-info">{status.label}</span>
          {item.paidAt && <span>Выплачено {new Date(item.paidAt).toLocaleDateString('ru-RU')}</span>}
          {!editable && item.id && <span>Период зафиксирован</span>}
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      <section className="slip-section">
        <h3><CalendarDays size={16} /> Отработано</h3>
        <div className="slip-stats">
          <span><strong>{item.workedDays}</strong><small>рабочих дней</small></span>
          <span><strong>{formatHours(item.hours)}</strong><small>всего часов</small></span>
          <span><strong>{item.overtimeHours ? formatHours(item.overtimeHours) : '0 ч'}</strong><small>переработка</small></span>
          <span><strong>{item.plannedDays}</strong><small>норма дней</small></span>
        </div>
        {(item.vacationDays > 0 || item.sickDays > 0 || item.absentDays > 0) && (
          <div className="slip-absence-row">
            {item.vacationDays > 0 && <span className="badge badge-info">Отпуск: {item.vacationDays} дн.</span>}
            {item.sickDays > 0 && <span className="badge badge-warning">Больничный: {item.sickDays} дн.</span>}
            {item.absentDays > 0 && <span className="badge badge-danger">Прогул: {item.absentDays} дн.</span>}
          </div>
        )}
      </section>

      <section className="slip-section">
        <h3><BadgeRussianRuble size={16} /> Начисления</h3>
        <div className="slip-table">
          <SlipRow label="Оклад" value={formatMoney(item.baseSalary, currency)} hint="до вычета" />
          <SlipRow label="Оплата по дням" value={formatMoney(item.basePay, currency)} />
          <SlipRow label="Почасовая оплата" value={formatMoney(item.hourlyPay, currency)} />
          {item.overtimePay > 0 && <SlipRow label="Переработка" value={formatMoney(item.overtimePay, currency)} tone="positive" />}
          <SlipRow label="Премия" value={formatMoney(item.bonus, currency)} />
          {item.deduction > 0 && <SlipRow label="Удержание" value={`− ${formatMoney(item.deduction, currency)}`} tone="negative" />}
          <div className="slip-divider" />
          <SlipRow label="Начислено всего" value={formatMoney(item.gross, currency)} tone="total" />
          <SlipRow label={`НДФЛ · ${item.taxRate}%`} value={`− ${formatMoney(item.tax, currency)}`} tone="negative" />
          <SlipRow label="К выплате" value={formatMoney(item.net, currency)} tone="net" />
        </div>
      </section>

      {editing ? (
        <form id="payslip-form" className="form-stack slip-adjust-form" onSubmit={submit}>
          <div className="form-grid form-grid-2">
            <label className="field">
              <span className="field-label">Премия, {currency}</span>
              <input type="number" min="0" step="0.01" value={bonus} onChange={(event) => setBonus(event.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Удержание, {currency}</span>
              <input type="number" min="0" step="0.01" value={deduction} onChange={(event) => setDeduction(event.target.value)} />
            </label>
            <label className="field span-2">
              <span className="field-label">Комментарий к расчёту</span>
              <textarea rows={2} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Например, квартальная премия" />
            </label>
          </div>
          <div className="alert alert-info">
            <TrendingUp size={17} />
            <span>Итоговая выплата и НДФЛ пересчитаются автоматически.</span>
          </div>
        </form>
      ) : item.note ? (
        <section className="slip-section slip-note">
          <h3><Minus size={16} /> Комментарий</h3>
          <p>{item.note}</p>
        </section>
      ) : null}

      <p className="slip-footnote">Расчёт сформирован в «Табеле Панды». Суммы указаны в {currency}.</p>
    </Drawer>
  );
}
