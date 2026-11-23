export const RU_MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

export const RU_MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

const RU_WEEKDAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const RU_WEEKDAYS_SHORT = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

export const CURRENCY_SYMBOLS = {
  RUB: '₽', KZT: '₸', BYN: 'Br', USD: '$', EUR: '€', UZS: 'soʻm', KGS: 'сом', AMD: '֏', GEL: '₾'
};

export function todayISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function currentMonth(date = new Date()) {
  return todayISO(date).slice(0, 7);
}

export function shiftMonth(month, delta) {
  const [year, monthNumber] = month.split('-').map(Number);
  const date = new Date(year, monthNumber - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function monthLabel(month, { short = false } = {}) {
  if (!month) return '—';
  const [year, number] = month.split('-').map(Number);
  const name = RU_MONTHS[number - 1];
  return short ? `${name.slice(0, 3)} ${year}` : `${name} ${year}`;
}

export function monthLabelLower(month) {
  if (!month) return '—';
  const [year, number] = month.split('-').map(Number);
  return `${RU_MONTHS_GENITIVE[number - 1]} ${year}`;
}

export function formatDate(value, { weekday = false } = {}) {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  if (!year || !month || !day) return '—';
  if (!weekday) return `${day}.${month}.${year}`;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return `${day}.${month}.${year}, ${RU_WEEKDAYS[date.getUTCDay()]}`;
}

export function formatDateLong(value) {
  if (!value) return '—';
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  return `${day} ${RU_MONTHS_GENITIVE[month - 1]} ${year}`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }).format(date);
}

export function timeAgo(value) {
  if (!value) return '—';
  const date = new Date(value);
  const seconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'только что';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} ${plural(minutes, 'минуту', 'минуты', 'минут')} назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ${plural(hours, 'час', 'часа', 'часов')} назад`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
  return formatDate(value);
}

export function formatMoney(value, currency = 'RUB', { decimals = 0, compact = false } = {}) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  if (compact && Math.abs(number) >= 1000000) {
    return `${(number / 1000000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} млн ${CURRENCY_SYMBOLS[currency] || currency}`;
  }
  if (compact && Math.abs(number) >= 100000) {
    return `${Math.round(number / 1000).toLocaleString('ru-RU')} тыс. ${CURRENCY_SYMBOLS[currency] || currency}`;
  }
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  }).format(number);
}

export function formatNumber(value, digits = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits
  }).format(number);
}

export function formatHours(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  const rounded = Math.round(number * 100) / 100;
  return `${rounded.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ч`;
}

export function initials(name) {
  return String(name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function plural(number, one, few, many) {
  const n = Math.abs(Number(number)) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return many;
  if (n1 > 1 && n1 < 5) return few;
  if (n1 === 1) return one;
  return many;
}

export function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 6) return 'Доброй ночи';
  if (hour < 12) return 'Доброе утро';
  if (hour < 18) return 'Добрый день';
  return 'Добрый вечер';
}

export function firstName(name) {
  return String(name || '').split(/\s+/)[0] || '';
}

export function weekdayShort(dateISO) {
  const date = new Date(`${dateISO}T00:00:00Z`);
  return RU_WEEKDAYS_SHORT[date.getUTCDay()];
}

export function weekdayName(dateISO) {
  const date = new Date(`${dateISO}T00:00:00Z`);
  return RU_WEEKDAYS[date.getUTCDay()];
}

export function daysInMonth(month) {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(year, monthNumber, 0).getDate();
}

export function monthDays(month) {
  return Array.from({ length: daysInMonth(month) }, (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`);
}

export function className(...values) {
  return values.filter(Boolean).join(' ');
}

export function percent(value, total) {
  if (!total) return 0;
  return Math.round((Number(value) / Number(total)) * 100);
}

export function truncate(value, length = 40) {
  const text = String(value || '');
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
}
