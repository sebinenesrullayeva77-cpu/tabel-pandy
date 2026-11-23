import crypto from 'node:crypto';
import { config, getGoogleCredentialsRaw } from '../config.js';
import { HttpError } from './errors.js';
import { buildReport } from './exporter.js';
import { extractEmployeeRecords, importEmployeeRecords } from './importer.js';
import { monthLabel } from './dates.js';

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file'
];

let cachedCredentials = null;
let cachedToken = null;

export function loadGoogleCredentials() {
  if (cachedCredentials) return cachedCredentials;
  const raw = getGoogleCredentialsRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.client_email || !parsed.private_key) {
      throw new Error('В JSON нет client_email или private_key');
    }
    cachedCredentials = {
      clientEmail: parsed.client_email,
      privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
      projectId: parsed.project_id || null
    };
    return cachedCredentials;
  } catch (error) {
    throw new HttpError(500, `Не удалось прочитать ключ Google: ${error.message}`, 'GOOGLE_CONFIG_ERROR');
  }
}

export function googleStatus() {
  try {
    const credentials = loadGoogleCredentials();
    if (!credentials) {
      return {
        configured: false,
        serviceAccountEmail: null,
        projectId: null,
        message: 'Google Sheets не настроен. Добавьте сервисный ключ в .env и перезапустите сервер.'
      };
    }
    return {
      configured: true,
      serviceAccountEmail: credentials.clientEmail,
      projectId: credentials.projectId,
      message: 'Сервисный ключ Google загружен.'
    };
  } catch (error) {
    return {
      configured: false,
      serviceAccountEmail: null,
      projectId: null,
      message: error.message
    };
  }
}

function base64url(value) {
  return Buffer.from(value).toString('base64url');
}

export async function getGoogleAccessToken(force = false) {
  const credentials = loadGoogleCredentials();
  if (!credentials) {
    throw new HttpError(503, 'Google Sheets не настроен. Добавьте GOOGLE_SERVICE_ACCOUNT_FILE в .env.', 'GOOGLE_NOT_CONFIGURED');
  }
  if (!force && cachedToken && cachedToken.expiresAt > Date.now() + 60000) {
    return cachedToken.token;
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = base64url(JSON.stringify({
    iss: credentials.clientEmail,
    scope: SCOPES.join(' '),
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const signature = crypto.createSign('RSA-SHA256').update(`${header}.${payload}`).sign(credentials.privateKey, 'base64url');
  const assertion = `${header}.${payload}.${signature}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion
    })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = body.error_description || body.error || `HTTP ${response.status}`;
    throw new HttpError(502, `Google отклонил ключ: ${message}`, 'GOOGLE_AUTH_ERROR');
  }
  cachedToken = {
    token: body.access_token,
    expiresAt: Date.now() + (Number(body.expires_in) || 3600) * 1000
  };
  return cachedToken.token;
}

async function googleFetch(url, { method = 'GET', body = null, raw = false } = {}) {
  const token = await getGoogleAccessToken();
  const response = await fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body ? { 'content-type': 'application/json' } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  if (raw) {
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));
      throw new HttpError(502, googleErrorMessage(errorBody, response.status), 'GOOGLE_API_ERROR');
    }
    return response;
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new HttpError(502, googleErrorMessage(data, response.status), 'GOOGLE_API_ERROR');
  }
  return data;
}

function googleErrorMessage(body, status) {
  const message = body?.error?.message || body?.error_description || `HTTP ${status}`;
  if (status === 404) {
    return `Google-таблица не найдена или у сервисного аккаунта нет доступа. Откройте доступ к таблице для сервисного email. (${message})`;
  }
  if (status === 403) {
    return `Нет прав на Google-таблицу. Выдайте сервисному аккаунту права редактора. (${message})`;
  }
  return `Ошибка Google Sheets: ${message}`;
}

function escapeSheetTitle(title) {
  return `'${String(title).replace(/'/g, "''")}'`;
}

function sanitizeSheetName(title) {
  return String(title || 'Отчёт').replace(/[\\/*?:[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Отчёт';
}

export async function testGoogleConnection() {
  const credentials = loadGoogleCredentials();
  if (!credentials) {
    throw new HttpError(503, 'Google Sheets не настроен', 'GOOGLE_NOT_CONFIGURED');
  }
  await getGoogleAccessToken(true);
  return { ok: true, serviceAccountEmail: credentials.clientEmail };
}

export async function createSpreadsheet(title, sheetTitle = 'Лист 1') {
  const data = await googleFetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    body: {
      properties: { title, locale: 'ru_RU', timeZone: 'Europe/Moscow' },
      sheets: [{ properties: { title: sanitizeSheetName(sheetTitle), gridProperties: { frozenRowCount: 5 } } }]
    }
  });
  return { id: data.spreadsheetId, url: data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}` };
}

export async function shareSpreadsheet(spreadsheetId, email, role = 'writer') {
  if (!email) return false;
  try {
    await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}/permissions?sendNotificationEmail=false&supportsAllDrives=true`,
      {
        method: 'POST',
        body: { role, type: 'user', emailAddress: email }
      }
    );
    return true;
  } catch (error) {
    if (error.status === 502) return false;
    throw error;
  }
}

export async function getSpreadsheetMeta(spreadsheetId) {
  return googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,properties,sheets.properties`,
  );
}

export async function ensureSheet(spreadsheetId, desiredTitle) {
  const title = sanitizeSheetName(desiredTitle);
  const meta = await getSpreadsheetMeta(spreadsheetId);
  const existing = meta.sheets?.find((sheet) => sheet.properties?.title === title);
  if (existing) return title;
  await googleFetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    body: { requests: [{ addSheet: { properties: { title, gridProperties: { frozenRowCount: 5 } } } }] }
  });
  return title;
}

export async function clearSheet(spreadsheetId, sheetTitle) {
  const range = `${escapeSheetTitle(sheetTitle)}!A1:ZZ10000`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:clear`,
    { method: 'POST', body: {} }
  );
}

export async function writeValues(spreadsheetId, sheetTitle, values) {
  const range = `${escapeSheetTitle(sheetTitle)}!A1`;
  const data = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`,
    { method: 'PUT', body: { majorDimension: 'ROWS', values } }
  );
  return data;
}

export async function readValues(spreadsheetId, range = 'A1:Z1000') {
  const data = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE`
  );
  return data.values || [];
}

export function reportToValues(report) {
  return [
    [report.title],
    [report.subtitle],
    [`Сформировано: ${new Date(report.generatedAt).toLocaleString('ru-RU')} · Табель Панды 1.0`],
    [],
    report.header,
    ...report.rows,
    report.totalRow,
    [],
    ...report.notes.map((note) => [note])
  ];
}

export async function exportReportToGoogle(db, {
  type, month, spreadsheetId = null, sheetName = null, shareWith = null, settings, departmentId = null, createNew = false
}) {
  if (!['timesheet', 'payroll', 'employees'].includes(type)) {
    throw new HttpError(400, 'Неизвестный тип отчёта', 'INVALID_TYPE');
  }
  if (type !== 'employees' && !month) {
    throw new HttpError(400, 'Укажите месяц отчёта', 'MONTH_REQUIRED');
  }
  const report = buildReport(db, type, month, settings, { departmentId });
  const desiredSheetName = sanitizeSheetName(sheetName || report.sheetName);
  let targetId = spreadsheetId;
  let created = false;
  let shared = false;
  if (!targetId) {
    const title = `${settings.companyShort || 'PANDA'} · ${report.title} · ${month ? monthLabel(month) : new Date().toLocaleDateString('ru-RU')}`;
    const spreadsheet = await createSpreadsheet(title, desiredSheetName);
    targetId = spreadsheet.id;
    created = true;
    if (shareWith) shared = await shareSpreadsheet(targetId, shareWith, 'writer');
  } else {
    const meta = await getSpreadsheetMeta(targetId);
    if (!meta?.spreadsheetId) throw new HttpError(404, 'Google-таблица не найдена', 'GOOGLE_NOT_FOUND');
  }
  const actualSheetName = created ? desiredSheetName : await ensureSheet(targetId, desiredSheetName);
  await clearSheet(targetId, actualSheetName);
  const values = reportToValues(report);
  await writeValues(targetId, actualSheetName, values);
  return {
    spreadsheetId: targetId,
    spreadsheetUrl: `https://docs.google.com/spreadsheets/d/${targetId}`,
    sheetName: actualSheetName,
    rows: values.length,
    created,
    sharedWith: shared ? shareWith : null,
    reportType: type
  };
}

export async function importEmployeesFromGoogle(db, { spreadsheetId, range = 'A1:Z1000', rangeName, settings, userId = null }) {
  if (!spreadsheetId) throw new HttpError(400, 'Укажите ID Google-таблицы', 'SPREADSHEET_REQUIRED');
  const values = await readValues(spreadsheetId, rangeName || range);
  if (!values.length) throw new HttpError(400, 'В указанном диапазоне нет данных', 'EMPTY_RANGE');
  const { records, issues } = extractEmployeeRecords(values);
  const result = importEmployeeRecords(db, records, { settings, userId });
  return {
    ...result,
    errors: [...issues.map((issue) => ({ row: issue.row, message: issue.message })), ...result.errors]
  };
}

export function resetGoogleCache() {
  cachedCredentials = null;
  cachedToken = null;
}
