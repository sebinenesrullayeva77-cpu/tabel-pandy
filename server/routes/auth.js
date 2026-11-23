import express from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import {
  clearSessionCookie,
  createSession,
  hashPassword,
  publicUser,
  requireAuth,
  requireCsrf,
  revokeUserSessions,
  setSessionCookie,
  verifyDummyPassword,
  verifyPassword
} from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { email, text, validatePassword, bodyObject } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';

export function createAuthRouter(db) {
  const router = express.Router();
  const auth = requireAuth(db);

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 25,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: { message: 'Слишком много попыток входа. Попробуйте через 15 минут.', code: 'RATE_LIMITED' } }
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const body = bodyObject(req.body);
    const loginEmail = email(body.email, 'Email');
    const password = text(body.password, 'Пароль', { max: 128 });

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(loginEmail);
    if (!user) {
      verifyDummyPassword(password);
      audit(db, req, {
        action: 'auth.login_failed',
        entity: 'auth',
        details: { email: loginEmail, reason: 'unknown_user' },
        actorName: loginEmail
      });
      throw new HttpError(401, 'Неверный email или пароль', 'INVALID_CREDENTIALS');
    }

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      audit(db, req, {
        action: 'auth.login_locked',
        entity: 'auth',
        entityId: user.id,
        actorName: loginEmail
      });
      throw new HttpError(429, 'Учётная запись временно заблокирована из-за неверных попыток. Попробуйте позже.', 'ACCOUNT_LOCKED');
    }

    const passwordOk = verifyPassword(password, user.password_hash);
    if (!passwordOk) {
      const attempts = Number(user.failed_attempts || 0) + 1;
      const shouldLock = attempts >= 5;
      const lockedUntil = shouldLock ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?')
        .run(shouldLock ? 0 : attempts, lockedUntil, user.id);
      audit(db, req, {
        action: 'auth.login_failed',
        entity: 'auth',
        entityId: user.id,
        details: { email: loginEmail, attempts, locked: shouldLock },
        actorName: loginEmail
      });
      throw new HttpError(401, shouldLock
        ? 'Неверный пароль. Учётная запись заблокирована на 15 минут.'
        : 'Неверный email или пароль', 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      audit(db, req, {
        action: 'auth.login_failed',
        entity: 'auth',
        entityId: user.id,
        details: { reason: 'inactive' },
        actorName: loginEmail
      });
      throw new HttpError(401, 'Учётная запись отключена. Обратитесь к администратору.', 'ACCOUNT_DISABLED');
    }

    const days = body.remember ? config.rememberDays : config.sessionDays;
    const session = createSession(db, user.id, req, { days });
    setSessionCookie(res, session.token, days);
    db.prepare(
      'UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), user.id);
    audit(db, req, {
      action: 'auth.login',
      entity: 'auth',
      entityId: user.id,
      details: { email: user.email, role: user.role }
    });

    const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    res.json({
      user: publicUser(db, freshUser),
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      redirectTo: user.role === 'admin' ? '/admin' : '/portal'
    });
  });

  router.get('/me', auth, (req, res) => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({
      user: publicUser(db, user),
      csrfToken: req.auth.session.csrf_token,
      session: {
        id: req.auth.session.id,
        channel: req.auth.authChannel,
        expiresAt: req.auth.session.expires_at,
        createdAt: req.auth.session.created_at
      },
      app: { version: config.version }
    });
  });

  router.post('/logout', auth, requireCsrf, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.auth.session.id);
    clearSessionCookie(res);
    audit(db, req, { action: 'auth.logout', entity: 'auth', entityId: req.user.id });
    res.json({ ok: true });
  });

  router.post('/change-password', auth, requireCsrf, (req, res) => {
    const body = bodyObject(req.body);
    const currentPassword = text(body.currentPassword, 'Текущий пароль', { max: 128 });
    const newPassword = validatePassword(body.newPassword);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    if (!verifyPassword(currentPassword, user.password_hash)) {
      throw new HttpError(400, 'Текущий пароль указан неверно', 'INVALID_CURRENT_PASSWORD');
    }
    if (verifyPassword(newPassword, user.password_hash)) {
      throw new HttpError(400, 'Новый пароль должен отличаться от текущего', 'PASSWORD_UNCHANGED');
    }
    db.prepare(
      'UPDATE users SET password_hash = ?, must_change_password = 0, password_updated_at = ?, updated_at = ? WHERE id = ?'
    ).run(hashPassword(newPassword), new Date().toISOString(), new Date().toISOString(), user.id);
    revokeUserSessions(db, user.id, req.auth.session.id);
    audit(db, req, { action: 'auth.password_changed', entity: 'user', entityId: user.id });
    res.json({ ok: true, message: 'Пароль изменён. Другие сеансы завершены.' });
  });

  router.get('/sessions', auth, (req, res) => {
    const sessions = db.prepare(
      'SELECT id, channel, ip, user_agent, created_at, last_seen_at, expires_at FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC'
    ).all(req.user.id).map((row) => ({
      id: row.id,
      channel: row.channel,
      ip: row.ip,
      userAgent: row.user_agent,
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      expiresAt: row.expires_at,
      current: row.id === req.auth.session.id
    }));
    res.json({ sessions });
  });

  router.delete('/sessions/:id', auth, requireCsrf, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Некорректный сеанс', 'INVALID_ID');
    const session = db.prepare('SELECT id FROM sessions WHERE id = ? AND user_id = ?').get(id, req.user.id);
    if (!session) throw new HttpError(404, 'Сеанс не найден', 'NOT_FOUND');
    db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    if (id === req.auth.session.id) clearSessionCookie(res);
    audit(db, req, { action: 'auth.session_revoked', entity: 'session', entityId: id });
    res.json({ ok: true, current: id === req.auth.session.id });
  });

  return router;
}
