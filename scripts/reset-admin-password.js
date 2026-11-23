#!/usr/bin/env node
/**
 * Explicit administrator password setup / reset — PANDA «Табель Панды».
 *
 * Usage:
 *   npm run admin:reset-password                 # reset an existing admin
 *   npm run admin:create                         # create the admin if it is missing
 *
 * The password is taken from ADMIN_PASSWORD (via config.seedAdminPassword).
 * The command never prints the password or its hash.
 * It is intentionally NOT executed during normal application startup.
 */

import { config } from '../server/config.js';
import { openDatabase } from '../server/db/index.js';
import { resetAdminPassword } from '../server/lib/admin-account.js';
import { passwordProblem } from '../server/lib/validate.js';

const args = new Set(process.argv.slice(2));
const confirmed = args.has('--confirm') || args.has('--yes');
const createIfMissing = args.has('--create');

if (!confirmed) {
  console.error('Отказ: для изменения пароля администратора нужен явный флаг --confirm.');
  console.error('Используйте: npm run admin:reset-password');
  process.exit(1);
}

const password = String(config.seedAdminPassword || '');
if (!password || password.startsWith('CHANGE_ME_')) {
  console.error('ADMIN_PASSWORD не задан или содержит placeholder (CHANGE_ME_*).');
  console.error('Укажите сильный пароль в переменной окружения ADMIN_PASSWORD и повторите команду.');
  process.exit(1);
}

const problem = passwordProblem(password);
if (problem) {
  console.error(`ADMIN_PASSWORD не соответствует требованиям: ${problem}`);
  process.exit(1);
}

let db;
try {
  db = openDatabase(config.dbPath);
  const result = resetAdminPassword(db, { createIfMissing });

  if (result.ok) {
    if (result.status === 'created') {
      console.log(`Администратор создан: ${result.adminEmail}`);
    } else {
      console.log(`Пароль администратора обновлён: ${result.adminEmail}`);
    }
    console.log('При следующем входе потребуется сменить временный пароль.');
    console.log('Пароль и его хеш не выводятся.');
    process.exitCode = 0;
  } else {
    console.error(`Не удалось установить пароль администратора: ${result.reason}`);
    if (result.status === 'not_found') {
      console.error('Для первичной установки используйте: npm run admin:create');
    }
    process.exitCode = 1;
  }
} catch (err) {
  console.error('Ошибка сброса пароля администратора:', err.message);
  process.exitCode = 1;
} finally {
  try {
    db?.close();
  } catch {
    // ignore close errors
  }
}
