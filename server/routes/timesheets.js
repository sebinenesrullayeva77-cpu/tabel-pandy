import express from 'express';
import { audit } from '../lib/audit.js';
import { readSettings } from '../db/index.js';
import {
  buildDayMeta,
  dateAllowedForEmployee,
  fillMonth,
  getPeriodLock,
  getTimesheetData,
  mapEntry
} from '../lib/timesheet-service.js';
import { hoursBetween, isValidTime, monthBounds, roundHours } from '../lib/dates.js';
import { bodyObject, bool, isoDate, month as monthField, numberInRange, oneOf, optionalText } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';

const ENTRY_TYPES = ['work', 'vacation', 'sick', 'dayoff', 'holiday', 'absent', 'business_trip'];

function ensureEditable(db, month) {
  const lock = getPeriodLock(db, month);
  if (lock.locked) {
    throw new HttpError(409, 'Табель закрыт: период зарплаты утверждён. Верните расчёт в черновик, чтобы изменить табель.', 'TIMESHEET_LOCKED');
  }
}

export function createTimesheetsRouter(db) {
  const router = express.Router();
  const getSettings = () => readSettings(db);

  router.get('/', (req, res) => {
    const settings = getSettings();
    const month = monthField(req.query.month || new Date().toISOString().slice(0, 7));
    const data = getTimesheetData(db, month, {
      departmentId: req.query.departmentId ? Number(req.query.departmentId) : null,
      search: String(req.query.search || '').trim(),
      workdayHours: settings.workdayHours,
      currency: settings.currency
    });
    const summary = data.employees.reduce(
      (acc, employee) => {
        acc.hours += employee.totals.hours;
        acc.overtimeHours += employee.totals.overtimeHours;
        acc.missingDays += employee.totals.missingDays;
        acc.vacationDays += employee.totals.vacationDays;
        acc.sickDays += employee.totals.sickDays;
        acc.absentDays += employee.totals.absentDays;
        return acc;
      },
      { hours: 0, overtimeHours: 0, missingDays: 0, vacationDays: 0, sickDays: 0, absentDays: 0 }
    );
    res.json({ ...data, summary });
  });

  router.put('/entry', (req, res) => {
    const body = bodyObject(req.body);
    const employeeId = numberInRange(body.employeeId, 'Сотрудник', 1, 99999999, { integer: true });
    const date = isoDate(body.date, 'Дата');
    const month = date.slice(0, 7);
    ensureEditable(db, month);
    const employee = db.prepare('SELECT * FROM employees WHERE id = ?').get(employeeId);
    if (!employee) throw new HttpError(404, 'Сотрудник не найден', 'NOT_FOUND');
    if (!dateAllowedForEmployee(date, {
      hireDate: employee.hire_date,
      terminationDate: employee.termination_date
    })) {
      throw new HttpError(400, 'Дата находится вне периода работы сотрудника', 'OUTSIDE_EMPLOYMENT');
    }

    const entryType = oneOf(body.type || 'work', 'Тип записи', ENTRY_TYPES);
    const startTime = body.startTime ? String(body.startTime) : null;
    const endTime = body.endTime ? String(body.endTime) : null;
    if (startTime && !isValidTime(startTime)) throw new HttpError(400, 'Время начала указано неверно', 'INVALID_TIME');
    if (endTime && !isValidTime(endTime)) throw new HttpError(400, 'Время окончания указано неверно', 'INVALID_TIME');
    let hours = 0;
    let overtimeHours = 0;
    if (entryType === 'work') {
      const calculated = startTime && endTime ? hoursBetween(startTime, endTime) : null;
      if (startTime && endTime && calculated === null) {
        throw new HttpError(400, 'Время окончания должно быть позже времени начала', 'INVALID_TIME_RANGE');
      }
      hours = body.hours !== undefined && body.hours !== ''
        ? numberInRange(body.hours, 'Часы', 0, 24)
        : (calculated ?? 0);
      overtimeHours = numberInRange(body.overtimeHours ?? 0, 'Переработка', 0, 24);
      if (roundHours(hours + overtimeHours) > 24) {
        throw new HttpError(400, 'Сумма рабочих часов и переработки не может превышать 24', 'INVALID_HOURS');
      }
    }
    const comment = optionalText(body.comment, 'Комментарий', 500);
    const existing = db.prepare('SELECT * FROM timesheet_entries WHERE employee_id = ? AND work_date = ?').get(employeeId, date);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO timesheet_entries
       (employee_id, work_date, entry_type, hours, overtime_hours, start_time, end_time, comment, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_id, work_date) DO UPDATE SET
         entry_type = excluded.entry_type, hours = excluded.hours, overtime_hours = excluded.overtime_hours,
         start_time = excluded.start_time, end_time = excluded.end_time, comment = excluded.comment, updated_at = excluded.updated_at`
    ).run(
      employeeId, date, entryType, roundHours(hours), roundHours(overtimeHours),
      entryType === 'work' ? startTime : null, entryType === 'work' ? endTime : null,
      comment, req.user.id, existing?.created_at || now, now
    );
    const saved = db.prepare('SELECT * FROM timesheet_entries WHERE employee_id = ? AND work_date = ?').get(employeeId, date);
    audit(db, req, {
      action: existing ? 'timesheet.updated' : 'timesheet.created',
      entity: 'timesheet_entry',
      entityId: saved.id,
      details: {
        employeeId,
        date,
        before: existing ? { type: existing.entry_type, hours: existing.hours, overtime: existing.overtime_hours } : null,
        after: { type: entryType, hours, overtime: overtimeHours }
      }
    });
    res.json({
      entry: mapEntry(saved),
      employeeId,
      date,
      month,
      warning: entryType === 'work' && (startTime && endTime && Math.abs((hoursBetween(startTime, endTime) || 0) - hours) > 0.01)
        ? 'Часы вручную отличаются от интервала времени'
        : null
    });
  });

  router.delete('/entry/:id', (req, res) => {
    const id = Number(req.params.id);
    const entry = db.prepare('SELECT * FROM timesheet_entries WHERE id = ?').get(id);
    if (!entry) throw new HttpError(404, 'Запись табеля не найдена', 'NOT_FOUND');
    ensureEditable(db, entry.work_date.slice(0, 7));
    db.prepare('DELETE FROM timesheet_entries WHERE id = ?').run(id);
    audit(db, req, {
      action: 'timesheet.deleted',
      entity: 'timesheet_entry',
      entityId: id,
      details: { employeeId: entry.employee_id, date: entry.work_date, type: entry.entry_type, hours: entry.hours }
    });
    res.json({ ok: true });
  });

  router.post('/bulk-fill', (req, res) => {
    const settings = getSettings();
    const body = bodyObject(req.body);
    const month = monthField(body.month);
    ensureEditable(db, month);
    const hours = numberInRange(body.hours ?? settings.workdayHours, 'Часы', 0, 24);
    let employeeIds = [];
    if (Array.isArray(body.employeeIds)) {
      employeeIds = body.employeeIds.map((id) => numberInRange(id, 'Сотрудник', 1, 99999999, { integer: true }));
    }
    if (employeeIds.length > 500) throw new HttpError(400, 'Слишком много сотрудников в одном запросе', 'TOO_MANY');
    const includeFuture = bool(body.includeFuture, false);
    const result = fillMonth(db, month, {
      employeeIds,
      hours,
      skipExisting: bool(body.skipExisting, true),
      userId: req.user.id,
      includeFuture
    });
    audit(db, req, {
      action: 'timesheet.bulk_filled',
      entity: 'timesheet',
      entityId: month,
      details: { month, employees: result.employees, created: result.created, updated: result.updated, hours, includeFuture }
    });
    res.json({
      ...result,
      month,
      message: `Заполнено: ${result.created} новых дней${result.updated ? `, обновлено ${result.updated}` : ''}.`
    });
  });

  router.get('/entry-types', (req, res) => {
    res.json({
      types: [
        { id: 'work', label: 'Рабочий день', short: 'Я', color: 'green' },
        { id: 'vacation', label: 'Отпуск', short: 'О', color: 'blue' },
        { id: 'sick', label: 'Больничный', short: 'Б', color: 'amber' },
        { id: 'business_trip', label: 'Командировка', short: 'К', color: 'purple' },
        { id: 'dayoff', label: 'Выходной', short: 'В', color: 'gray' },
        { id: 'holiday', label: 'Праздник', short: 'П', color: 'gray' },
        { id: 'absent', label: 'Прогул', short: 'Н', color: 'red' }
      ]
    });
  });

  return router;
}
