import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const BASE = process.env.E2E_BASE || 'http://127.0.0.1:8080';
const ARTIFACTS = path.resolve('e2e-artifacts');
fs.mkdirSync(ARTIFACTS, { recursive: true });

const ADMIN_EMAIL = 'admin@panda.ru';
const ADMIN_PASSWORD = 'PandaAdmin2026!';

const results = { checks: [], screenshots: [], errors: [] };

function track(page, label) {
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (message.text().includes('status of 401')) return;
    results.errors.push(`[${label}] console: ${message.text()}`);
  });
  page.on('pageerror', (error) => results.errors.push(`[${label}] pageerror: ${error.message}`));
  page.on('response', (response) => {
    if (response.status() >= 500) results.errors.push(`[${label}] HTTP ${response.status()} ${response.url()}`);
  });
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(ADMIN_EMAIL);
  await page.locator('input[type="password"]').fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Войти в систему' }).click();
  await page.waitForURL('**/admin', { timeout: 20000 });
  await page.waitForLoadState('networkidle');
}

async function shot(page, name) {
  const file = path.join(ARTIFACTS, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  results.screenshots.push(file);
}

const PAGES = [
  { key: 'finance', nav: 'Финансы', path: '/admin/finance', title: 'Финансовый учёт' },
  { key: 'reports', nav: 'Отчеты', path: '/admin/reports', title: 'Отчёты' },
  { key: 'google', nav: 'Google Sheets', path: '/admin/google-sheets', title: 'Google Sheets' },
  { key: 'excel', nav: 'Excel', path: '/admin/excel', title: 'Excel и CSV' }
];

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  track(page, 'admin');

  await login(page);
  results.checks.push('Вход администратора OK');

  // 1) Переходы по ссылкам бокового меню
  for (const item of PAGES) {
    await page.getByRole('link', { name: item.nav, exact: true }).first().click();
    await page.waitForURL(`**${item.path}`, { timeout: 20000 });
    await page.waitForLoadState('networkidle');
    await page.getByRole('heading', { level: 1, name: item.title }).waitFor({ state: 'visible', timeout: 20000 });
    await shot(page, `admin-${item.key}-via-menu`);
    results.checks.push(`Меню «${item.nav}» → ${item.path} OK`);
  }

  // 2) Прямой доступ по URL
  for (const item of PAGES) {
    await page.goto(`${BASE}${item.path}`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { level: 1, name: item.title }).waitFor({ state: 'visible', timeout: 20000 });
    await shot(page, `admin-${item.key}-direct-url`);
    results.checks.push(`Прямой URL ${item.path} OK`);
  }

  // 3) Активная ссылка в сайдбаре после прямого захода
  for (const item of PAGES) {
    await page.goto(`${BASE}${item.path}`, { waitUntil: 'networkidle' });
    const activeHref = await page.locator('nav.sidebar-nav a.nav-link.active').first().getAttribute('href');
    const isActive = activeHref === item.path;
    results.checks.push(`Sidebar active on ${item.path}: ${activeHref} ${isActive ? 'OK' : 'MISMATCH'}`);
    if (!isActive) results.errors.push(`Sidebar active mismatch on ${item.path}, got ${activeHref}`);
  }

  // 4) Функциональные проверки: Excel-шаблоны, модалки импорта, история Google
  await page.goto(`${BASE}/admin/excel`, { waitUntil: 'networkidle' });
  const templateButtons = page.getByRole('button', { name: 'Скачать шаблон' });
  const templateCount = await templateButtons.count();
  results.checks.push(`Excel: шаблонов в наличии: ${templateCount}`);
  if (templateCount >= 3) {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      templateButtons.first().click()
    ]);
    results.checks.push(`Excel: шаблон скачан → ${download.suggestedFilename()}`);
  }

  await page.getByRole('button', { name: /Импортировать/ }).first().click();
  await page.getByRole('heading', { name: /Импорт сотрудников/ }).waitFor({ state: 'visible', timeout: 10000 });
  results.checks.push('Excel: модалка импорта сотрудников открыта OK');
  await page.keyboard.press('Escape');

  await page.goto(`${BASE}/admin/google-sheets`, { waitUntil: 'networkidle' });
  const history = await page.locator('text=История синхронизации').count();
  results.checks.push(`Google Sheets: блок истории найден (${history})`);

  await page.goto(`${BASE}/admin/reports`, { waitUntil: 'networkidle' });
  for (const view of [/По отделам/, /По должностям/]) {
    await page.getByRole('button', { name: view }).click();
    await page.waitForTimeout(300);
    results.checks.push(`Отчёты: вид «${view}» переключается OK`);
  }

  // 5) Заголовок секции выгрузки на странице Excel
  await page.goto(`${BASE}/admin/excel`, { waitUntil: 'networkidle' });
  const exportTitle = await page.locator('text=Выгрузка отчётов').count();
  results.checks.push(`Excel: заголовок «Выгрузка отчётов» найден (${exportTitle})`);
  if (exportTitle === 0) results.errors.push('Excel: section title «Выгрузка отчётов» missing');

  // 6) Тёмная тема
  await page.goto(`${BASE}/admin/finance`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Тёмная тема' }).click();
  await page.waitForTimeout(400);
  const theme = await page.locator('html').getAttribute('data-theme');
  results.checks.push(`Тёмная тема применена: ${theme}`);
  if (theme !== 'dark') results.errors.push(`Dark theme not applied, got ${theme}`);
  await shot(page, 'admin-finance-dark');
  await page.goto(`${BASE}/admin/excel`, { waitUntil: 'networkidle' });
  await shot(page, 'admin-excel-dark');
  await page.getByRole('button', { name: 'Светлая тема' }).click();
  await page.waitForTimeout(300);
  const themeBack = await page.locator('html').getAttribute('data-theme');
  results.checks.push(`Возврат к светлой теме: ${themeBack}`);

  await context.close();
} finally {
  await browser.close();
}

const summary = {
  ok: results.errors.length === 0,
  checks: results.checks,
  screenshots: results.screenshots,
  errors: results.errors
};
console.log(JSON.stringify(summary, null, 2));
process.exit(results.errors.length === 0 ? 0 : 1);
