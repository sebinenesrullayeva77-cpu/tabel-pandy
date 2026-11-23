import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

export const DEFAULT_SETTINGS = {
  company_name: 'ООО «Панда»',
  company_short: 'PANDA',
  company_tagline: 'Люди. Время. Результат.',
  currency: 'RUB',
  workday_hours: '8',
  overtime_multiplier: '1.5',
  tax_rate: '13',
  sick_pay_percent: '100',
  missing_days_policy: 'standard',
  payout_day: '10',
  timezone: 'Europe/Moscow',
  payroll_note: 'Выплата заработной платы производится два раза в месяц.'
};

const SETTING_TYPES = {
  company_name: 'string',
  company_short: 'string',
  company_tagline: 'string',
  currency: 'currency',
  workday_hours: 'hours',
  overtime_multiplier: 'multiplier',
  tax_rate: 'percent',
  sick_pay_percent: 'percent',
  missing_days_policy: 'enum:standard,zero',
  payout_day: 'day',
  timezone: 'string',
  payroll_note: 'string'
};

export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(fs.readFileSync(schemaPath, 'utf8'));
  db.exec('PRAGMA user_version = 1;');

  const insertSetting = db.prepare(
    'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING'
  );
  const now = new Date().toISOString();
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, value, now);
  }
  return db;
}

export function settingTypes() {
  return SETTING_TYPES;
}

export function readSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const raw = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const merged = { ...DEFAULT_SETTINGS, ...raw };
  return {
    companyName: merged.company_name,
    companyShort: merged.company_short,
    companyTagline: merged.company_tagline,
    currency: merged.currency,
    workdayHours: Number(merged.workday_hours),
    overtimeMultiplier: Number(merged.overtime_multiplier),
    taxRate: Number(merged.tax_rate),
    sickPayPercent: Number(merged.sick_pay_percent),
    missingDaysPolicy: merged.missing_days_policy,
    payoutDay: Number(merged.payout_day),
    timezone: merged.timezone,
    payrollNote: merged.payroll_note,
    raw: merged
  };
}

export function writeSetting(db, key, value) {
  const type = SETTING_TYPES[key];
  if (!type) throw new Error(`Unknown setting: ${key}`);
  const normalized = normalizeSetting(type, value);
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, normalized, new Date().toISOString());
  return normalized;
}

function normalizeSetting(type, value) {
  if (type === 'string') {
    return String(value ?? '').trim().slice(0, 500);
  }
  if (type === 'currency') {
    const currency = String(value ?? '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) throw new Error('Валюта должна быть ISO-кодом из 3 букв');
    return currency;
  }
  if (type === 'hours') {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 1 || number > 24) throw new Error('Рабочий день должен быть от 1 до 24 часов');
    return String(number);
  }
  if (type === 'multiplier') {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 1 || number > 5) throw new Error('Коэффициент переработки должен быть от 1 до 5');
    return String(number);
  }
  if (type === 'percent') {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0 || number > 100) throw new Error('Процент должен быть от 0 до 100');
    return String(number);
  }
  if (type === 'day') {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 1 || number > 31) throw new Error('День выплаты должен быть от 1 до 31');
    return String(number);
  }
  if (type.startsWith('enum:')) {
    const allowed = type.slice(5).split(',');
    if (!allowed.includes(String(value))) throw new Error('Недопустимое значение настройки');
    return String(value);
  }
  throw new Error('Unknown setting type');
}

export function camelizeKey(key) {
  return key.replace(/_([a-z0-9])/g, (_, char) => char.toUpperCase());
}

export function camelize(value) {
  if (Array.isArray(value)) return value.map(camelize);
  if (value && typeof value === 'object' && !Buffer.isBuffer(value) && !(value instanceof Date)) {
    const result = {};
    for (const [key, item] of Object.entries(value)) {
      result[camelizeKey(key)] = camelize(item);
    }
    return result;
  }
  return value;
}

export function nowISO() {
  return new Date().toISOString();
}
