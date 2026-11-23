import { config } from '../config.js';
import { hashPassword, verifyPassword } from './auth.js';
import { info, warn, error } from './logger.js';

function findAdmin(db) {
  return db.prepare(
    "SELECT id, email, role FROM users WHERE role = 'admin' ORDER BY id LIMIT 1"
  ).get() || null;
}

function findUserByEmail(db, email) {
  return db.prepare('SELECT id, email, role FROM users WHERE email = ?').get(email) || null;
}

function insertAdmin(db, email) {
  const password = String(config.seedAdminPassword || '');
  if (!password) throw new Error('ADMIN_PASSWORD is not configured');

  const passwordHash = hashPassword(password);
  if (!verifyPassword(password, passwordHash)) {
    throw new Error('Failed to hash the administrator password');
  }

  const now = new Date().toISOString();
  const result = db.prepare(
    `INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at, updated_at)
     VALUES (?, ?, 'admin', NULL, 1, 1, ?, ?)`
  ).run(email, passwordHash, now, now);
  return Number(result.lastInsertRowid);
}

/**
 * Ensures the system administrator account exists.
 *
 * - Creates the admin when no admin account exists yet.
 * - Never changes the password of an existing admin.
 * - Never creates a second admin if one already exists under another email.
 * - Does not touch employees, timesheets, payroll or demo data.
 */
export function ensureAdminAccount(db) {
  const email = config.seedAdminEmail;
  const userWithConfiguredEmail = findUserByEmail(db, email);

  if (userWithConfiguredEmail) {
    if (userWithConfiguredEmail.role === 'admin') {
      info('admin_account_exists', { email });
      return {
        created: false,
        status: 'exists',
        adminId: userWithConfiguredEmail.id,
        adminEmail: email,
        reason: 'administrator already exists'
      };
    }

    const otherAdmin = findAdmin(db);
    if (otherAdmin) {
      warn('admin_account_exists_other_email', {
        configuredEmail: email,
        adminEmail: otherAdmin.email
      });
      return {
        created: false,
        status: 'exists_other_email',
        adminId: otherAdmin.id,
        adminEmail: otherAdmin.email,
        reason: 'administrator already exists with another email'
      };
    }

    error('admin_account_email_conflict', { email });
    throw new Error(
      `ADMIN_EMAIL ${email} is already used by a non-admin account; refusing to create a duplicate account`
    );
  }

  const existingAdmin = findAdmin(db);
  if (existingAdmin) {
    info('admin_account_exists', { configuredEmail: email, adminEmail: existingAdmin.email });
    return {
      created: false,
      status: 'exists_other_email',
      adminId: existingAdmin.id,
      adminEmail: existingAdmin.email,
      reason: 'administrator already exists with another email'
    };
  }

  try {
    const adminId = insertAdmin(db, email);
    info('admin_account_created', { email });
    return {
      created: true,
      status: 'created',
      adminId,
      adminEmail: email,
      reason: 'administrator created'
    };
  } catch (err) {
    // A concurrent process may have created the same account between our checks.
    if (/UNIQUE constraint failed: users\.email/i.test(String(err.message))) {
      const racedAdmin = findUserByEmail(db, email);
      if (racedAdmin?.role === 'admin') {
        info('admin_account_exists', { email });
        return {
          created: false,
          status: 'exists',
          adminId: racedAdmin.id,
          adminEmail: email,
          reason: 'administrator already exists'
        };
      }
    }
    error('admin_account_create_failed', { email, message: err.message });
    throw err;
  }
}

/**
 * Explicit administrator password reset used by the operational CLI only.
 * It is never called during normal application startup.
 *
 * Sets must_change_password = 1 so the temporary password must be changed after login.
 * Does not delete employees, timesheets, payroll or other business data.
 */
export function resetAdminPassword(db, { createIfMissing = false } = {}) {
  const email = config.seedAdminEmail;
  const existingForEmail = findUserByEmail(db, email);

  if (existingForEmail && existingForEmail.role !== 'admin') {
    error('admin_password_reset_conflict', { email, reason: 'non_admin_account' });
    return {
      ok: false,
      status: 'conflict',
      adminEmail: email,
      reason: `ADMIN_EMAIL ${email} belongs to a non-admin account`
    };
  }

  if (!existingForEmail) {
    const otherAdmin = findAdmin(db);
    if (otherAdmin) {
      warn('admin_password_reset_skipped', {
        configuredEmail: email,
        adminEmail: otherAdmin.email
      });
      return {
        ok: false,
        status: 'conflict',
        adminEmail: otherAdmin.email,
        reason: 'an administrator already exists with another email'
      };
    }

    if (!createIfMissing) {
      info('admin_password_reset_not_found', { email });
      return {
        ok: false,
        status: 'not_found',
        adminEmail: email,
        reason: 'administrator account not found (use --create for initial setup)'
      };
    }

    try {
      const adminId = insertAdmin(db, email);
      info('admin_password_reset_created', { email });
      return {
        ok: true,
        status: 'created',
        adminId,
        adminEmail: email,
        reason: 'administrator created with a temporary password'
      };
    } catch (err) {
      error('admin_password_reset_failed', { email, message: err.message });
      return {
        ok: false,
        status: 'error',
        adminEmail: email,
        reason: err.message
      };
    }
  }

  const password = String(config.seedAdminPassword || '');
  if (!password) {
    error('admin_password_reset_failed', { email, reason: 'password_not_configured' });
    return {
      ok: false,
      status: 'error',
      adminEmail: email,
      reason: 'ADMIN_PASSWORD is not configured'
    };
  }

  const passwordHash = hashPassword(password);
  if (!verifyPassword(password, passwordHash)) {
    error('admin_password_reset_failed', { email, reason: 'hash_verification_failed' });
    return {
      ok: false,
      status: 'error',
      adminEmail: email,
      reason: 'failed to hash the administrator password'
    };
  }

  const now = new Date().toISOString();
  const result = db.prepare(
    `UPDATE users
        SET password_hash = ?,
            must_change_password = 1,
            password_updated_at = ?,
            updated_at = ?,
            failed_attempts = 0,
            locked_until = NULL
      WHERE id = ? AND role = 'admin'`
  ).run(passwordHash, now, now, existingForEmail.id);

  if (result.changes !== 1) {
    error('admin_password_reset_failed', { email, reason: 'admin_not_updated' });
    return {
      ok: false,
      status: 'error',
      adminEmail: email,
      reason: 'administrator account was not updated'
    };
  }

  info('admin_password_reset', { email });
  return {
    ok: true,
    status: 'reset',
    adminId: existingForEmail.id,
    adminEmail: email,
    reason: 'administrator password reset'
  };
}
