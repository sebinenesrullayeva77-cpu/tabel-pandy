import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { config } from './config.js';
import { camelize } from './db/index.js';
import { HttpError } from './lib/errors.js';
import { requireAdmin, requireAuth, requireCsrf, requireEmployee } from './lib/auth.js';
import { info, warn, error as logError, logRequest, logExpectedError } from './lib/logger.js';
import { createAuthRouter } from './routes/auth.js';
import { createEmployeesRouter } from './routes/employees.js';
import { createDepartmentsRouter } from './routes/departments.js';
import { createTimesheetsRouter } from './routes/timesheets.js';
import { createPayrollRouter } from './routes/payroll.js';
import { createReportsRouter } from './routes/reports.js';
import { createDashboardRouter } from './routes/dashboard.js';
import { createUsersRouter } from './routes/users.js';
import { createSettingsRouter } from './routes/settings.js';
import { createAuditRouter } from './routes/audit.js';
import { createPortalRouter } from './routes/portal.js';
import { createFeedbackRouter, createAdminFeedbackRouter } from './routes/feedback.js';

function allowedOrigin(origin, req) {
  if (!origin) return true;
  const ownOrigin = `${req.protocol}://${req.get('host')}`;
  const allowed = new Set([ownOrigin]);
  if (config.appUrl) {
    try {
      allowed.add(new URL(config.appUrl).origin);
    } catch {
      // Ignore malformed configured URL.
    }
  }
  if (!config.isProduction) {
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  }
  return allowed.has(origin);
}

export function createApp(db, { serveClient = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy ? 1 : false);

  // VERY EARLY DEBUG: Log at the very start of middleware chain
  app.use((req, res, next) => {
    console.log(`[EARLY-REQ] ${req.method} ${req.originalUrl} from ${req.ip}`);
    next();
  });

  // DEBUG: Log all incoming requests
  app.use((req, res, next) => {
    const start = Date.now();
    console.log(`[REQ] ${req.method} ${req.originalUrl} from ${req.ip}`);
    res.on('finish', () => {
      console.log(`[RES] ${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
    });
    res.on('close', () => {
      if (!res.writableEnded) {
        console.log(`[CLOSED] ${req.method} ${req.originalUrl} connection closed before response`);
      }
    });
    next();
  });

  // Error handler for middleware errors
  app.use((err, req, res, next) => {
    console.error('[MIDDLEWARE ERROR]', err);
    next(err);
  });

  const isHttps = config.appUrl && config.appUrl.startsWith('https://');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: isHttps ? [] : null
      }
    },
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'no-referrer' }
  }));
  app.use(compression());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(cookieParser());

  app.use((req, res, next) => {
    const originalJson = res.json.bind(res);
    res.json = (body) => originalJson(camelize(body));
    if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) return next();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const origin = req.get('origin');
    if (!allowedOrigin(origin, req)) {
      return next(new HttpError(403, 'Запрос отклонён: недопустимый источник', 'ORIGIN_FORBIDDEN'));
    }
    return next();
  });

  app.use((req, res, next) => {
    if (!req.path.startsWith('/api')) return next();
    const start = Date.now();
    res.on('finish', () => {
      logRequest(req, res, start);
    });
    next();
  });

  const health = (req, res) => {
    console.log('[HEALTH] Request received');
    try {
      let database = 'ok';
      try {
        console.log('[HEALTH] Testing DB connection...');
        db.prepare('SELECT 1 AS ok').get();
        console.log('[HEALTH] DB connection OK');
      } catch (dbErr) {
        console.error('[HEALTH] DB connection failed:', dbErr);
        database = 'error';
      }
      const response = {
        status: database === 'ok' ? 'ok' : 'degraded',
        version: config.version,
        database,
        time: new Date().toISOString()
      };
      console.log('[HEALTH] Sending response:', response);
      res.json(response);
      console.log('[HEALTH] Response sent');
    } catch (err) {
      console.error('[HEALTH] Unhandled error:', err);
      res.status(500).json({ error: 'Internal server error' });
    }
  };
  app.get('/api/health', health);
  app.get('/api/v1/health', health);

  app.use('/api/v1/auth', createAuthRouter(db));

  const api = express.Router();
  api.use(requireAuth(db));
  api.use(requireCsrf);
  api.use('/portal', requireEmployee, createPortalRouter(db));
  api.use('/employees', requireAdmin, createEmployeesRouter(db));
  api.use('/departments', requireAdmin, createDepartmentsRouter(db));
  api.use('/timesheets', requireAdmin, createTimesheetsRouter(db));
  api.use('/payroll', requireAdmin, createPayrollRouter(db));
  api.use('/reports', requireAdmin, createReportsRouter(db));
  api.use('/dashboard', requireAdmin, createDashboardRouter(db));
  api.use('/users', requireAdmin, createUsersRouter(db));
  api.use('/settings', requireAdmin, createSettingsRouter(db));
  api.use('/audit', requireAdmin, createAuditRouter(db));
  api.use('/feedback', createFeedbackRouter(db));
  api.use('/admin/feedback', requireAdmin, createAdminFeedbackRouter(db));
  api.use((req, res, next) => next(new HttpError(404, 'Метод API не найден', 'API_NOT_FOUND')));
  app.use('/api/v1', api);

  app.use('/api', (req, res, next) => next(new HttpError(404, 'Метод API не найден', 'API_NOT_FOUND')));

  if (serveClient) {
    const distPath = path.join(config.rootDir, 'client', 'dist');
    if (fs.existsSync(distPath)) {
      console.log(`[STATIC] Serving client from: ${distPath}`);
      app.use('/assets', express.static(path.join(distPath, 'assets'), {
        immutable: true,
        maxAge: '1y'
      }));
      app.use(express.static(distPath, { index: false, maxAge: '1h' }));
      app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
        if (!String(req.get('accept') || '').includes('text/html')) return next();
        const indexPath = path.join(distPath, 'index.html');
        console.log(`[SPA] Serving index.html for ${req.originalUrl}`);
        res.sendFile(indexPath, (err) => {
          if (err) {
            console.error(`[SPA ERROR] sendFile failed for ${indexPath}:`, err);
            if (!res.headersSent) {
              next(err);
            }
          }
        });
      });
    } else {
      app.get('/', (req, res) => {
        res.type('html').send(
          '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Табель Панды</title>' +
          '<body style="font-family:sans-serif;background:#F6F4EE;color:#14201A;padding:48px">' +
          '<h1>Табель Панды · API работает</h1>' +
          '<p>Клиент ещё не собран. Выполните <code>npm run build</code> или запустите <code>npm run dev:client</code> для разработки.</p>' +
          '<p>Проверка сервера: <a href="/api/health">/api/health</a></p></body></html>'
        );
      });
    }
  }

  app.use((req, res, next) => {
    next(new HttpError(404, 'Страница не найдена', 'NOT_FOUND'));
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    let status = error.status || 500;
    let code = error.code || 'INTERNAL_ERROR';
    let message = error.message || 'Внутренняя ошибка сервера';
    let details = error.details || null;

    if (error instanceof multer.MulterError) {
      status = 400;
      code = 'UPLOAD_ERROR';
      message = error.code === 'LIMIT_FILE_SIZE'
        ? 'Файл слишком большой. Максимальный размер — 10 МБ.'
        : 'Не удалось загрузить файл';
    } else if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
      status = 400;
      code = 'INVALID_JSON';
      message = 'Некорректный JSON в запросе';
    } else if (typeof error.code === 'string' && error.code.startsWith('SQLITE_CONSTRAINT')) {
      status = 409;
      code = 'CONFLICT';
      message = 'Операция конфликтует с существующими данными';
    }

    // Ожидаемые ошибки (не логируем как unhandled)
    const expectedErrors = ['GOOGLE_NOT_CONFIGURED', 'UNAUTHORIZED', 'CSRF_FAILED', 'ORIGIN_FORBIDDEN', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'VALIDATION_ERROR'];
    const isExpected = expectedErrors.includes(code) || status < 500;

    if (status >= 500 && !isExpected) {
      logError('Unhandled error', {
        message: error.message,
        stack: error.stack,
        code,
        status,
        path: req.path,
        method: req.method,
        user: req.user?.id
      });
      message = 'Внутренняя ошибка сервера. Попробуйте ещё раз.';
      details = null;
    } else if (!isExpected) {
      warn('Expected error', {
        message: error.message,
        code,
        status,
        path: req.path,
        method: req.method
      });
    }

    if (req.path.startsWith('/api')) {
      return res.status(status).json({
        error: {
          message,
          code,
          ...(details ? { details } : {})
        }
      });
    }
    return res.status(status).json({ error: { message, code } });
  });

  return app;
}
