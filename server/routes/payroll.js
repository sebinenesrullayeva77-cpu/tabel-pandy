import express from 'express';
import { audit } from '../lib/audit.js';
import { readSettings } from '../db/index.js';
import { generatePayroll, getPayroll, setPayrollStatus, updatePayrollItem } from '../lib/payroll-service.js';
import { bodyObject, bool, month as monthField, numberInRange, oneOf, optionalText } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';

export function createPayrollRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const month = monthField(req.query.month || new Date().toISOString().slice(0, 7));
    const settings = readSettings(db);
    res.json(getPayroll(db, month, settings));
  });

  router.get('/periods', (req, res) => {
    const periods = db.prepare(
      `SELECT pp.*, COUNT(pi.id) AS employees,
              COALESCE(SUM(pi.gross), 0) AS gross, COALESCE(SUM(pi.net), 0) AS net,
              COALESCE(SUM(pi.tax), 0) AS tax
       FROM payroll_periods pp
       LEFT JOIN payroll_items pi ON pi.period_id = pp.id
       GROUP BY pp.id ORDER BY pp.period DESC`
    ).all().map((row) => ({
      id: row.id,
      period: row.period,
      status: row.status,
      notes: row.notes,
      employees: row.employees,
      gross: row.gross,
      net: row.net,
      tax: row.tax,
      createdAt: row.created_at,
      approvedAt: row.approved_at,
      paidAt: row.paid_at,
      updatedAt: row.updated_at
    }));
    res.json({ periods });
  });

  router.post('/generate', (req, res) => {
    const body = bodyObject(req.body || {});
    const month = monthField(body.month);
    const settings = readSettings(db);
    const result = generatePayroll(db, month, settings, {
      userId: req.user.id,
      autoFillMissing: bool(body.autoFillMissing, true),
      notes: optionalText(body.notes, 'Комментарий', 1000)
    });
    audit(db, req, {
      action: 'payroll.generated',
      entity: 'payroll_period',
      entityId: result.period?.id,
      details: {
        month,
        employees: result.totals.employees,
        gross: result.totals.gross,
        net: result.totals.net,
        autoFillMissing: bool(body.autoFillMissing, true)
      }
    });
    res.json(result);
  });

  router.patch('/items/:id', (req, res) => {
    const body = bodyObject(req.body);
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Некорректная строка расчёта', 'INVALID_ID');
    const settings = readSettings(db);
    const bonus = body.bonus === undefined ? undefined : numberInRange(body.bonus, 'Премия', 0, 100000000);
    const deduction = body.deduction === undefined ? undefined : numberInRange(body.deduction, 'Удержание', 0, 100000000);
    const note = body.note === undefined ? undefined : optionalText(body.note, 'Комментарий', 500);
    const result = updatePayrollItem(db, id, { bonus, deduction, note }, settings);
    audit(db, req, {
      action: 'payroll.item_updated',
      entity: 'payroll_item',
      entityId: id,
      details: { employeeId: result.item.employeeId, bonus: result.item.bonus, deduction: result.item.deduction }
    });
    res.json(result);
  });

  router.post('/status', (req, res) => {
    const body = bodyObject(req.body);
    const month = monthField(body.month);
    const status = oneOf(body.status, 'Статус', ['draft', 'approved', 'paid']);
    const settings = readSettings(db);
    const period = setPayrollStatus(db, month, status, { userId: req.user.id });
    audit(db, req, {
      action: `payroll.${status}`,
      entity: 'payroll_period',
      entityId: period.id,
      details: { month, status }
    });
    res.json(getPayroll(db, month, settings));
  });

  return router;
}
