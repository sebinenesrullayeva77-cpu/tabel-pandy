import express from 'express';
import { audit } from '../lib/audit.js';
import { getEmployeeById, generateEmployeeNumber, mapEmployeeRow, recordSalary, salaryHistory } from '../lib/employees.js';
import { createAccountRecord } from '../lib/accounts.js';
import { getEmployeePayrollHistory } from '../lib/payroll-service.js';
import { bodyObject, bool, email, isoDate, numberInRange, oneOf, optionalText, text } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';
import { readSettings } from '../db/index.js';
import { todayISO } from '../lib/dates.js';
import { requireAuth, requireRole } from '../lib/auth.js';

const EMPLOYEE_STATUSES = ['active', 'on_leave', 'terminated'];
const EMPLOYMENT_TYPES = ['full', 'part', 'contract'];

function ensureDepartment(db, departmentId) {
  if (departmentId === null || departmentId === undefined) return null;
  const department = db.prepare('SELECT id FROM departments WHERE id = ?').get(departmentId);
  if (!department) throw new HttpError(400, 'Отдел не найден', 'DEPARTMENT_NOT_FOUND');
  return Number(departmentId);
}

function ensureUniqueEmail(db, emailValue, excludeId = null) {
  if (!emailValue) return;
  const existing = db.prepare('SELECT id FROM employees WHERE email = ? AND id <> ?').get(emailValue, excludeId || -1);
  if (existing) throw new HttpError(409, 'Сотрудник с таким email уже существует', 'EMPLOYEE_EMAIL_TAKEN');
}

function buildListQuery({ search = '', status = 'all', departmentId = null }) {
  const where = [];
  const params = [];
  if (status && status !== 'all') {
    where.push('e.status = ?');
    params.push(status);
  }
  if (departmentId) {
    where.push('e.department_id = ?');
    params.push(departmentId);
  }
  if (search) {
    where.push('(e.full_name LIKE ? OR e.employee_number LIKE ? OR e.position LIKE ? OR e.email LIKE ?)');
    const term = `%${search}%`;
    params.push(term, term, term, term);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

export function createEmployeesRouter(db) {
  const router = express.Router();
  const auth = requireAuth(db);
  router.use(auth);
  router.use(requireRole('admin'));

  const getSettings = () => readSettings(db);

  router.get('/', (req, res) => {
    const settings = getSettings();
    const { where, params } = buildListQuery({
      search: String(req.query.search || '').trim(),
      status: String(req.query.status || 'all'),
      departmentId: req.query.departmentId ? Number(req.query.departmentId) : null
    });
    const rows = db.prepare(
      `SELECT e.*, d.name AS department_name, d.color AS department_color,
              u.id AS user_id, u.email AS account_email, u.is_active AS account_active,
              u.must_change_password AS account_must_change, u.last_login_at AS account_last_login
       FROM employees e
       LEFT JOIN departments d ON d.id = e.department_id
       LEFT JOIN users u ON u.employee_id = e.id AND u.role = 'employee'
       ${where}
       ORDER BY CASE e.status WHEN 'active' THEN 0 WHEN 'on_leave' THEN 1 ELSE 2 END, e.full_name COLLATE NOCASE`
    ).all(...params);
    const employees = rows.map(mapEmployeeRow);
    const all = db.prepare('SELECT status, base_salary, id FROM employees').all();
    const summary = {
      total: all.length,
      active: all.filter((row) => row.status === 'active').length,
      onLeave: all.filter((row) => row.status === 'on_leave').length,
      terminated: all.filter((row) => row.status === 'terminated').length,
      payrollFund: all.filter((row) => row.status !== 'terminated').reduce((sum, row) => sum + Number(row.base_salary), 0),
      withoutAccount: db.prepare(
        "SELECT COUNT(*) AS count FROM employees e LEFT JOIN users u ON u.employee_id = e.id WHERE u.id IS NULL AND e.status <> 'terminated'"
      ).get().count
    };
    res.json({ employees, summary, currency: settings.currency });
  });

  router.get('/:id', (req, res) => {
    const settings = getSettings();
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Некорректный идентификатор', 'INVALID_ID');
    const employee = getEmployeeById(db, id);
    if (!employee) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
    const payroll = getEmployeePayrollHistory(db, id, 12);
    const entries = db.prepare(
      'SELECT * FROM timesheet_entries WHERE employee_id = ? ORDER BY work_date DESC LIMIT 12'
    ).all(id).map((row) => ({
      id: row.id,
      date: row.work_date,
      type: row.entry_type,
      hours: row.hours,
      overtimeHours: row.overtime_hours,
      comment: row.comment
    }));
    const totals = db.prepare(
      `SELECT COALESCE(SUM(hours), 0) AS hours, COALESCE(SUM(overtime_hours), 0) AS overtime,
              COUNT(*) AS entries FROM timesheet_entries WHERE employee_id = ?`
    ).get(id);
    res.json({
      employee,
      salaryHistory: salaryHistory(db, id),
      payrollHistory: payroll,
      recentEntries: entries,
      totals,
      currency: settings.currency
    });
  });

  router.post('/', (req, res) => {
    const settings = getSettings();
    const body = bodyObject(req.body);
    const fullName = text(body.fullName, 'ФИО', { min: 2, max: 150 });
    const employeeNumber = optionalText(body.employeeNumber, 'Табельный номер', 40) || generateEmployeeNumber(db);
    const employeeEmail = email(body.email, 'Email', { required: false });
    const phone = optionalText(body.phone, 'Телефон', 40);
    const position = text(body.position, 'Должность', { required: true, min: 1, max: 150 });
    const departmentId = ensureDepartment(db, body.departmentId ?? null);
    const hireDate = isoDate(body.hireDate, 'Дата приёма');
    const status = body.status ? oneOf(body.status, 'Статус', EMPLOYEE_STATUSES) : 'active';
    const employmentType = body.employmentType ? oneOf(body.employmentType, 'Тип занятости', EMPLOYMENT_TYPES) : 'full';
    const baseSalary = numberInRange(body.baseSalary ?? 0, 'Оклад', 0, 100000000);
    const hourlyRate = numberInRange(body.hourlyRate ?? 0, 'Почасовая ставка', 0, 1000000);
    const requestedPaymentType = body.paymentType
      ? oneOf(body.paymentType, 'Тип оплаты', ['salary', 'hourly'])
      : (hourlyRate > 0 ? 'hourly' : 'salary');
    const effectiveHourlyRate = requestedPaymentType === 'hourly' ? hourlyRate : 0;
    const taxRate = numberInRange(body.taxRate ?? settings.taxRate, 'Ставка НДФЛ', 0, 100);
    const payoutDay = numberInRange(body.payoutDay ?? settings.payoutDay, 'День выплаты', 1, 31, { integer: true });
    const notes = optionalText(body.notes, 'Заметки', 2000);
    const terminationDate = status === 'terminated'
      ? isoDate(body.terminationDate || todayISO(), 'Дата увольнения')
      : isoDate(body.terminationDate, 'Дата увольнения', { required: false });

    if (db.prepare('SELECT id FROM employees WHERE employee_number = ?').get(employeeNumber)) {
      throw new HttpError(409, 'Табельный номер уже используется', 'EMPLOYEE_NUMBER_TAKEN');
    }
    ensureUniqueEmail(db, employeeEmail);

    const createAccount = bool(body.createAccount, false);
    let accountEmail = employeeEmail;
    if (createAccount) {
      accountEmail = email(body.accountEmail || employeeEmail, 'Email для доступа');
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(accountEmail);
      if (existing) throw new HttpError(409, 'Учётная запись с таким email уже существует', 'EMAIL_TAKEN');
    }

    const now = new Date().toISOString();
    const result = db.prepare(
      `INSERT INTO employees
       (employee_number, full_name, email, phone, position, department_id, hire_date, termination_date, status,
         employment_type, base_salary, hourly_rate, currency, tax_rate, payout_day, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      employeeNumber, fullName, employeeEmail, phone, position, departmentId, hireDate, terminationDate, status,
      employmentType, baseSalary, effectiveHourlyRate, settings.currency, taxRate, payoutDay, notes, now, now
    );
    const employeeId = Number(result.lastInsertRowid);
    if (baseSalary > 0 || effectiveHourlyRate > 0) {
      recordSalary(db, employeeId, baseSalary, settings.currency, hireDate, effectiveHourlyRate > 0 ? 'Почасовая ставка' : 'Первичный оклад', req.user.id, effectiveHourlyRate);
    }
    let accountResult = null;
    if (createAccount) {
      try {
        accountResult = createAccountRecord(db, {
          email: accountEmail,
          password: body.accountPassword || null,
          role: 'employee',
          employeeId,
          mustChangePassword: true
        });
      } catch (error) {
        db.prepare('DELETE FROM employees WHERE id = ?').run(employeeId);
        throw error;
      }
      if (!employeeEmail) {
        db.prepare('UPDATE employees SET email = ? WHERE id = ?').run(accountEmail, employeeId);
      }
    }
    const employee = getEmployeeById(db, employeeId);
    audit(db, req, {
      action: 'employee.created',
      entity: 'employee',
      entityId: employeeId,
      details: { fullName, employeeNumber, baseSalary, hourlyRate: effectiveHourlyRate, accountCreated: createAccount }
    });
    res.status(201).json({
      employee,
      temporaryPassword: accountResult?.temporaryPassword || null,
      accountEmail: accountResult?.account.email || null
    });
  });

  router.patch('/:id', (req, res) => {
    const settings = getSettings();
    const id = Number(req.params.id);
    const current = getEmployeeById(db, id);
    if (!current) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
    const body = bodyObject(req.body);
    const updates = {};
    if (body.fullName !== undefined) updates.full_name = text(body.fullName, 'ФИО', { min: 2, max: 150 });
    if (body.employeeNumber !== undefined) {
      const employeeNumber = text(body.employeeNumber, 'Табельный номер', { max: 40 });
      const existing = db.prepare('SELECT id FROM employees WHERE employee_number = ? AND id <> ?').get(employeeNumber, id);
      if (existing) throw new HttpError(409, 'Табельный номер уже используется', 'EMPLOYEE_NUMBER_TAKEN');
      updates.employee_number = employeeNumber;
    }
    if (body.email !== undefined) {
      updates.email = email(body.email, 'Email', { required: false });
      ensureUniqueEmail(db, updates.email, id);
    }
    if (body.phone !== undefined) updates.phone = optionalText(body.phone, 'Телефон', 40);
    if (body.position !== undefined) updates.position = text(body.position, 'Должность', { min: 1, max: 150 });
    if (body.departmentId !== undefined) updates.department_id = ensureDepartment(db, body.departmentId);
    if (body.hireDate !== undefined) updates.hire_date = isoDate(body.hireDate, 'Дата приёма');
    if (body.status !== undefined) {
      updates.status = oneOf(body.status, 'Статус', EMPLOYEE_STATUSES);
      if (updates.status === 'terminated') {
        updates.termination_date = isoDate(body.terminationDate || current.terminationDate || todayISO(), 'Дата увольнения');
      } else {
        updates.termination_date = null;
      }
    } else if (body.terminationDate !== undefined) {
      updates.termination_date = isoDate(body.terminationDate, 'Дата увольнения', { required: false });
    }
    if (body.employmentType !== undefined) updates.employment_type = oneOf(body.employmentType, 'Тип занятости', EMPLOYMENT_TYPES);
    if (body.baseSalary !== undefined) {
      updates.base_salary = numberInRange(body.baseSalary, 'Оклад', 0, 100000000);
    }
    if (body.hourlyRate !== undefined) {
      updates.hourly_rate = numberInRange(body.hourlyRate, 'Почасовая ставка', 0, 1000000);
    }
    if (body.paymentType !== undefined) {
      const requestedPaymentType = oneOf(body.paymentType, 'Тип оплаты', ['salary', 'hourly']);
      updates.hourly_rate = requestedPaymentType === 'hourly'
        ? Number(updates.hourly_rate ?? current.hourlyRate ?? 0)
        : 0;
    }
    if (body.taxRate !== undefined) updates.tax_rate = numberInRange(body.taxRate, 'Ставка НДФЛ', 0, 100);
    if (body.payoutDay !== undefined) updates.payout_day = numberInRange(body.payoutDay, 'День выплаты', 1, 31, { integer: true });
    if (body.notes !== undefined) updates.notes = optionalText(body.notes, 'Заметки', 2000);

    const salaryChanged = updates.base_salary !== undefined && Number(updates.base_salary) !== Number(current.baseSalary);
    const hourlyRateChanged = updates.hourly_rate !== undefined && Number(updates.hourly_rate) !== Number(current.hourlyRate);
    if (Object.keys(updates).length === 0) {
      res.json({ employee: current, salaryChanged: false });
      return;
    }
    updates.updated_at = new Date().toISOString();
    const assignments = Object.keys(updates).map((key) => `${key} = ?`).join(', ');
    db.prepare(`UPDATE employees SET ${assignments} WHERE id = ?`).run(...Object.values(updates), id);
    if (updates.status === 'terminated') {
      const terminatedEmployee = getEmployeeById(db, id);
      if (terminatedEmployee?.account) {
        db.prepare('UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), terminatedEmployee.account.id);
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(terminatedEmployee.account.id);
      }
    }
    if (salaryChanged) {
      const effectiveDate = body.salaryEffectiveDate
        ? isoDate(body.salaryEffectiveDate, 'Дата изменения оклада')
        : todayISO();
      recordSalary(
        db, id, updates.base_salary, current.currency || settings.currency, effectiveDate,
        optionalText(body.salaryReason, 'Причина изменения', 300) || 'Изменение оклада', req.user.id,
        updates.hourly_rate !== undefined ? updates.hourly_rate : current.hourlyRate
      );
    } else if (hourlyRateChanged) {
      const effectiveDate = body.salaryEffectiveDate
        ? isoDate(body.salaryEffectiveDate, 'Дата изменения ставки')
        : todayISO();
      recordSalary(
        db, id, current.baseSalary, current.currency || settings.currency, effectiveDate,
        optionalText(body.salaryReason, 'Причина изменения', 300) || 'Изменение почасовой ставки', req.user.id,
        updates.hourly_rate
      );
    }
    audit(db, req, {
      action: 'employee.updated',
      entity: 'employee',
      entityId: id,
      details: { changes: Object.keys(updates).filter((key) => key !== 'updated_at'), salaryChanged, hourlyRateChanged }
    });
    res.json({ employee: getEmployeeById(db, id), salaryChanged });
  });

  router.post('/:id/terminate', (req, res) => {
    const id = Number(req.params.id);
    const employee = getEmployeeById(db, id);
    if (!employee) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
    const body = bodyObject(req.body || {});
    const terminationDate = isoDate(body.terminationDate || todayISO(), 'Дата увольнения');
    const reason = optionalText(body.reason, 'Причина', 500);
    db.prepare(
      "UPDATE employees SET status = 'terminated', termination_date = ?, updated_at = ? WHERE id = ?"
    ).run(terminationDate, new Date().toISOString(), id);
    let account = null;
    if (employee.account) {
      db.prepare('UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?').run(new Date().toISOString(), employee.account.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(employee.account.id);
      account = { deactivated: true, email: employee.account.email };
    }
    audit(db, req, {
      action: 'employee.terminated',
      entity: 'employee',
      entityId: id,
      details: { terminationDate, reason, accountDeactivated: Boolean(account) }
    });
    res.json({ employee: getEmployeeById(db, id), account });
  });

  router.post('/:id/restore', (req, res) => {
    const id = Number(req.params.id);
    const employee = getEmployeeById(db, id);
    if (!employee) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
    db.prepare(
      "UPDATE employees SET status = 'active', termination_date = NULL, updated_at = ? WHERE id = ?"
    ).run(new Date().toISOString(), id);
    audit(db, req, { action: 'employee.restored', entity: 'employee', entityId: id });
    res.json({ employee: getEmployeeById(db, id) });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const employee = getEmployeeById(db, id);
    if (!employee) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
    const timesheets = db.prepare('SELECT COUNT(*) AS count FROM timesheet_entries WHERE employee_id = ?').get(id).count;
    const payroll = db.prepare('SELECT COUNT(*) AS count FROM payroll_items WHERE employee_id = ?').get(id).count;
    const account = db.prepare('SELECT id FROM users WHERE employee_id = ?').get(id);
    if (timesheets || payroll || account) {
      throw new HttpError(
        409,
        'Сотрудника нельзя удалить: есть табель, расчёты или учётная запись. Используйте увольнение — история сохранится.',
        'EMPLOYEE_HAS_HISTORY'
      );
    }
    db.prepare('DELETE FROM employees WHERE id = ?').run(id);
    audit(db, req, { action: 'employee.deleted', entity: 'employee', entityId: id, details: { fullName: employee.fullName } });
    res.json({ ok: true });
  });

  return router;
}