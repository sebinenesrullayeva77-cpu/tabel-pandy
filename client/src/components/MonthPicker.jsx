import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { currentMonth, monthLabel, shiftMonth } from '../lib/format.js';

export function MonthPicker({ month, onChange, allowFuture = true, className = '', disabled = false }) {
  const max = allowFuture ? undefined : currentMonth();
  return (
    <div className={`month-picker ${className}`}>
      <button
        type="button"
        className="month-arrow"
        onClick={() => onChange(shiftMonth(month, -1))}
        aria-label="Предыдущий месяц"
        disabled={disabled}
      >
        <ChevronLeft size={17} />
      </button>
      <label className="month-current" title="Выбрать месяц">
        <CalendarDays size={15} />
        <span>{monthLabel(month)}</span>
        <input
          type="month"
          value={month}
          max={max}
          onChange={(event) => event.target.value && onChange(event.target.value)}
          aria-label="Выбор месяца"
          disabled={disabled}
        />
      </label>
      <button
        type="button"
        className="month-arrow"
        onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="Следующий месяц"
        disabled={disabled || (!allowFuture && month >= currentMonth())}
      >
        <ChevronRight size={17} />
      </button>
    </div>
  );
}
