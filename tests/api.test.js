import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../server/db/index.js';
import { seedDatabase } from '../server/db/seed.js';
import { createApp } from '../server/app.js';
import { hashPassword } from '../server/lib/auth.js';
import { config } from '../server/config.js';

const ADMIN_PASSWORD = 'PandaAdmin2026!';
const EMPLOYEE_PASSWORD = 'Panda2026!';
const TEST_MONTH = '2026-11';

describe('PANDA API v1', () => {
  let db;
  let server;
  let baseUrl;
  let adminCookie;
  let adminCsrf;
  let employeeCookie;
  let employeeCsrf;
  let annaId;
  let adminEmail;
  let employeeEmail;

  before(async () => {
    db = openDatabase(':memory:');
    // Tests explicitly enable demo data; the application only enables it via SEED_DEMO_DATA.
    const previousSeedDemoData = config.seedDemoData;
    config.seedDemoData = true;
    try {
      seedDatabase(db, { force: true });
    } finally {
      config.seedDemoData = previousSeedDemoData;
    }

    // Get actual emails from seeded users
    const adminUser = db.prepare("SELECT email FROM users WHERE role = 'admin'").get();
    const employeeUser = db.prepare("SELECT email, employee_id FROM users WHERE role = 'employee'").get();
    adminEmail = adminUser?.email;
    employeeEmail = employeeUser?.email;
    
    if (!adminEmail || !employeeEmail) {
      throw new Error('Failed to get seeded user emails');
    }

    db.prepare('UPDATE users SET must_change_password = 0, password_hash = ? WHERE email = ?')
      .run(hashPassword(ADMIN_PASSWORD), adminEmail);
    db.prepare('UPDATE users SET must_change_password = 0, password_hash = ? WHERE email = ?')
      .run(hashPassword(EMPLOYEE_PASSWORD), employeeEmail);

    const app = createApp(db, { serveClient: false });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => server.once('listening', resolve));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${address.port}`;

    const anna = db.prepare('SELECT id FROM employees WHERE full_name = ?').get('Анна Волкова');
    annaId = Number(anna.id);
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    try {
      db.close();
    } catch {
      // ignore close errors during teardown
    }
  });

  async function login(email, password) {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, remember: true })
    });
    const data = await response.json().catch(() => null);
    const setCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : response.headers.get('set-cookie')
        ? [response.headers.get('set-cookie')]
        : [];
    const cookie = setCookies.map((item) => item.split(';')[0]).join('; ');
    return { status: response.status, data, cookie };
  }

  async function api(path, { method = 'GET', cookie = null, csrf = null, json, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (cookie) headers.Cookie = cookie;
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const hasBody = json !== undefined || body !== undefined;
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: hasBody ? JSON.stringify(json !== undefined ? json : body) : undefined
    });
    const buffer = Buffer.from(await response.arrayBuffer());
    const text = buffer.toString('utf8');
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    const setCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : response.headers.get('set-cookie')
        ? [response.headers.get('set-cookie')]
        : [];
    const responseCookie = setCookies.map((item) => item.split(';')[0]).join('; ');
    return {
      status: response.status,
      data,
      text,
      buffer,
      headers: response.headers,
      cookie: responseCookie || cookie
    };
  }

  async function upload(path, { cookie = null, csrf = null, fields = {}, file }) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
    form.append('file', new Blob([file.content], { type: file.type || 'text/csv' }), file.name);
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const response = await fetch(`${baseUrl}${path}`, { method: 'POST', headers, body: form });
    const data = await response.json().catch(() => null);
    return { status: response.status, data };
  }

  test('rejects unauthenticated requests', async () => {
    const employees = await api('/api/v1/employees');
    assert.equal(employees.status, 401);

    const dashboard = await api('/api/v1/dashboard');
    assert.equal(dashboard.status, 401);

    const portalOverview = await api('/api/v1/portal/overview');
    assert.equal(portalOverview.status, 401);
  });

  test('admin login returns an admin session without forced password change', async () => {
    const loginResult = await login(adminEmail, ADMIN_PASSWORD);
    assert.equal(loginResult.status, 200);
    assert.equal(loginResult.data.user.role, 'admin');
    assert.equal(loginResult.data.user.mustChangePassword, false);

    adminCookie = loginResult.cookie;
    adminCsrf = loginResult.data.csrfToken || null;

    const me = await api('/api/v1/auth/me', { cookie: adminCookie });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.role, 'admin');
    assert.equal(me.data.csrfToken, adminCsrf);
  });

  test('employee login returns an employee session', async () => {
    const loginResult = await login(employeeEmail, EMPLOYEE_PASSWORD);
    assert.equal(loginResult.status, 200);
    assert.equal(loginResult.data.user.role, 'employee');
    assert.equal(loginResult.data.user.mustChangePassword, false);
    assert.equal(loginResult.data.user.employeeId, annaId);

    employeeCookie = loginResult.cookie;
    employeeCsrf = loginResult.data.csrfToken || null;
  });

  test('employee cannot access admin endpoints', async () => {
    const employees = await api('/api/v1/employees', { cookie: employeeCookie });
    assert.equal(employees.status, 403);

    const dashboard = await api('/api/v1/dashboard', { cookie: employeeCookie });
    assert.equal(dashboard.status, 403);

    const audit = await api('/api/v1/audit', { cookie: employeeCookie });
    assert.equal(audit.status, 403);
  });

  test('admin can read the dashboard for the selected month', async () => {
    const dashboard = await api('/api/v1/dashboard?month=2026-11', { cookie: adminCookie });
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.data.month, '2026-11');
    assert.ok(dashboard.data.kpi);
    assert.ok(Array.isArray(dashboard.data.hoursByDay));
  });

  test('timesheet entries lock after payroll approval and unlock after returning to draft', async () => {
    const create = await api('/api/v1/timesheets/entry', {
      method: 'PUT',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: {
        employeeId: annaId,
        date: '2026-11-20',
        type: 'work',
        hours: 8,
        overtimeHours: 0,
        startTime: '09:00',
        endTime: '17:00',
        comment: 'Smoke тест'
      }
    });
    assert.equal(create.status, 200);

    const generate = await api('/api/v1/payroll/generate', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: '2026-11', autoFillMissing: false, notes: 'Smoke тест' }
    });
    assert.equal(generate.status, 200);

    const approve = await api('/api/v1/payroll/status', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: '2026-11', status: 'approved' }
    });
    assert.equal(approve.status, 200);

    const locked = await api('/api/v1/timesheets/entry', {
      method: 'PUT',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: {
        employeeId: annaId,
        date: '2026-11-20',
        type: 'work',
        hours: 8,
        overtimeHours: 0,
        startTime: '09:00',
        endTime: '17:00'
      }
    });
    assert.equal(locked.status, 409);
    assert.equal(locked.data.error.code, 'TIMESHEET_LOCKED');

    const reopen = await api('/api/v1/payroll/status', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: '2026-11', status: 'draft' }
    });
    assert.equal(reopen.status, 200);

    const unlocked = await api('/api/v1/timesheets/entry', {
      method: 'PUT',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: {
        employeeId: annaId,
        date: '2026-11-20',
        type: 'work',
        hours: 8,
        overtimeHours: 0,
        startTime: '09:00',
        endTime: '17:00'
      }
    });
    assert.equal(unlocked.status, 200);
  });

  test('payroll can be generated, listed and approved for a past month', async () => {
    const reopenOct = await api('/api/v1/payroll/status', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: '2026-10', status: 'draft' }
    });
    assert.equal(reopenOct.status, 200);

    const generate = await api('/api/v1/payroll/generate', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: '2026-10', autoFillMissing: false, notes: 'Smoke закрытие' }
    });
    assert.equal(generate.status, 200);

    const list = await api('/api/v1/payroll?month=2026-10', { cookie: adminCookie });
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.data.items));
    assert.ok(list.data.items.length > 0);

    const approve = await api('/api/v1/payroll/status', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: '2026-10', status: 'approved' }
    });
    assert.equal(approve.status, 200);
  });

  test('employee paid by hourly rate uses worked hours from timesheet', async () => {
    const patch = await api('/api/v1/employees/' + annaId, {
      method: 'PATCH',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { paymentType: 'hourly', hourlyRate: 250, baseSalary: 0 }
    });
    assert.equal(patch.status, 200);

    const generate = await api('/api/v1/payroll/generate', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: TEST_MONTH, autoFillMissing: false, notes: 'Smoke почасовая ставка' }
    });
    assert.equal(generate.status, 200);

    const list = await api('/api/v1/payroll?month=' + TEST_MONTH, { cookie: adminCookie });
    assert.equal(list.status, 200);
    const item = list.data.items.find((row) => row.employeeId === annaId);
    assert.ok(item, 'payroll item for employee was not found');
    assert.equal(item.hourlyRate, 250);
    assert.equal(item.basePay, 0);
    assert.ok(Number(item.hourlyPay) > 0);
    assert.equal(item.gross, Number(item.hourlyPay));
  });

  test('payroll status cannot transition from draft directly to paid', async () => {
    const reset = await api('/api/v1/payroll/status', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: TEST_MONTH, status: 'draft' }
    });
    assert.equal(reset.status, 200);

    const paidDirect = await api('/api/v1/payroll/status', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { month: TEST_MONTH, status: 'paid' }
    });
    assert.equal(paidDirect.status, 409);
    assert.equal(paidDirect.data.error.code, 'INVALID_STATUS_TRANSITION');
  });

  test('PATCH employee status terminated deactivates account and sessions', async () => {
    const terminate = await api('/api/v1/employees/' + annaId, {
      method: 'PATCH',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { status: 'terminated', terminationDate: '2026-11-20' }
    });
    assert.equal(terminate.status, 200);

    const user = db.prepare('SELECT id, is_active FROM users WHERE email = ?').get(employeeEmail);
    assert.equal(user.is_active, 0);

    const sessions = db.prepare('SELECT id FROM sessions WHERE user_id = ?').all(user.id);
    assert.equal(sessions.length, 0);

    const restore = await api('/api/v1/employees/' + annaId + '/restore', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { reason: 'Восстановление для теста' }
    });
    assert.equal(restore.status, 200);
    db.prepare('UPDATE users SET is_active = 1, must_change_password = 0, updated_at = ? WHERE id = ?')
      .run(new Date().toISOString(), user.id);

    const relogin = await login(employeeEmail, EMPLOYEE_PASSWORD);
    employeeCookie = relogin.cookie;
    employeeCsrf = relogin.data.csrfToken || employeeCsrf;
  });

  test('exports reports to Excel and CSV', async () => {
    const excel = await api('/api/v1/reports/export?type=timesheet&format=xlsx&month=2026-11', { cookie: adminCookie });
    assert.equal(excel.status, 200);
    assert.ok(String(excel.headers.get('content-type') || '').includes('spreadsheet'));
    assert.equal(excel.buffer.subarray(0, 2).toString('hex'), '504b');

    const csv = await api('/api/v1/reports/export?type=payroll&format=csv&month=2026-11', { cookie: adminCookie });
    assert.equal(csv.status, 200);
    assert.ok(String(csv.headers.get('content-type') || '').includes('text/csv'));
  });

  test('google export reports unconfigured state', async () => {
    const result = await api('/api/v1/reports/google/export', {
      method: 'POST',
      cookie: adminCookie,
      csrf: adminCsrf,
      json: { type: 'timesheet', month: '2026-11', spreadsheetId: 'smoke-spreadsheet-id' }
    });
    assert.equal(result.status, 503);
    assert.equal(result.data.error.code, 'GOOGLE_NOT_CONFIGURED');
  });

  test('downloads timesheet and accrual import templates', async () => {
    for (const type of ['timesheet', 'accruals']) {
      const result = await api(`/api/v1/reports/template/${type}`, { cookie: adminCookie });
      assert.equal(result.status, 200);
      assert.ok(String(result.headers.get('content-type') || '').includes('spreadsheet'));
      assert.equal(result.buffer.subarray(0, 2).toString('hex'), '504b');
    }
  });

  test('imports timesheet entries from CSV', async () => {
    const employee = db.prepare('SELECT employee_number, full_name FROM employees ORDER BY id LIMIT 1').get();
    const csv = [
      'Табельный номер;ФИО;Дата;Тип записи;Часы;Переработка;Комментарий',
      `${employee.employee_number};${employee.full_name};2026-11-21;work;7;1;Импорт табеля`
    ].join('\n');
    const result = await upload('/api/v1/reports/import/timesheet', {
      cookie: adminCookie,
      csrf: adminCsrf,
      fields: { month: TEST_MONTH },
      file: { name: 'timesheet.csv', content: csv }
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.errors.length, 0);
    assert.equal(result.data.created + result.data.updated, 1);

    const entry = db.prepare(
      `SELECT te.hours, te.overtime_hours FROM timesheet_entries te
       JOIN employees e ON e.id = te.employee_id
       WHERE te.work_date = ? AND e.employee_number = ?`
    ).get('2026-11-21', employee.employee_number);
    assert.equal(entry.hours, 7);
    assert.equal(entry.overtime_hours, 1);
  });

  test('imports accruals into a draft payroll period', async () => {
    const item = db.prepare(
      `SELECT pi.employee_id, e.employee_number, e.full_name
       FROM payroll_items pi
       JOIN payroll_periods pp ON pp.id = pi.period_id
       JOIN employees e ON e.id = pi.employee_id
       WHERE pp.period = ? ORDER BY pi.id LIMIT 1`
    ).get(TEST_MONTH);
    assert.ok(item);

    const csv = [
      'Табельный номер;ФИО;Премия;Удержание;Комментарий',
      `${item.employee_number};${item.full_name};5000;1000;Импорт начислений`
    ].join('\n');
    const result = await upload('/api/v1/reports/import/accruals', {
      cookie: adminCookie,
      csrf: adminCsrf,
      fields: { month: TEST_MONTH },
      file: { name: 'accruals.csv', content: csv }
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.errors.length, 0);
    assert.equal(result.data.updated, 1);

    const updated = db.prepare(
      `SELECT pi.bonus, pi.deduction FROM payroll_items pi
       JOIN payroll_periods pp ON pp.id = pi.period_id
       WHERE pp.period = ? AND pi.employee_id = ?`
    ).get(TEST_MONTH, item.employee_id);
    assert.equal(updated.bonus, 5000);
    assert.equal(updated.deduction, 1000);
  });

  test('requires a valid CSRF token for state-changing requests', async () => {
    const withoutToken = await api('/api/v1/auth/logout', { method: 'POST', cookie: adminCookie });
    assert.equal(withoutToken.status, 403);
    assert.equal(withoutToken.data.error.code, 'CSRF_FAILED');

    const stillAuthenticated = await api('/api/v1/auth/me', { cookie: adminCookie });
    assert.equal(stillAuthenticated.status, 200);

    const withToken = await api('/api/v1/auth/logout', { method: 'POST', cookie: adminCookie, csrf: adminCsrf });
    assert.equal(withToken.status, 200);
  });

  test('employee portal overview returns own data', async () => {
    const overview = await api('/api/v1/portal/overview', { cookie: employeeCookie });
    assert.equal(overview.status, 200);
    // Portal returns employee data from employees table, not user account
    assert.equal(overview.data.employee.email, 'a.volkova@panda.ru');
  });
});
