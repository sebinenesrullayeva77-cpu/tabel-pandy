import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

const LOG_DIR = path.join(config.dataDir, 'logs');

function getLogFile() {
  return path.join(LOG_DIR, `app-${new Date().toISOString().slice(0, 10)}.log`);
}

function ensureLogDir() {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

const LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3
};

const currentLevel = config.nodeEnv === 'production' ? LEVELS.INFO : LEVELS.DEBUG;

function formatMessage(level, message, details) {
  const timestamp = new Date().toISOString();
  const base = `${timestamp} [${level}] ${message}`;
  if (details) {
    try {
      return `${base} ${JSON.stringify(details)}`;
    } catch {
      return `${base} [unserializable details]`;
    }
  }
  return base;
}

function writeToFile(line) {
  try {
    ensureLogDir();
    fs.appendFileSync(getLogFile(), `${line}\n`);
  } catch {
    // Файловое логирование не должно падать приложение
  }
}

export function logFile(level, message, details) {
  if (LEVELS[level] < currentLevel) return;
  
  const line = formatMessage(level, message, details);
  writeToFile(line);
  
  // В development дублируем в консоль
  if (config.nodeEnv !== 'production') {
    const consoleMethod = level === 'ERROR' ? console.error : level === 'WARN' ? console.warn : console.log;
    consoleMethod(line);
  }
}

export function debug(message, details) { logFile('DEBUG', message, details); }
export function info(message, details) { logFile('INFO', message, details); }
export function warn(message, details) { logFile('WARN', message, details); }
export function error(message, details) { logFile('ERROR', message, details); }

// Логирование HTTP запросов (для middleware)
export function logRequest(req, res, startTime) {
  const duration = Date.now() - startTime;
  const { method, originalUrl, ip } = req;
  const status = res.statusCode;
  
  // Не логируем health checks и статику
  if (originalUrl.startsWith('/api/health') || originalUrl.startsWith('/assets/')) return;
  
  const details = {
    method,
    url: originalUrl,
    status,
    durationMs: duration,
    ip: ip || req.headers['x-forwarded-for'] || 'unknown',
    userAgent: req.get('user-agent')
  };
  
  if (status >= 500) {
    error('HTTP Request', details);
  } else if (status >= 400) {
    warn('HTTP Request', details);
  } else {
    info('HTTP Request', details);
  }
}

// Обработчик ожидаемых ошибок (не считаются "unhandled")
export function logExpectedError(context, error) {
  warn(`Expected error in ${context}`, {
    message: error.message,
    code: error.code,
    status: error.status
  });
}

export function setupProcessHandlers() {
  process.on('uncaughtException', (err) => {
    error('Uncaught Exception', {
      message: err.message,
      stack: err.stack
    });
    // Даем время на запись лога
    setTimeout(() => process.exit(1), 100);
  });

  process.on('unhandledRejection', (reason) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    const stack = reason instanceof Error ? reason.stack : undefined;
    error('Unhandled Rejection', { message, stack });
    setTimeout(() => process.exit(1), 100);
  });
}