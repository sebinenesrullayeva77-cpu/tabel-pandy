import express from 'express';
import { audit } from '../lib/audit.js';
import { bodyObject, numberInRange, optionalText, text } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';

function color(value) {
  const result = text(value, 'Цвет', { max: 7 });
  if (!/^#[0-9a-fA-F]{6}$/.test(result)) {
    throw new HttpError(400, 'Цвет должен быть в формате #RRGGBB', 'VALIDATION_ERROR');
  }
  return result.toUpperCase();
}

export function createDepartmentsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const departments = db.prepare(
      `SELECT d.*, e.full_name AS head_name,
        (SELECT COUNT(*) FROM employees x WHERE x.department_id = d.id AND x.status <> 'terminated') AS employee_count,
        (SELECT COALESCE(SUM(x.base_salary), 0) FROM employees x WHERE x.department_id = d.id AND x.status <> 'terminated') AS payroll_fund
       FROM departments d
       LEFT JOIN employees e ON e.id = d.head_employee_id
       ORDER BY d.name COLLATE NOCASE`
    ).all().map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      headEmployeeId: row.head_employee_id,
      headName: row.head_name,
      employeeCount: row.employee_count,
      payrollFund: row.payroll_fund,
      createdAt: row.created_at
    }));
    res.json({ departments });
  });

  router.post('/', (req, res) => {
    const body = bodyObject(req.body);
    const name = text(body.name, 'Название отдела', { min: 2, max: 100 });
    const departmentColor = color(body.color || '#2F7D5B');
    const headEmployeeId = body.headEmployeeId ? numberInRange(body.headEmployeeId, 'Руководитель', 1, 99999999, { integer: true }) : null;
    if (db.prepare('SELECT id FROM departments WHERE name = ?').get(name)) {
      throw new HttpError(409, 'Отдел с таким названием уже существует', 'DEPARTMENT_EXISTS');
    }
    if (headEmployeeId && !db.prepare('SELECT id FROM employees WHERE id = ?').get(headEmployeeId)) {
      throw new HttpError(400, 'Сотрудник не найден', 'NOT_FOUND');
    }
    const result = db.prepare(
      'INSERT INTO departments (name, color, head_employee_id, created_at) VALUES (?, ?, ?, ?)'
    ).run(name, departmentColor, headEmployeeId, new Date().toISOString());
    const id = Number(result.lastInsertRowid);
    audit(db, req, { action: 'department.created', entity: 'department', entityId: id, details: { name } });
    res.status(201).json({
      department: { id, name, color: departmentColor, headEmployeeId, employeeCount: 0, payrollFund: 0 }
    });
  });

  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    const current = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    if (!current) throw new HttpError(404, 'Отдел не найден', 'NOT_FOUND');
    const body = bodyObject(req.body);
    const updates = {};
    if (body.name !== undefined) {
      const name = text(body.name, 'Название отдела', { min: 2, max: 100 });
      const duplicate = db.prepare('SELECT id FROM departments WHERE name = ? AND id <> ?').get(name, id);
      if (duplicate) throw new HttpError(409, 'Отдел с таким названием уже существует', 'DEPARTMENT_EXISTS');
      updates.name = name;
    }
    if (body.color !== undefined) updates.color = color(body.color);
    if (body.headEmployeeId !== undefined) {
      if (body.headEmployeeId === null || body.headEmployeeId === '') {
        updates.head_employee_id = null;
      } else {
        const headId = numberInRange(body.headEmployeeId, 'Руководитель', 1, 99999999, { integer: true });
        if (!db.prepare('SELECT id FROM employees WHERE id = ?').get(headId)) {
          throw new HttpError(400, 'Сотрудник не найден', 'NOT_FOUND');
        }
        updates.head_employee_id = headId;
      }
    }
    if (!Object.keys(updates).length) {
      res.json({ department: current });
      return;
    }
    const assignments = Object.keys(updates).map((key) => `${key} = ?`).join(', ');
    db.prepare(`UPDATE departments SET ${assignments} WHERE id = ?`).run(...Object.values(updates), id);
    audit(db, req, { action: 'department.updated', entity: 'department', entityId: id, details: { keys: Object.keys(updates) } });
    res.json({ department: db.prepare('SELECT * FROM departments WHERE id = ?').get(id) });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const current = db.prepare('SELECT * FROM departments WHERE id = ?').get(id);
    if (!current) throw new HttpError(404, 'Отдел не найден', 'NOT_FOUND');
    const employees = db.prepare('SELECT COUNT(*) AS count FROM employees WHERE department_id = ?').get(id).count;
    if (employees) {
      throw new HttpError(409, 'Нельзя удалить отдел, пока в нём есть сотрудники. Переведите их в другой отдел.', 'DEPARTMENT_NOT_EMPTY');
    }
    db.prepare('DELETE FROM departments WHERE id = ?').run(id);
    audit(db, req, { action: 'department.deleted', entity: 'department', entityId: id, details: { name: current.name } });
    res.json({ ok: true });
  });

  return router;
}
