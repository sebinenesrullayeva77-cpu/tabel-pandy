# Техническая документация «Табель Панды»

## 1. Обзор архитектуры

```
client/                React SPA (Vite) -> сборка в client/dist
server/                Express backend
  app.js               createApp(): middleware, CSP, маршруты API, SPA fallback, error handler
  config.js            env-конфигурация
  index.js             серверный процесс, сидинг, слушатель
  db/                  SQLite: schema.sql, index.js, seed.js
  lib/                 auth, admin-account, audit, accounts, validate, errors, dates, employees, timesheet-service, payroll-service, exporter, importer, google-sheets, payday
  routes/              auth, portal, employees, departments, timesheets, payroll, reports, dashboard, users, settings, audit
scripts/               операционные команды (reset-admin-password)
```

## 2. Запуск

- Backend: `node server/index.js` (dev: `node --watch-path=server server/index.js`).
- Frontend dev: `npm run dev:client` (Vite, proxy `/api` -> localhost:8080).
- Frontend prod: `npm run build`; сервер отдаёт `client/dist`.
- Production start: `npm start` (`cross-env NODE_ENV=production node server/index.js`).

## 3. Переменные окружения

- Сервер: `PORT`, `HOST`, `NODE_ENV`, `APP_URL`.
- База: `DB_PATH`, `DATA_DIR`.
- Сеансы: `SESSION_DAYS`, `REMEMBER_DAYS`, `COOKIE_SECURE`, `TRUST_PROXY`.
- Сид: `ADMIN_EMAIL`, `ADMIN_PASSWORD` (администратор создаётся всегда), `EMPLOYEE_EMAIL`, `EMPLOYEE_PASSWORD` (только при `SEED_DEMO_DATA=true`), `SEED_DEMO_DATA`.
- Google Sheets: `GOOGLE_SERVICE_ACCOUNT_JSON`, `GOOGLE_SERVICE_ACCOUNT_FILE`.

## 4. API

Базовый путь: `/api/v1` (+ health: `/api/health`, `/api/v1/health`).

- Auth: `POST /auth/login`, `POST /auth/logout`, `POST /auth/change-password`, `GET /auth/me`, `GET /auth/sessions`, `DELETE /auth/sessions/:id`.
- Portal: `GET /portal/overview`, `GET /portal/timesheet`, `GET /portal/payroll`, `GET /portal/payroll/:month`, `GET /portal/profile`.
- Admin (middleware `requireAdmin`): employees, departments, timesheets, payroll, reports, dashboard, users, settings, audit.

## 5. База данных (SQLite, node:sqlite)

Таблицы: `meta`, `departments`, `employees`, `salary_history`, `users`, `sessions`, `timesheet_entries`, `payroll_periods`, `payroll_items`, `holidays`, `settings`, `audit_log`.

## 6. Безопасность

- Helmet (CSP, nosniff, HSTS при production), compression, cookieParser, JSON limit 2mb.
- CSRF для всех state-changing запросов к `/api`.
- Origin check для `/api` state-changing запросов.
- Rate limit login: 25 / 15 мин.
- scrypt; lockout 5 попыток / 15 минут; сессии httpOnly; forced password change.
- Аудит действий.

## 7. Бэкап и восстановление

- Описание: `backup.md`, `restore.md`.

## 8. Текущие известные проблемы (итоги аудита)

- Критические ошибки запуска (см. итоговый отчёт аудита).
- Отсутствие production-запуска без dev-зависимостей.
- Демо-загрузка и логирование временных паролей.
- Моки дашборда.
- Небезопасные переходы статусов/формулы в экспортах.

См. `final-audit-report.md` в корне `docs/`.
