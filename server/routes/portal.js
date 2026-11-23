import express from 'express';
import { readSettings } from '../db/index.js';
import { getEmployeeById } from '../lib/employees.js';
import { getEmployeePayrollHistory } from '../lib/payroll-service.js';
import {
  buildDayMeta,
  getPeriodLock,
  getTimesheetEntries,
  loadHolidays,
  mapEntry,
  summarizeEntries
} from '../lib/timesheet-service.js';
import {
  currentMonth,
  cutoffForMonth,
  employeeWorkdays,
  monthBounds,
  monthLabel,
  roundHours,
  todayISO,
  formatRuDate
} from '../lib/dates.js';
import { nextPayday } from '../lib/payday.js';
import { month as monthField } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';

function ownEmployee(db, req) {
  const employee = getEmployeeById(db, req.user.employeeId);
  if (!employee) throw new HttpError(404, 'Профиль сотрудника не найден', 'EMPLOYEE_NOT_FOUND');
  return employee;
}

function timesheetForEmployee(db, employee, month, settings) {
  const holidays = loadHolidays(db, month);
  const days = buildDayMeta(month, holidays);
  const entriesMap = getTimesheetEntries(db, month, [employee.id]).get(employee.id) || {};
  const plannedDates = employeeWorkdays(month, employee.hireDate, employee.terminationDate, holidays);
  const totals = summarizeEntries(entriesMap, plannedDates, cutoffForMonth(month));
  const { locked, payrollStatus } = getPeriodLock(db, month);
  return {
    month,
    monthLabel: monthLabel(month),
    days,
    entries: entriesMap,
    totals: {
      ...totals,
      regularHours: roundHours(
        Object.values(entriesMap).filter((entry) => entry.type === 'work').reduce((sum, entry) => sum + entry.hours, 0)
      )
    },
    plannedDays: plannedDates.length,
    plannedHours: roundHours(plannedDates.length * settings.workdayHours),
    workdays: plannedDates.length,
    locked,
    payrollStatus,
    employee: {
      id: employee.id,
      fullName: employee.fullName,
      employeeNumber: employee.employeeNumber,
      position: employee.position,
      departmentName: employee.departmentName,
      departmentColor: employee.departmentColor
    },
    settings: { workdayHours: settings.workdayHours, currency: settings.currency }
  };
}

function approvedPayrollForMonth(db, employeeId, month) {
  const period = db.prepare('SELECT id, period, status, paid_at FROM payroll_periods WHERE period = ?').get(month);
  if (!period) return { status: 'none', item: null, period: null };
  const item = db.prepare(
    'SELECT * FROM payroll_items WHERE period_id = ? AND employee_id = ?'
  ).get(period.id, employeeId);
  if (!item) {
    return {
      status: period.status === 'draft' ? 'processing' : 'missing',
      item: null,
      period: { period: period.period, status: period.status, paidAt: period.paid_at }
    };
  }
  if (period.status === 'draft') {
    return { status: 'processing', item: null, period: { period: period.period, status: period.status, paidAt: null } };
  }
  return {
    status: period.status,
    period: { period: period.period, status: period.status, paidAt: period.paid_at },
    item: {
      id: item.id,
      period: period.period,
      status: period.status,
      paidAt: period.paid_at,
      baseSalary: item.base_salary,
      plannedDays: item.planned_days,
      workedDays: item.worked_days,
      hours: item.hours,
      overtimeHours: item.overtime_hours,
      vacationDays: item.vacation_days,
      sickDays: item.sick_days,
      absentDays: item.absent_days,
      basePay: item.base_pay,
      overtimePay: item.overtime_pay,
      bonus: item.bonus,
      deduction: item.deduction,
      gross: item.gross,
      taxRate: item.tax_rate,
      tax: item.tax,
      net: item.net,
      note: item.note
    }
  };
}

export function createPortalRouter(db) {
  const router = express.Router();

  router.get('/overview', (req, res) => {
    const settings = readSettings(db);
    const month = monthField(req.query.month || currentMonth());
    const employee = ownEmployee(db, req);
    const timesheet = timesheetForEmployee(db, employee, month, settings);
    const payroll = approvedPayrollForMonth(db, employee.id, month);
    const history = getEmployeePayrollHistory(db, employee.id, 12)
      .filter((item) => item.status === 'approved' || item.status === 'paid')
      .slice(0, 6);
    const recentEntries = db.prepare(
      'SELECT * FROM timesheet_entries WHERE employee_id = ? ORDER BY work_date DESC LIMIT 5'
    ).all(employee.id).map(mapEntry);
    const today = todayISO();
    const todayEntry = db.prepare(
      'SELECT * FROM timesheet_entries WHERE employee_id = ? AND work_date = ?'
    ).get(employee.id, today);

    res.json({
      month,
      monthLabel: monthLabel(month),
      today,
      company: {
        name: settings.companyName,
        short: settings.companyShort,
        tagline: settings.companyTagline,
        currency: settings.currency,
        timezone: settings.timezone
      },
      employee: {
        id: employee.id,
        employeeNumber: employee.employeeNumber,
        fullName: employee.fullName,
        position: employee.position,
        departmentName: employee.departmentName,
        departmentColor: employee.departmentColor,
        hireDate: employee.hireDate,
        email: employee.email,
        phone: employee.phone,
        status: employee.status,
        baseSalary: employee.baseSalary,
        taxRate: employee.taxRate,
        payoutDay: settings.payoutDay
      },
      summary: {
        hours: timesheet.totals.hours,
        overtimeHours: timesheet.totals.overtimeHours,
        workedDays: timesheet.totals.workedDays,
        vacationDays: timesheet.totals.vacationDays,
        sickDays: timesheet.totals.sickDays,
        absentDays: timesheet.totals.absentDays,
        businessTripDays: timesheet.totals.businessTripDays,
        missingDays: timesheet.totals.missingDays,
        plannedDays: timesheet.plannedDays,
        plannedHours: timesheet.plannedHours,
        attendancePercent: timesheet.plannedHours > 0
          ? Math.min(100, Math.round((timesheet.totals.hours / timesheet.plannedHours) * 100))
          : 0
      },
      payroll,
      payrollHistory: history,
      recentEntries,
      todayEntry: todayEntry ? mapEntry(todayEntry) : null,
      nextPayday: nextPayday(settings.payoutDay),
      nextPaydayLabel: formatRuDate(nextPayday(settings.payoutDay)),
      locked: timesheet.locked
    });
  });

  router.get('/timesheet', (req, res) => {
    const settings = readSettings(db);
    const month = monthField(req.query.month || currentMonth());
    const employee = ownEmployee(db, req);
    res.json(timesheetForEmployee(db, employee, month, settings));
  });

  router.get('/payroll', (req, res) => {
    const settings = readSettings(db);
    const employee = ownEmployee(db, req);
    const history = getEmployeePayrollHistory(db, employee.id, 36)
      .filter((item) => item.status === 'approved' || item.status === 'paid');
    const totalNet = history.reduce((sum, item) => sum + Number(item.net), 0);
    res.json({
      payrollHistory: history,
      totalNet,
      currency: settings.currency,
      payoutDay: settings.payoutDay,
      nextPayday: nextPayday(settings.payoutDay)
    });
  });

  router.get('/payroll/:month', (req, res) => {
    const month = monthField(req.params.month);
    const settings = readSettings(db);
    const employee = ownEmployee(db, req);
    const payroll = approvedPayrollForMonth(db, employee.id, month);
    if (!payroll.item) {
      throw new HttpError(
        404,
        payroll.status === 'processing'
          ? 'Расчёт за этот месяц ещё не утверждён'
          : 'За этот месяц расчёт отсутствует',
        'PAYROLL_NOT_AVAILABLE'
      );
    }
    res.json({ ...payroll, currency: settings.currency, monthLabel: monthLabel(month), settings: { companyName: settings.companyName } });
  });

  router.get('/profile', (req, res) => {
    const settings = readSettings(db);
    const employee = ownEmployee(db, req);
    const account = db.prepare('SELECT email, last_login_at, password_updated_at, created_at FROM users WHERE id = ?').get(req.user.id);
    const sessions = db.prepare(
      'SELECT id, ip, user_agent, created_at, last_seen_at FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC'
    ).all(req.user.id).map((row) => ({
      id: row.id,
      ip: row.ip,
      userAgent: row.user_agent,
      createdAt: row.created_at,
      lastSeenAt: row.last_seen_at,
      current: row.id === req.auth.session.id
    }));
    res.json({
      employee: {
        id: employee.id,
        employeeNumber: employee.employeeNumber,
        fullName: employee.fullName,
        position: employee.position,
        departmentName: employee.departmentName,
        departmentColor: employee.departmentColor,
        hireDate: employee.hireDate,
        email: employee.email,
        phone: employee.phone,
        status: employee.status,
        employmentType: employee.employmentType,
        baseSalary: employee.baseSalary,
        taxRate: employee.taxRate
      },
      account: {
        email: account.email,
        lastLoginAt: account.last_login_at,
        passwordUpdatedAt: account.password_updated_at,
        createdAt: account.created_at
      },
      sessions,
      company: { name: settings.companyName, currency: settings.currency },
      settings: { payoutDay: settings.payoutDay }
    });
  });

  return router;
}
