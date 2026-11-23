import express from 'express';
import { readSettings } from '../db/index.js';
import { getTimesheetData } from '../lib/timesheet-service.js';
import { getPayroll } from '../lib/payroll-service.js';
import {
  addMonths,
  currentMonth,
  monthBounds,
  monthLabel,
  eachDate,
  todayISO,
  weekdayShort
} from '../lib/dates.js';
import { month as monthField } from '../lib/validate.js';
import { nextPayday } from '../lib/payday.js';

function parseDetails(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function createDashboardRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const settings = readSettings(db);
    const month = monthField(req.query.month || currentMonth());
    const { start, end } = monthBounds(month);
    const today = todayISO();

    const employees = db.prepare('SELECT id, status, hire_date, termination_date, base_salary, department_id FROM employees').all();
    const activeEmployees = employees.filter((employee) => employee.status !== 'terminated');
    const staffActive = employees.filter((employee) => employee.status === 'active').length;
    const newHires = employees.filter((employee) => employee.hire_date >= start && employee.hire_date <= end).length;
    const terminated = employees.filter(
      (employee) => employee.termination_date && employee.termination_date >= start && employee.termination_date <= end
    ).length;

    const timeAgg = db.prepare(
      `SELECT COALESCE(SUM(hours), 0) AS hours, COALESCE(SUM(overtime_hours), 0) AS overtime,
              COUNT(DISTINCT employee_id) AS active_people
       FROM timesheet_entries WHERE work_date >= ? AND work_date <= ? AND entry_type = 'work'`
    ).get(start, end);
    const prevMonth = addMonths(month, -1);
    const prevBounds = monthBounds(prevMonth);
    const prevTime = db.prepare(
      `SELECT COALESCE(SUM(hours), 0) AS hours, COALESCE(SUM(overtime_hours), 0) AS overtime
       FROM timesheet_entries WHERE work_date >= ? AND work_date <= ? AND entry_type = 'work'`
    ).get(prevBounds.start, prevBounds.end);
    const absenceRows = db.prepare(
      `SELECT entry_type, COUNT(*) AS count FROM timesheet_entries
       WHERE work_date >= ? AND work_date <= ? AND entry_type IN ('vacation','sick','absent','business_trip')
       GROUP BY entry_type`
    ).all(start, end);
    const absences = Object.fromEntries(absenceRows.map((row) => [row.entry_type, row.count]));

    const timesheet = getTimesheetData(db, month, {
      workdayHours: settings.workdayHours,
      currency: settings.currency
    });
    const payroll = getPayroll(db, month, settings);
    const paidTotal = payroll.period?.status === 'paid' ? payroll.totals.net : 0;
    const outstandingTotal = payroll.period?.status === 'paid' ? 0 : payroll.totals.net;
    const outstandingEmployees = payroll.period?.status === 'paid' ? 0 : payroll.totals.employees;
    const prevPayroll = db.prepare(
      `SELECT
        (SELECT pp.status FROM payroll_periods pp WHERE pp.period = ?) AS status,
        (SELECT COALESCE(SUM(pi.gross), 0) FROM payroll_items pi JOIN payroll_periods pp ON pp.id = pi.period_id WHERE pp.period = ?) AS gross,
        (SELECT COALESCE(SUM(pi.net), 0) FROM payroll_items pi JOIN payroll_periods pp ON pp.id = pi.period_id WHERE pp.period = ?) AS net,
        (SELECT COALESCE(SUM(pi.net), 0) FROM payroll_items pi JOIN payroll_periods pp ON pp.id = pi.period_id WHERE pp.period = ? AND pp.status = 'paid') AS paid`
    ).get(prevMonth, prevMonth, prevMonth, prevMonth);
    const trendMonths = Array.from({ length: 6 }, (_, index) => addMonths(month, index - 5));
    const trendRows = db.prepare(
      `SELECT pp.period, pp.status,
              (SELECT COALESCE(SUM(pi.gross), 0) FROM payroll_items pi WHERE pi.period_id = pp.id) AS gross,
              (SELECT COALESCE(SUM(pi.net), 0) FROM payroll_items pi WHERE pi.period_id = pp.id) AS net
       FROM payroll_periods pp
       WHERE pp.period >= ? AND pp.period <= ?
       ORDER BY pp.period`
    ).all(trendMonths[0], month);
    const trendMap = new Map(trendRows.map((row) => [row.period, row]));
    const payrollTrend = trendMonths.map((trendMonth) => {
      const row = trendMap.get(trendMonth);
      const isCurrent = trendMonth === month;
      const gross = isCurrent && !row ? payroll.totals.gross : (row?.gross || 0);
      const net = isCurrent && !row ? payroll.totals.net : (row?.net || 0);
      const paid = isCurrent && payroll.period?.status === 'paid' ? (payroll.totals.net || 0) : (row?.status === 'paid' ? (row.net || 0) : 0);
      return {
        month: trendMonth,
        label: monthLabel(trendMonth, { short: true }),
        status: row?.status || (isCurrent ? 'preview' : null),
        gross,
        net,
        paid
      };
    });
    const days = eachDate(start, end);
    const hoursByDayRows = db.prepare(
      `SELECT work_date, COALESCE(SUM(hours), 0) AS hours, COALESCE(SUM(overtime_hours), 0) AS overtime
       FROM timesheet_entries WHERE work_date >= ? AND work_date <= ? AND entry_type = 'work'
       GROUP BY work_date`
    ).all(start, end);
    const hoursMap = new Map(hoursByDayRows.map((row) => [row.work_date, row]));
    const hoursByDay = days.map((date) => ({
      date,
      day: Number(date.slice(8, 10)),
      weekday: weekdayShort(date),
      hours: hoursMap.get(date)?.hours || 0,
      overtime: hoursMap.get(date)?.overtime || 0,
      isFuture: date > today
    }));

    const departments = db.prepare(
      `SELECT d.id, d.name, d.color, COUNT(e.id) AS employees, COALESCE(SUM(e.base_salary), 0) AS payroll_fund
       FROM departments d
       LEFT JOIN employees e ON e.department_id = d.id AND e.status <> 'terminated'
       GROUP BY d.id ORDER BY employees DESC, d.name`
    ).all().map((row) => ({
      id: row.id,
      name: row.name,
      color: row.color,
      employees: row.employees,
      payrollFund: row.payroll_fund
    }));

    const topOvertime = db.prepare(
      `SELECT e.id, e.full_name, e.position, d.name AS department_name,
              COALESCE(SUM(te.overtime_hours), 0) AS overtime
       FROM timesheet_entries te
       JOIN employees e ON e.id = te.employee_id
       LEFT JOIN departments d ON d.id = e.department_id
       WHERE te.work_date >= ? AND te.work_date <= ? AND te.overtime_hours > 0
       GROUP BY e.id ORDER BY overtime DESC LIMIT 5`
    ).all(start, end).map((row) => ({
      employeeId: row.id,
      fullName: row.full_name,
      position: row.position,
      departmentName: row.department_name,
      overtime: row.overtime
    }));

    const todayAbsences = db.prepare(
      `SELECT e.id, e.full_name, te.entry_type, te.comment
       FROM timesheet_entries te JOIN employees e ON e.id = te.employee_id
       WHERE te.work_date = ? AND te.entry_type IN ('vacation','sick','absent','business_trip')
       ORDER BY e.full_name`
    ).all(today).map((row) => ({
      employeeId: row.id,
      fullName: row.full_name,
      type: row.entry_type,
      comment: row.comment
    }));

    const recentActivity = db.prepare(
      'SELECT id, actor_name, action, entity, entity_id, details, created_at FROM audit_log ORDER BY id DESC LIMIT 8'
    ).all().map((row) => {
      return {
        id: row.id,
        actorName: row.actor_name,
        action: row.action,
        entity: row.entity,
        entityId: row.entity_id,
        details: parseDetails(row.details),
        createdAt: row.created_at
      };
    });

    const recentEmployees = db.prepare(
      `SELECT e.id, e.full_name AS full_name, e.position, e.status, d.name AS department_name, d.color AS department_color
       FROM employees e LEFT JOIN departments d ON d.id = e.department_id
       WHERE e.status <> 'terminated'
       ORDER BY e.hire_date DESC, e.id DESC
       LIMIT 4`
    ).all().map((row) => ({
      employeeId: row.id,
      fullName: row.full_name,
      position: row.position,
      status: row.status,
      departmentName: row.department_name,
      departmentColor: row.department_color
    }));

    const recentPayments = [...(payroll.items || [])]
      .sort((a, b) => b.net - a.net)
      .slice(0, 4)
      .map((item) => ({
        employeeId: item.employeeId,
        fullName: item.fullName,
        position: item.position,
        departmentName: item.departmentName,
        net: item.net,
        status: payroll.period?.status || 'preview',
        paymentDate: payroll.period?.status === 'paid' ? payroll.period.paidAt : (payroll.period?.approvedAt || null)
      }));

    const accountStats = db.prepare(
      `SELECT
        (SELECT COUNT(*) FROM users WHERE role = 'employee') AS employee_accounts,
        (SELECT COUNT(*) FROM users WHERE role = 'employee' AND is_active = 1) AS active_accounts,
        (SELECT COUNT(*) FROM employees e LEFT JOIN users u ON u.employee_id = e.id WHERE u.id IS NULL AND e.status <> 'terminated') AS without_account
      `
    ).get();

    res.json({
      month,
      monthLabel: monthLabel(month),
      today,
      settings: {
        companyName: settings.companyName,
        companyShort: settings.companyShort,
        currency: settings.currency,
        workdayHours: settings.workdayHours,
        payoutDay: settings.payoutDay
      },
      kpi: {
        employees: activeEmployees.length,
        newHires,
        terminated,
        hours: timeAgg.hours,
        overtime: timeAgg.overtime,
        activePeople: timeAgg.active_people,
        vacation: (absences.vacation || 0) + (absences.sick || 0) + (absences.absent || 0) + (absences.business_trip || 0),
        missingDays: timesheet.summary.missingDays,
        withoutAccount: accountStats.without_account,
        staffActive
      },
      payroll: {
        periodId: payroll.period?.id || null,
        status: payroll.period?.status || 'preview',
        preview: payroll.preview,
        employees: payroll.totals.employees,
        gross: payroll.totals.gross,
        tax: payroll.totals.tax,
        net: payroll.totals.net,
        hours: payroll.totals.hours,
        overtimeHours: payroll.totals.overtimeHours,
        paid: paidTotal,
        outstanding: outstandingTotal,
        outstandingEmployees
      },
      payrollTrend: payrollTrend,
      prev: {
        hours: prevTime.hours,
        gross: Number(prevPayroll?.gross || 0),
        net: Number(prevPayroll?.net || 0),
        paid: Number(prevPayroll?.paid || 0)
      },
      hoursByDay,
      departments,
      topOvertime,
      todayAbsences,
      recentActivity,
      recentEmployees,
      recentPayments,
      accounts: accountStats,
      nextPayday: nextPayday(settings.payoutDay, today),
      workdays: timesheet.workdays,
      plannedDays: timesheet.days.filter((day) => day.isWorkingDay && !day.isFuture).length
    });
  });

  return router;
}
