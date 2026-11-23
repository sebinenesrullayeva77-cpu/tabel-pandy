import express from 'express';
import { audit } from '../lib/audit.js';
import { createAccountRecord, getAccounts, resetAccountPassword } from '../lib/accounts.js';
import { bodyObject, bool, email, numberInRange, oneOf } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';

export function createUsersRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const search = String(req.query.search || '').trim().toLowerCase();
    let accounts = getAccounts(db);
    if (search) {
      accounts = accounts.filter((account) =>
        account.email.toLowerCase().includes(search) ||
        String(account.fullName || '').toLowerCase().includes(search)
      );
    }
    const summary = {
      total: accounts.length,
      admins: accounts.filter((account) => account.role === 'admin').length,
      employees: accounts.filter((account) => account.role === 'employee').length,
      active: accounts.filter((account) => account.isActive).length,
      locked: accounts.filter((account) => account.lockedUntil && new Date(account.lockedUntil) > new Date()).length,
      mustChange: accounts.filter((account) => account.mustChangePassword).length
    };
    res.json({ accounts, summary });
  });

  router.post('/', (req, res) => {
    const body = bodyObject(req.body);
    const role = oneOf(body.role || 'employee', 'Роль', ['admin', 'employee']);
    const loginEmail = email(body.email, 'Email для входа');
    let employeeId = null;
    if (role === 'employee') {
      employeeId = numberInRange(body.employeeId, 'Сотрудник', 1, 99999999, { integer: true });
      const employee = db.prepare('SELECT id, status, full_name, email FROM employees WHERE id = ?').get(employeeId);
      if (!employee) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
      if (employee.status === 'terminated') {
        throw new HttpError(400, 'Нельзя создать доступ для уволенного сотрудника', 'EMPLOYEE_TERMINATED');
      }
    }
    const result = createAccountRecord(db, {
      email: loginEmail,
      password: body.password || null,
      role,
      employeeId,
      mustChangePassword: bool(body.mustChangePassword, true)
    });
    audit(db, req, {
      action: 'account.created',
      entity: 'user',
      entityId: result.account.id,
      details: { email: loginEmail, role, employeeId, passwordGenerated: Boolean(result.temporaryPassword) }
    });
    res.status(201).json(result);
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    const account = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!account) throw new HttpError(404, 'Учётная запись не найдена', 'NOT_FOUND');
    const body = bodyObject(req.body);
    const updates = {};
    if (body.isActive !== undefined) {
      const active = bool(body.isActive, true);
      if (!active && id === req.user.id) {
        throw new HttpError(400, 'Нельзя отключить собственную учётную запись', 'SELF_DISABLE');
      }
      if (!active && account.role === 'admin') {
        const activeAdmins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1").get().count;
        if (activeAdmins <= 1) throw new HttpError(400, 'Нельзя отключить последнего администратора', 'LAST_ADMIN');
      }
      updates.is_active = active ? 1 : 0;
      if (active) {
        updates.failed_attempts = 0;
        updates.locked_until = null;
      } else {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      }
    }
    if (body.email !== undefined) {
      const newEmail = email(body.email, 'Email для входа');
      const duplicate = db.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').get(newEmail, id);
      if (duplicate) throw new HttpError(409, 'Этот email уже используется', 'EMAIL_TAKEN');
      updates.email = newEmail;
    }
    if (body.unlock === true) {
      updates.failed_attempts = 0;
      updates.locked_until = null;
    }
    if (!Object.keys(updates).length) {
      res.json({ account: getAccounts(db).find((item) => item.id === id) });
      return;
    }
    updates.updated_at = new Date().toISOString();
    const assignments = Object.keys(updates).map((key) => `${key} = ?`).join(', ');
    db.prepare(`UPDATE users SET ${assignments} WHERE id = ?`).run(...Object.values(updates), id);
    audit(db, req, {
      action: 'account.updated',
      entity: 'user',
      entityId: id,
      details: { keys: Object.keys(updates), email: updates.email || account.email }
    });
    res.json({ account: getAccounts(db).find((item) => item.id === id) });
  });

  router.post('/:id/reset-password', (req, res) => {
    const id = Number(req.params.id);
    const body = bodyObject(req.body || {});
    const result = resetAccountPassword(db, id, body.password || null);
    const emailValue = db.prepare('SELECT email FROM users WHERE id = ?').get(id)?.email;
    audit(db, req, {
      action: 'account.password_reset',
      entity: 'user',
      entityId: id,
      details: { email: emailValue, generated: Boolean(result.temporaryPassword) }
    });
    res.json(result);
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const account = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!account) throw new HttpError(404, 'Учётная запись не найдена', 'NOT_FOUND');
    if (id === req.user.id) throw new HttpError(400, 'Нельзя удалить собственную учётную запись', 'SELF_DELETE');
    if (account.role === 'admin') {
      const admins = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get().count;
      if (admins <= 1) throw new HttpError(400, 'Нельзя удалить последнюю учётную запись администратора', 'LAST_ADMIN');
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    audit(db, req, {
      action: 'account.deleted',
      entity: 'user',
      entityId: id,
      details: { email: account.email, role: account.role }
    });
    res.json({ ok: true });
  });

  return router;
}
