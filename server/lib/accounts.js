import { hashPassword } from './auth.js';
import { generatePassword, validatePassword } from './validate.js';
import { HttpError } from './errors.js';

export function mapAccount(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    employeeId: row.employee_id,
    isActive: Boolean(row.is_active),
    mustChangePassword: Boolean(row.must_change_password),
    failedAttempts: row.failed_attempts,
    lockedUntil: row.locked_until,
    lastLoginAt: row.last_login_at,
    passwordUpdatedAt: row.password_updated_at,
    createdAt: row.created_at,
    employeeNumber: row.employee_number,
    fullName: row.full_name,
    position: row.position,
    departmentName: row.department_name
  };
}

export function getAccounts(db) {
  return db.prepare(
    `SELECT u.*, e.employee_number, e.full_name, e.position, d.name AS department_name
     FROM users u
     LEFT JOIN employees e ON e.id = u.employee_id
     LEFT JOIN departments d ON d.id = e.department_id
     ORDER BY u.role = 'admin' DESC, e.full_name COLLATE NOCASE, u.email`
  ).all().map(mapAccount);
}

export function createAccountRecord(db, {
  email, password = null, role = 'employee', employeeId = null, mustChangePassword = true
}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) throw new HttpError(400, 'Email для доступа обязателен', 'VALIDATION_ERROR');
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) throw new HttpError(409, 'Учётная запись с таким email уже существует', 'EMAIL_TAKEN');
  if (employeeId) {
    const linked = db.prepare('SELECT id, email FROM users WHERE employee_id = ?').get(employeeId);
    if (linked) throw new HttpError(409, 'У этого сотрудника уже есть учётная запись', 'ACCOUNT_EXISTS');
  }
  let temporaryPassword = null;
  let finalPassword = password;
  if (!finalPassword) {
    finalPassword = generatePassword();
    temporaryPassword = finalPassword;
    mustChangePassword = true;
  } else {
    validatePassword(finalPassword);
  }
  const now = new Date().toISOString();
  const result = db.prepare(
    `INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
  ).run(normalizedEmail, hashPassword(finalPassword), role, employeeId, mustChangePassword ? 1 : 0, now, now);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
  return { account: mapAccount(user), temporaryPassword };
}

export function resetAccountPassword(db, userId, password = null) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new HttpError(404, 'Учётная запись не найдена', 'NOT_FOUND');
  let temporaryPassword = null;
  let finalPassword = password;
  if (!finalPassword) {
    finalPassword = generatePassword();
    temporaryPassword = finalPassword;
  } else {
    validatePassword(finalPassword);
  }
  db.prepare(
    `UPDATE users SET password_hash = ?, must_change_password = 1, failed_attempts = 0, locked_until = NULL,
      password_updated_at = ?, updated_at = ? WHERE id = ?`
  ).run(hashPassword(finalPassword), new Date().toISOString(), new Date().toISOString(), userId);
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  return { temporaryPassword, account: mapAccount(db.prepare('SELECT * FROM users WHERE id = ?').get(userId)) };
}
