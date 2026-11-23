import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as dotenv from 'dotenv';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Загружаем .env.demo для demo-режима, иначе .env
const isDemo = process.env.NODE_ENV === 'demo';
const envFile = isDemo ? '.env.demo' : '.env';
dotenv.config({ path: path.join(rootDir, envFile), quiet: true });

function envBool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

function envInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

const dataDir = path.resolve(rootDir, process.env.DATA_DIR || 'data');
fs.mkdirSync(dataDir, { recursive: true });

const isProduction = process.env.NODE_ENV === 'production';

// Demo-специфичные дефолты
const demoDefaults = {
  port: 8081,
  dbPath: path.join('data', 'demo-panda.db'),
  cookieSecure: true,
  trustProxy: true,
  seedDemoData: true,
  sessionDays: 1,
  rememberDays: 1
};

const prodDefaults = {
  cookieSecure: true,
  trustProxy: true,
  seedDemoData: false
};

const devDefaults = {
  cookieSecure: false,
  trustProxy: false,
  seedDemoData: true
};

let defaults = devDefaults;
if (isProduction) defaults = prodDefaults;
if (isDemo) defaults = demoDefaults;

const appUrl = process.env.APP_URL || '';
const isHttps = appUrl.startsWith('https://');
const seedDemoData = envBool(process.env.SEED_DEMO_DATA, defaults.seedDemoData);

// Безопасность: в production секреты обязательны (fail-fast при отсутствии/placeholder)
const PLACEHOLDER_SECRET_PREFIX = 'CHANGE_ME_';
const isPlaceholderSecret = (value) => !value || String(value).startsWith(PLACEHOLDER_SECRET_PREFIX);
if (isProduction) {
  if (isPlaceholderSecret(process.env.ADMIN_PASSWORD)) {
    throw new Error('ADMIN_PASSWORD is missing or is a placeholder (CHANGE_ME_*). Refusing to start production without a secure admin password.');
  }
  // Пароль демо-сотрудника нужен только при включённом демо-сидинге.
  if (seedDemoData && isPlaceholderSecret(process.env.EMPLOYEE_PASSWORD)) {
    throw new Error('EMPLOYEE_PASSWORD is missing or is a placeholder (CHANGE_ME_*). Refusing to seed demo employees in production without a secure password.');
  }
}

export const config = {
  rootDir,
  port: envInt(process.env.PORT, defaults.port),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  isDemo,
  appUrl,
  dbPath: path.resolve(rootDir, process.env.DB_PATH || defaults.dbPath),
  dataDir,
  sessionDays: envInt(process.env.SESSION_DAYS, defaults.sessionDays ?? 7),
  rememberDays: envInt(process.env.REMEMBER_DAYS, defaults.rememberDays ?? 30),
  cookieName: 'panda_session',
  cookieSecure: envBool(process.env.COOKIE_SECURE, isHttps),
  trustProxy: envBool(process.env.TRUST_PROXY, defaults.trustProxy),
  seedAdminEmail: (process.env.ADMIN_EMAIL || 'admin@panda.ru').toLowerCase(),
  seedAdminPassword: process.env.ADMIN_PASSWORD || (isDemo ? 'DemoAdmin2026!' : 'PandaAdmin2026!'),
  seedAdminName: process.env.ADMIN_NAME || 'Администратор',
  seedEmployeeEmail: (process.env.EMPLOYEE_EMAIL || 'a.volkova@panda.ru').toLowerCase(),
  seedEmployeePassword: process.env.EMPLOYEE_PASSWORD || (isDemo ? 'DemoUser2026!' : 'Panda2026!'),
  seedDemoData,
  googleServiceAccountJson: process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '',
  googleServiceAccountFile: process.env.GOOGLE_SERVICE_ACCOUNT_FILE || '',
  version: '1.0.0'
};

export function getGoogleCredentialsRaw() {
  if (config.googleServiceAccountJson.trim()) return config.googleServiceAccountJson.trim();
  if (config.googleServiceAccountFile.trim()) {
    const filePath = path.resolve(config.rootDir, config.googleServiceAccountFile.trim());
    if (fs.existsSync(filePath)) return fs.readFileSync(filePath, 'utf8');
  }
  return '';
}
