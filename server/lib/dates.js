const RU_MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const RU_MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

const RU_WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];

export function todayISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function currentMonth(date = new Date()) {
  return todayISO(date).slice(0, 7);
}

export function addMonths(month, delta) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function monthBounds(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    start: `${month}-01`,
    end: `${month}-${String(lastDay).padStart(2, '0')}`,
    days: lastDay,
    year,
    monthNumber
  };
}

export function datesOfMonth(month) {
  const { days } = monthBounds(month);
  return Array.from({ length: days }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`);
}

export function dateToUTCDate(dateISO) {
  const [year, month, day] = dateISO.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function weekday(dateISO) {
  return dateToUTCDate(dateISO).getUTCDay();
}

export function isWeekend(dateISO) {
  const day = weekday(dateISO);
  return day === 0 || day === 6;
}

export function isDateInRange(dateISO, start, end) {
  return dateISO >= start && dateISO <= (end || '9999-12-31');
}

export function holidayMap(holidays) {
  return new Map(holidays.map((holiday) => [holiday.date, holiday]));
}

export function workdaysOfMonth(month, holidays = []) {
  const holidayIndex = holidayMap(holidays);
  return datesOfMonth(month).filter((date) => {
    const holiday = holidayIndex.get(date);
    if (holiday) return Boolean(holiday.isWorkingDay);
    return !isWeekend(date);
  });
}

export function employeeWorkdays(month, hireDate, terminationDate, holidays = []) {
  return workdaysOfMonth(month, holidays).filter(
    (date) => date >= hireDate && (!terminationDate || date <= terminationDate)
  );
}

export function monthLabel(month, { short = false } = {}) {
  const { year, monthNumber } = monthBounds(month);
  const name = RU_MONTHS[monthNumber - 1];
  return short ? `${name.slice(0, 3)} ${year}` : `${name} ${year}`;
}

export function monthLabelCapitalized(month) {
  return monthLabel(month);
}

export function formatRuDate(dateISO, { withWeekday = false } = {}) {
  if (!dateISO) return '—';
  const [year, month, day] = dateISO.split('-');
  const base = `${day}.${month}.${year}`;
  if (!withWeekday) return base;
  return `${base}, ${RU_WEEKDAYS[weekday(dateISO)]}`;
}

export function formatRuDateLong(dateISO) {
  if (!dateISO) return '—';
  const [year, month, day] = dateISO.split('-').map(Number);
  return `${day} ${RU_MONTHS_GENITIVE[month - 1]} ${year}`;
}

export function cutoffForMonth(month, today = todayISO()) {
  const { end } = monthBounds(month);
  if (month > today.slice(0, 7)) return null;
  if (month === today.slice(0, 7)) return today;
  return end;
}

export function eachDate(start, end) {
  const dates = [];
  const cursor = dateToUTCDate(start);
  const last = dateToUTCDate(end);
  while (cursor <= last) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function roundHours(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function hoursBetween(startTime, endTime) {
  if (!startTime || !endTime) return null;
  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);
  if (![startHour, startMinute, endHour, endMinute].every(Number.isFinite)) return null;
  if (endHour < startHour || (endHour === startHour && endMinute <= startMinute)) return null;
  return roundHours((endHour * 60 + endMinute - startHour * 60 - startMinute) / 60);
}

export function isValidTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function weekdayShort(dateISO) {
  const labels = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  return labels[weekday(dateISO)];
}

export function currentYear() {
  return Number(todayISO().slice(0, 4));
}
