import crypto from 'node:crypto';
import { HttpError } from './errors.js';

export function bodyObject(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Ожидается JSON-объект', 'INVALID_BODY');
  }
  return body;
}

export function text(value, field, { required = true, min = 0, max = 255 } = {}) {
  const result = value === undefined || value === null ? '' : String(value).trim();
  if (!result) {
    if (required) throw new HttpError(400, `Поле «${field}» обязательно`, 'VALIDATION_ERROR', { field });
    return null;
  }
  if (result.length < min || result.length > max) {
    throw new HttpError(400, `Поле «${field}» должно содержать от ${min} до ${max} символов`, 'VALIDATION_ERROR', { field });
  }
  return result;
}

export function optionalText(value, field, max = 255) {
  return text(value, field, { required: false, max });
}

export function email(value, field = 'Email', { required = true } = {}) {
  const result = text(value, field, { required, max: 200 });
  if (!result) return null;
  const normalized = result.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized)) {
    throw new HttpError(400, `Поле «${field}» содержит некорректный адрес`, 'VALIDATION_ERROR', { field });
  }
  return normalized;
}

export function isoDate(value, field = 'Дата', { required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `Поле «${field}» обязательно`, 'VALIDATION_ERROR', { field });
    return null;
  }
  const result = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    throw new HttpError(400, `Поле «${field}» должно быть датой в формате ГГГГ-ММ-ДД`, 'VALIDATION_ERROR', { field });
  }
  const date = new Date(`${result}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== result) {
    throw new HttpError(400, `Поле «${field}» содержит некорректную дату`, 'VALIDATION_ERROR', { field });
  }
  return result;
}

export function month(value, field = 'Период') {
  const result = text(value, field, { required: true, min: 7, max: 7 });
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(result)) {
    throw new HttpError(400, `Поле «${field}» должно быть месяцем в формате ГГГГ-ММ`, 'VALIDATION_ERROR', { field });
  }
  return result;
}

export function numberInRange(value, field, min, max, { required = true, integer = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new HttpError(400, `Поле «${field}» обязательно`, 'VALIDATION_ERROR', { field });
    return null;
  }
  const result = Number(String(value).replace(',', '.'));
  if (!Number.isFinite(result) || result < min || result > max || (integer && !Number.isInteger(result))) {
    throw new HttpError(400, `Поле «${field}» должно быть числом от ${min} до ${max}`, 'VALIDATION_ERROR', { field });
  }
  return result;
}

export function oneOf(value, field, allowed) {
  const result = String(value ?? '').trim();
  if (!allowed.includes(result)) {
    throw new HttpError(400, `Недопустимое значение поля «${field}»`, 'VALIDATION_ERROR', { field, allowed });
  }
  return result;
}

export function bool(value, fallback = false) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

export function passwordProblem(password) {
  if (typeof password !== 'string') return 'Пароль обязателен';
  if (password.length < 10) return 'Пароль должен содержать не менее 10 символов';
  if (password.length > 128) return 'Пароль слишком длинный';
  if (!/[a-z]/.test(password)) return 'Пароль должен содержать строчные латинские буквы';
  if (!/[A-Z]/.test(password)) return 'Пароль должен содержать заглавные латинские буквы';
  if (!/\d/.test(password)) return 'Пароль должен содержать цифру';
  if (/^\s|\s$/.test(password)) return 'Пароль не должен начинаться или заканчиваться пробелом';
  return null;
}

export function validatePassword(password) {
  const problem = passwordProblem(password);
  if (problem) throw new HttpError(400, problem, 'WEAK_PASSWORD');
  return password;
}

export function generatePassword() {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const all = upper + lower + digits;
  const pick = (alphabet) => alphabet[crypto.randomInt(0, alphabet.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(upper), pick(lower), pick(digits)];
  while (chars.length < 14) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
