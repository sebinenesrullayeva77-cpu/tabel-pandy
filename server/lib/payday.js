import { addMonths, todayISO } from './dates.js';

export function nextPayday(payoutDay, today = todayISO()) {
  const [year, month, day] = today.split('-').map(Number);
  const safeDay = Math.min(Number(payoutDay) || 10, new Date(year, month, 0).getDate());
  if (day <= safeDay) return `${today.slice(0, 7)}-${String(safeDay).padStart(2, '0')}`;
  const next = addMonths(today.slice(0, 7), 1);
  const [nextYear, nextMonth] = next.split('-').map(Number);
  const nextSafe = Math.min(Number(payoutDay) || 10, new Date(nextYear, nextMonth, 0).getDate());
  return `${next}-${String(nextSafe).padStart(2, '0')}`;
}
