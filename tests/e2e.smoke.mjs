import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8090';
const ARTIFACTS = path.resolve('e2e-artifacts');
fs.mkdirSync(ARTIFACTS, { recursive: true });

const ADMIN_EMAIL = 'admin@panda.ru';
const ADMIN_TEMP = 'PandaAdmin2026!';
const ADMIN_NEW = 'PandaAdmin2026New!';
const EMPLOYEE_EMAIL = 'a.volkova@panda.ru';
const EMPLOYEE_TEMP = 'Panda2026!';
const EMPLOYEE_NEW = 'PandaAnna2026!';

const results = { admin: [], employee: [], screenshots: [], errors: [] };

function track(page, label) {
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    // 401 при проверке сессии на экране входа — ожидаемое поведение.
    if (message.text().includes('status of 401')) return;
    results.errors.push(`[${label}] console: ${message.text()}`);
  });
  page.on('pageerror', (error) => results.errors.push(`[${label}] pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) results.errors.push(`[${label}] HTTP ${response.status()} ${response.url()}`);
  });
}

async function login(page, email, password) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Войти в систему' }).click();
}

async function changePassword(page, currentPassword, newPassword) {
  await page.waitForURL('**/change-password', { timeout: 20000 });
  await page.locator('input[autocomplete="current-password"]').fill(currentPassword);
  const newInputs = page.locator('input[autocomplete="new-password"]');
  await newInputs.nth(0).fill(newPassword);
  await newInputs.nth(1).fill(newPassword);
  await page.getByRole('button', { name: 'Сохранить новый пароль' }).click();
}

async function shot(page, name) {
  const file = path.join(ARTIFACTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  results.screenshots.push(file);
}

async function visitAdminPage(page, navLabel, expectedPath, expectedTitle, file) {
  await page.getByRole('link', { name: navLabel, exact: true }).first().click();
  await page.waitForURL(`**${expectedPath}`, { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await page.getByRole('heading', { level: 1, name: expectedTitle }).waitFor({ state: 'visible', timeout: 20000 });
  await shot(page, file);
  results.admin.push(`${navLabel} → «${expectedTitle}» OK`);
}

async function visitPortalPage(page, navLabel, expectedPath, expectedTitle, file) {
  await page.getByRole('link', { name: navLabel, exact: true }).first().click();
  await page.waitForURL(`**${expectedPath}`, { timeout: 20000 });
  await page.waitForLoadState('networkidle');
  await page.getByRole('heading', { level: 1, name: expectedTitle }).waitFor({ state: 'visible', timeout: 20000 });
  await shot(page, file);
  results.employee.push(`${navLabel} → «${expectedTitle}» OK`);
}

const browser = await chromium.launch();
try {
  // ---------- Администратор ----------
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const admin = await adminContext.newPage();
  track(admin, 'admin');

  await login(admin, ADMIN_EMAIL, ADMIN_TEMP);
  await changePassword(admin, ADMIN_TEMP, ADMIN_NEW);
  await admin.waitForURL('**/admin', { timeout: 20000 });
  await admin.waitForLoadState('networkidle');
  await admin.getByRole('heading', { level: 1 }).first().waitFor({ state: 'visible', timeout: 20000 });
  await shot(admin, 'admin-01-dashboard');
  results.admin.push('Вход → смена временного пароля → дашборд OK');

  await visitAdminPage(admin, 'Сотрудники', '/admin/employees', 'Сотрудники', 'admin-02-employees');
  await admin.goto(`${BASE}/admin/accounts`, { waitUntil: 'networkidle' });
  await admin.getByRole('heading', { level: 1, name: 'Доступы' }).waitFor({ state: 'visible', timeout: 20000 });
  await shot(admin, 'admin-03-accounts');
  results.admin.push('Доступы → «Доступы» OK');
  await visitAdminPage(admin, 'Рабочее время', '/admin/timesheet', 'Табель', 'admin-04-timesheet');
  await visitAdminPage(admin, 'Зарплаты', '/admin/payroll', 'Зарплата', 'admin-05-payroll');
  await visitAdminPage(admin, 'Финансы', '/admin/finance', 'Финансовый учёт', 'admin-06-finance');
  await visitAdminPage(admin, 'Отчеты', '/admin/reports', 'Отчёты', 'admin-07-reports');
  await visitAdminPage(admin, 'Google Sheets', '/admin/google-sheets', 'Google Sheets', 'admin-08-google-sheets');
  await visitAdminPage(admin, 'Excel', '/admin/excel', 'Excel и CSV', 'admin-09-excel');
  await admin.goto(`${BASE}/admin/audit`, { waitUntil: 'networkidle' });
  await admin.getByRole('heading', { level: 1, name: 'Журнал действий' }).waitFor({ state: 'visible', timeout: 20000 });
  await shot(admin, 'admin-10-audit');
  results.admin.push('Журнал действий → «Журнал действий» OK');
  await visitAdminPage(admin, 'Настройки', '/admin/settings', 'Настройки', 'admin-08-settings');

  // Портал недоступен администратору
  await admin.goto(`${BASE}/portal`, { waitUntil: 'networkidle' });
  await admin.waitForURL('**/admin', { timeout: 20000 });
  results.admin.push('Администратора не пускает в /portal (редирект) OK');

  await adminContext.close();

  // ---------- Сотрудник ----------
  const employeeContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const employee = await employeeContext.newPage();
  track(employee, 'employee');

  await login(employee, EMPLOYEE_EMAIL, EMPLOYEE_TEMP);
  await changePassword(employee, EMPLOYEE_TEMP, EMPLOYEE_NEW);
  await employee.waitForURL('**/portal', { timeout: 20000 });
  await employee.waitForLoadState('networkidle');
  await employee.locator('.portal-hero, h1').first().waitFor({ state: 'visible', timeout: 20000 });
  await shot(employee, 'portal-01-overview');
  results.employee.push('Вход сотрудника → смена пароля → обзор OK');

  await visitPortalPage(employee, 'Мой табель', '/portal/timesheet', 'Мой табель', 'portal-02-timesheet');
  await visitPortalPage(employee, 'Зарплата', '/portal/salary', 'Мои выплаты', 'portal-03-salary');
  await visitPortalPage(employee, 'Профиль', '/portal/profile', 'Обо мне', 'portal-04-profile');

  // Админ-разделы сотруднику недоступны
  await employee.goto(`${BASE}/admin`, { waitUntil: 'networkidle' });
  await employee.waitForURL('**/portal', { timeout: 20000 });
  results.employee.push('Сотрудника не пускает в /admin (редирект) OK');

  await employeeContext.close();
} finally {
  await browser.close();
}

const summary = {
  ok: results.errors.length === 0,
  adminChecks: results.admin,
  employeeChecks: results.employee,
  screenshots: results.screenshots,
  errors: results.errors
};
console.log(JSON.stringify(summary, null, 2));
process.exit(results.errors.length === 0 ? 0 : 1);
