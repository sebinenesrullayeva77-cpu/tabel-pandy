import { ENTRY_TYPES } from '../lib/constants.js';
import { formatDate } from '../lib/format.js';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

export function CalendarMonth({
  month,
  days = [],
  entries = {},
  compact = false,
  interactive = false,
  onSelect,
  highlightToday = true
}) {
  const firstWeekday = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const blanks = (firstWeekday + 6) % 7;
  return (
    <div className={`calendar ${compact ? 'calendar-compact' : ''}`}>
      <div className="calendar-weekdays">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="calendar-grid">
        {Array.from({ length: blanks }, (_, index) => (
          <span key={`blank-${index}`} className="calendar-blank" />
        ))}
        {days.map((day) => {
          const entry = entries?.[day.date];
          const meta = entry ? ENTRY_TYPES[entry.type] : null;
          const content = (
            <>
              <span className="calendar-day-number">{day.day}</span>
              {entry && (
                <span className={`calendar-entry calendar-entry-${meta?.tone || 'neutral'}`}>
                  {entry.type === 'work' ? (
                    <>
                      <strong>{entry.hours}</strong>
                      <small>ч{entry.overtimeHours > 0 ? ` +${entry.overtimeHours}` : ''}</small>
                    </>
                  ) : (
                    <>
                      <strong>{meta?.short || '•'}</strong>
                      <small>{meta?.label?.split(' ')[0]}</small>
                    </>
                  )}
                </span>
              )}
              {day.isHoliday && !entry && <span className="calendar-note">{day.holidayName || 'Праздник'}</span>}
            </>
          );
          const classes = [
            'calendar-day',
            day.isWeekend ? 'is-weekend' : '',
            day.isHoliday ? 'is-holiday' : '',
            day.isToday && highlightToday ? 'is-today' : '',
            day.isFuture ? 'is-future' : '',
            entry ? `has-entry entry-${meta?.tone || 'neutral'}` : ''
          ].filter(Boolean).join(' ');
          const title = [
            formatDate(day.date, { weekday: true }),
            day.holidayName,
            entry ? `${meta?.label}: ${entry.hours || 0} ч${entry.overtimeHours ? `, переработка ${entry.overtimeHours} ч` : ''}` : null,
            entry?.comment
          ].filter(Boolean).join(' · ');
          if (interactive) {
            return (
              <button
                key={day.date}
                type="button"
                className={classes}
                title={title}
                onClick={() => onSelect?.(day, entry || null)}
              >
                {content}
              </button>
            );
          }
          return (
            <div key={day.date} className={classes} title={title}>
              {content}
            </div>
          );
        })}
      </div>
      {!compact && (
        <div className="calendar-legend">
          {['work', 'vacation', 'sick', 'business_trip', 'absent'].map((type) => (
            <span key={type}>
              <i className={`legend-dot legend-${ENTRY_TYPES[type].tone}`} />
              {ENTRY_TYPES[type].label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
