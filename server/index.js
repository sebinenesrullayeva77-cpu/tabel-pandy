import { config } from './config.js';
import { info, error, setupProcessHandlers } from './lib/logger.js';
import { openDatabase } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { seedDemoDatabase } from './db/seed-demo.js';
import { createApp } from './app.js';
import { cleanupSessions } from './lib/auth.js';

const isDemo = config.nodeEnv === 'demo';

// Выбираем конфигурацию в зависимости от режима
const dbPath = isDemo ? config.dbPath : config.dbPath; // config.dbPath уже указывает на demo-panda.db в .env.demo
const seedFn = isDemo ? seedDemoDatabase : seedDatabase;

console.log('[INDEX] Opening database at:', dbPath);
const db = openDatabase(dbPath);
console.log('[INDEX] Database opened successfully');

console.log('[INDEX] Running seed...');
let seedResult;
try {
  seedResult = seedFn(db, { force: isDemo }); // force=true для демо чтобы пересоздавать при каждом запуске
} catch (err) {
  console.error('[INDEX] Seed failed:', err.message);
  error('seed_failed', { error: err.message, mode: config.nodeEnv });
  try { db.close(); } catch { /* ignore */ }
  process.exit(1);
}
console.log('[INDEX] Seed completed:', seedResult);

console.log('[INDEX] Creating app...');
const app = createApp(db);
console.log('[INDEX] App created');

cleanupSessions(db);
const cleanupTimer = setInterval(() => cleanupSessions(db), 6 * 60 * 60 * 1000);
cleanupTimer.unref();

setupProcessHandlers();

// Global error handlers for debugging
process.on('uncaughtException', (err) => {
  console.error('[UNCAUGHT EXCEPTION]', err);
  error('uncaught_exception', { error: err?.message, stack: err?.stack });
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('[UNHANDLED REJECTION]', reason);
  error('unhandled_rejection', { reason: String(reason) });
  process.exit(1);
});

const server = app.listen(config.port, config.host, (err) => {
  if (err) {
    console.error('[SERVER LISTEN ERROR]', err);
    error('server_listen_error', { error: err?.message, stack: err?.stack });
    process.exit(1);
  }
  info('server_started', { port: config.port, mode: config.nodeEnv, pid: process.pid, demo: isDemo });
  console.log('');
  console.log('  🐼  Табель Панды 1.0');
  console.log(`  Сервер:  http://localhost:${config.port}`);
  console.log(`  База:    ${dbPath}`);
  console.log(`  Режим:   ${config.nodeEnv}${isDemo ? ' (DEMO)' : ''}`);
  if (!isDemo) {
    if (seedResult.adminCreated) {
      console.log(`  Администратор создан: ${seedResult.adminEmail}`);
      console.log('  При первом входе система попросит сменить временный пароль.');
    } else if (seedResult.adminEmail) {
      console.log(`  Администратор уже существует: ${seedResult.adminEmail} (пароль не изменён)`);
    }
  }
  if (seedResult.seeded) {
    console.log('');
    console.log(`  ${isDemo ? 'Демо-данные загружены' : 'Демонстрационные данные созданы (SEED_DEMO_DATA=true)'}.`);
    if (!isDemo) console.log(`  Администратор: ${seedResult.adminEmail}`);
    console.log(`  Кабинет сотрудника: ${seedResult.employeeEmail}`);
    console.log('  Пароли задаются переменными окружения и не выводятся в лог.');
    if (isDemo) {
      console.log('  ⚠️  DEMO-режим: данные сбрасываются при перезапуске.');
    }
    console.log('');
  }
});

function shutdown(signal) {
  info('server_shutdown', { signal });
  console.log(`\n${signal}: остановка сервера…`);
  server.close(() => {
    try { db.close(); } catch { /* ignore */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));