import crypto from 'node:crypto';
import { config } from '../config.js';
import { HttpError, fail, forbidden } from './errors.js';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;

const DUMMY_SALT = crypto.randomBytes(16).toString('hex');
const DUMMY_HASH = crypto
  .scryptSync('not-a-real-password', Buffer.from(DUMMY_SALT, 'hex'), KEY_LENGTH, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024
  })
  .toString('hex');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, KEY_LENGTH, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  try {
    const parts = String(stored).split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') {
      crypto.scryptSync('invalid', Buffer.from(DUMMY_SALT, 'hex'), KEY_LENGTH);
      return false;
    }
    const [, n, r, p, saltHex, hashHex] = parts;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length, {
      N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024
    });
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function verifyDummyPassword(password) {
  const actual = crypto.scryptSync(String(password), Buffer.from(DUMMY_SALT, 'hex'), KEY_LENGTH, {
    N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 64 * 1024 * 1024
  });
  return crypto.timingSafeEqual(Buffer.from(DUMMY_HASH, 'hex'), actual);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(db, userId, req, { days = config.sessionDays, channel = 'web' } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const now = new Date();
  const expires = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO sessions (user_id, token_hash, csrf_token, channel, ip, user_agent, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    hashToken(token),
    csrfToken,
    channel,
    req.ip || null,
    String(req.get('user-agent') || '').slice(0, 400),
    now.toISOString(),
    now.toISOString(),
    expires.toISOString()
  );
  return { token, csrfToken, expiresAt: expires.toISOString(), days };
}

export function setSessionCookie(res, token, days) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: days * 24 * 60 * 60 * 1000
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(config.cookieName, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/'
  });
}

export function extractToken(req) {
  const authHeader = req.get('authorization') || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    return { token: authHeader.slice(7).trim(), channel: 'api' };
  }
  const cookieToken = req.cookies?.[config.cookieName];
  if (cookieToken) return { token: cookieToken, channel: 'web' };
  return { token: null, channel: null };
}

export function getAuthContext(db, req) {
  const { token, channel } = extractToken(req);
  if (!token) return null;
  const session = db.prepare(
    `SELECT s.*, u.email, u.role, u.employee_id, u.is_active, u.must_change_password, u.password_hash
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`
  ).get(hashToken(token));
  if (!session) return null;
  if (new Date(session.expires_at) <= new Date()) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    return null;
  }
  if (!session.is_active) {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
    return null;
  }
  const now = Date.now();
  const lastSeen = new Date(session.last_seen_at).getTime();
  if (now - lastSeen > 5 * 60 * 1000) {
    db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id = ?').run(new Date(now).toISOString(), session.id);
  }
  const user = {
    id: session.user_id,
    email: session.email,
    role: session.role,
    employeeId: session.employee_id,
    isActive: Boolean(session.is_active),
    mustChangePassword: Boolean(session.must_change_password)
  };
  return { user, session, authChannel: channel, token, tokenHash: hashToken(token) };
}

export function requireAuth(db) {
  return (req, res, next) => {
    const context = getAuthContext(db, req);
    if (!context) {
      return next(new HttpError(401, 'Требуется авторизация', 'UNAUTHORIZED'));
    }
    req.auth = context;
    req.user = context.user;
    if (context.user.mustChangePassword) {
      const allowed = new Set([
        '/api/v1/auth/me',
        '/api/v1/auth/change-password',
        '/api/v1/auth/logout'
      ]);
      if (!allowed.has(req.originalUrl.split('?')[0])) {
        return next(new HttpError(403, 'Сначала смените временный пароль', 'PASSWORD_CHANGE_REQUIRED'));
      }
    }
    return next();
  };
}

export function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.auth) return next(new HttpError(401, 'Требуется авторизация', 'UNAUTHORIZED'));
  if (req.auth.authChannel === 'api') return next();
  const provided = String(req.get('x-csrf-token') || '');
  const expected = String(req.auth.session.csrf_token || '');
  if (!provided || !expected || provided.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) {
    return next(new HttpError(403, 'Ошибка проверки безопасности запроса. Обновите страницу.', 'CSRF_FAILED'));
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return next(forbidden('Доступ разрешён только администраторам'));
  return next();
}

export function requireEmployee(req, res, next) {
  if (req.user?.role !== 'employee') return next(forbidden('Доступ разрешён только сотрудникам'));
  if (!req.user.employeeId) return next(forbidden('Учётная запись не привязана к сотруднику'));
  return next();
}

// New generic role‑check middleware
export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) return next(new HttpError(401, 'Требуется авторизация', 'UNAUTHORIZED'));
    if (!allowedRoles.includes(req.user.role)) return next(forbidden('Недостаточно прав'));
    return next();
  };
}

export function publicUser(db, user) {
  if (!user) return null;
  let employee = null;
  if (user.employee_id ?? user.employeeId) {
    const employeeId = user.employee_id ?? user.employeeId;
    employee = db.prepare(
      `SELECT e.id, e.employee_number, e.full_name, e.position, e.email, e.status,
              e.department_id, d.name AS department_name, d.color AS department_color
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id WHERE e.id = ?`
    ).get(employeeId);
  }
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    employeeId: user.employee_id ?? user.employeeId ?? null,
    isActive: Boolean(user.is_active ?? user.isActive ?? true),
    mustChangePassword: Boolean(user.must_change_password ?? user.mustChangePassword),
    displayName: employee?.full_name || (user.role === 'admin' ? 'Администратор' : user.email),
    employee: employee ? {
      id: employee.id,
      employeeNumber: employee.employee_number,
      fullName: employee.full_name,
      position: employee.position,
      email: employee.email,
      status: employee.status,
      departmentId: employee.department_id,
      departmentName: employee.department_name,
      departmentColor: employee.department_color
    } : null
  };
}

export function revokeUserSessions(db, userId, exceptSessionId = null) {
  if (exceptSessionId) {
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').run(userId, exceptSessionId);
  } else {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }
}

export function cleanupSessions(db) {
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
}

export function assertAdminAction(req, message = 'Недостаточно прав') {
  if (req.user?.role !== 'admin') fail(403, message, 'FORBIDDEN');
}
