import {
  cutoffForMonth,
  currentMonth,
  employeeWorkdays,
  monthBounds,
  monthLabel,
  roundHours,
  roundMoney,
  todayISO,
  workdaysOfMonth
} from './dates.js';
import { ensureLocked, fillMonth, getEmployeesForMonth, getTimesheetEntries, loadHolidays } from './timesheet-service.js';
import { HttpError } from './errors.js';

function calculateEmployee(employee, entries, { month, holidays, settings, today, bonus = 0, deduction = 0 }) {
  const { start } = monthBounds(month);
  const plannedDates = employeeWorkdays(month, employee.hireDate, employee.terminationDate, holidays);
  const companyPlannedDays = workdaysOfMonth(month, holidays).length;
  const cutoff = cutoffForMonth(month, today);
  const plannedSet = new Set(plannedDates);
  const workdayHours = settings.workdayHours || 8;
  const dailyRate = companyPlannedDays > 0 ? employee.baseSalary / companyPlannedDays : 0;
  // hourlyRate from baseSalary (for backward compatibility when hourly_rate is not set)
  const salaryHourlyRate = companyPlannedDays > 0 ? employee.baseSalary / (companyPlannedDays * workdayHours) : 0;
  // employee's explicit hourly rate (new field)
  const employeeHourlyRate = employee.hourlyRate || 0;
  // При явной почасовой ставке оплата считается только из отработанных часов × ставки
  const isHourly = employeeHourlyRate > 0;
  const warnings = [];

  let paidUnits = 0;
  let hours = 0;
  let overtimeHours = 0;
  let workedDays = 0;
  let vacationDays = 0;
  let sickDays = 0;
  let absentDays = 0;
  let businessTripDays = 0;
  let missingDays = 0;
  let standardDays = 0;
  let weekendWorkDays = 0;

  const countedDates = new Set();

  for (const entry of Object.values(entries)) {
    const entryHours = Number(entry.hours) || 0;
    const entryOvertime = Number(entry.overtimeHours) || 0;
    const isPlanned = plannedSet.has(entry.date);
    if (entry.type === 'work') {
      hours += entryHours;
      overtimeHours += entryOvertime;
      if (entryHours > 0) workedDays += 1;
      if (isPlanned) {
        paidUnits += Math.min(entryHours / workdayHours, 1);
        countedDates.add(entry.date);
        if (entryHours > workdayHours && entryOvertime === 0) {
          warnings.push(`${entry.date}: часы сверх нормы не отмечены как переработка`);
        }
      } else {
        weekendWorkDays += 1;
        if (entryOvertime === 0) {
          warnings.push(`${entry.date}: работа в нерабочий день без часов переработки`);
        }
      }
    } else if (isPlanned) {
      countedDates.add(entry.date);
      if (entry.type === 'vacation') {
        paidUnits += 1;
        vacationDays += 1;
      } else if (entry.type === 'sick') {
        paidUnits += settings.sickPayPercent / 100;
        sickDays += 1;
      } else if (entry.type === 'business_trip') {
        paidUnits += 1;
        businessTripDays += 1;
      } else if (entry.type === 'absent') {
        absentDays += 1;
      }
    }
  }

  if (cutoff) {
    for (const date of plannedDates) {
      if (date > cutoff) continue;
      if (!countedDates.has(date)) {
        missingDays += 1;
        if (settings.missingDaysPolicy === 'standard') {
          paidUnits += 1;
          standardDays += 1;
        }
      }
    }
  }

  paidUnits = Math.min(paidUnits, plannedDates.length);
  if (missingDays > 0) {
    warnings.push(
      settings.missingDaysPolicy === 'standard'
        ? `${missingDays} дн. без отметки учтены как стандартные`
        : `${missingDays} дн. без отметки не оплачены`
    );
  }

  // Monthly salary part (prorated for paid days); for hourly employees the pay is fully driven by hours × rate
  const basePay = isHourly ? 0 : roundMoney(dailyRate * paidUnits);
  
  // Hourly rate part: all worked hours × hourly_rate (if set)
  const totalWorkedHours = hours + overtimeHours;
  const hourlyPay = roundMoney(totalWorkedHours * employeeHourlyRate);
  
  // Overtime pay: only for salary-based calculation when no hourly_rate is set
  // If employee has hourly_rate, overtime is already included in hourlyPay (flat rate for all hours)
  const overtimePay = employeeHourlyRate > 0 
    ? 0 
    : roundMoney(salaryHourlyRate * overtimeHours * (settings.overtimeMultiplier || 1));
  
  const finalBonus = roundMoney(Math.max(0, Number(bonus) || 0));
  const finalDeduction = roundMoney(Math.max(0, Number(deduction) || 0));
  const gross = roundMoney(Math.max(0, basePay + hourlyPay + overtimePay + finalBonus - finalDeduction));
  const tax = roundMoney(gross * (Number(employee.taxRate) || 0) / 100);
  const net = roundMoney(gross - tax);

  return {
    employeeId: employee.id,
    employeeNumber: employee.employeeNumber,
    fullName: employee.fullName,
    position: employee.position,
    departmentName: employee.departmentName || '—',
    baseSalary: roundMoney(employee.baseSalary),
    hourlyRate: roundMoney(employeeHourlyRate),
    plannedDays: plannedDates.length,
    companyPlannedDays,
    workedDays,
    hours: roundHours(hours),
    overtimeHours: roundHours(overtimeHours),
    vacationDays,
    sickDays,
    absentDays,
    businessTripDays,
    missingDays,
    standardDays,
    weekendWorkDays,
    basePay,
    hourlyPay,
    overtimePay,
    bonus: finalBonus,
    deduction: finalDeduction,
    gross,
    taxRate: Number(employee.taxRate) || 0,
    tax,
    net,
    note: '',
    warnings,
    employmentStart: employee.hireDate,
    employmentEnd: employee.terminationDate,
    monthStart: start
  };
}

export function calculatePayrollPreview(db, month, settings, { today = todayISO(), employeeIds = null } = {}) {
  const holidays = loadHolidays(db, month);
  let employees = getEmployeesForMonth(db, month);
  if (employeeIds?.length) employees = employees.filter((employee) => employeeIds.includes(employee.id));
  const entriesByEmployee = getTimesheetEntries(db, month, employees.map((employee) => employee.id));
  const items = employees.map((employee) =>
    calculateEmployee(employee, entriesByEmployee.get(employee.id) || {}, {
      month, holidays, settings, today
    })
  );
  return { month, monthLabel: monthLabel(month), items, totals: totalsOf(items) };
}

export function totalsOf(items) {
  const totals = {
    employees: items.length,
    gross: 0,
    net: 0,
    tax: 0,
    basePay: 0,
    hourlyPay: 0,
    overtimePay: 0,
    bonus: 0,
    deduction: 0,
    hours: 0,
    overtimeHours: 0,
    missingDays: 0
  };
  for (const item of items) {
    for (const key of ['gross', 'net', 'tax', 'basePay', 'hourlyPay', 'overtimePay', 'bonus', 'deduction', 'hours', 'overtimeHours']) {
      totals[key] = roundMoney(totals[key] + (Number(item[key]) || 0));
    }
    totals.missingDays += Number(item.missingDays) || 0;
  }
  return totals;
}

function mapPayrollItem(row) {
  return {
    id: row.id,
    periodId: row.period_id,
    employeeId: row.employee_id,
    employeeNumber: row.employee_number_snapshot,
    fullName: row.full_name_snapshot,
    position: row.position_snapshot,
    departmentName: row.department_snapshot,
    baseSalary: row.base_salary,
    hourlyRate: row.hourly_rate,
    plannedDays: row.planned_days,
    workedDays: row.worked_days,
    hours: row.hours,
    overtimeHours: row.overtime_hours,
    vacationDays: row.vacation_days,
    sickDays: row.sick_days,
    absentDays: row.absent_days,
    basePay: row.base_pay,
    hourlyPay: row.hourly_pay,
    overtimePay: row.overtime_pay,
    bonus: row.bonus,
    deduction: row.deduction,
    gross: row.gross,
    taxRate: row.tax_rate,
    tax: row.tax,
    net: row.net,
    note: row.note
  };
}

export function mapPayrollPeriod(row) {
  if (!row) return null;
  return {
    id: row.id,
    period: row.period,
    status: row.status,
    notes: row.notes,
    createdAt: row.created_at,
    approvedAt: row.approved_at,
    paidAt: row.paid_at,
    updatedAt: row.updated_at
  };
}

export function getPayrollPeriodRecord(db, month) {
  return db.prepare('SELECT * FROM payroll_periods WHERE period = ?').get(month);
}

export function getPayroll(db, month, settings, options = {}) {
  const periodRow = getPayrollPeriodRecord(db, month);
  if (!periodRow) {
    const preview = calculatePayrollPreview(db, month, settings, options);
    return {
      month,
      monthLabel: monthLabel(month),
      period: null,
      preview: true,
      items: preview.items,
      totals: preview.totals,
      settings: {
        workdayHours: settings.workdayHours,
        overtimeMultiplier: settings.overtimeMultiplier,
        taxRate: settings.taxRate,
        currency: settings.currency,
        missingDaysPolicy: settings.missingDaysPolicy
      }
    };
  }
  const itemRows = db.prepare('SELECT * FROM payroll_items WHERE period_id = ? ORDER BY full_name_snapshot COLLATE NOCASE').all(periodRow.id);
  const items = itemRows.map(mapPayrollItem);
  return {
    month,
    monthLabel: monthLabel(month),
    period: mapPayrollPeriod(periodRow),
    preview: false,
    items,
    totals: totalsOf(items),
    settings: {
      workdayHours: settings.workdayHours,
      overtimeMultiplier: settings.overtimeMultiplier,
      taxRate: settings.taxRate,
      currency: settings.currency,
      missingDaysPolicy: settings.missingDaysPolicy
    }
  };
}

export function generatePayroll(db, month, settings, { userId = null, autoFillMissing = true, notes = null, today = todayISO() } = {}) {
  if (month > currentMonth()) {
    throw new HttpError(400, 'Нельзя рассчитать зарплату за будущий месяц', 'FUTURE_PERIOD');
  }
  const existing = getPayrollPeriodRecord(db, month);
  if (existing && existing.status !== 'draft') {
    throw new HttpError(409, 'Период уже утверждён. Сначала верните его в черновик.', 'PERIOD_LOCKED');
  }
  const { locked } = ensureLocked(db, month);
  if (locked) throw new HttpError(409, 'Период закрыт для изменений', 'PERIOD_LOCKED');

  if (autoFillMissing) {
    fillMonth(db, month, { hours: settings.workdayHours, skipExisting: true, userId, today });
  }

  const holidays = loadHolidays(db, month);
  const employees = getEmployeesForMonth(db, month);
  const entriesByEmployee = getTimesheetEntries(db, month, employees.map((employee) => employee.id));
  const oldItems = existing
    ? db.prepare('SELECT employee_id, bonus, deduction, note FROM payroll_items WHERE period_id = ?').all(existing.id)
    : [];
  const adjustments = new Map(oldItems.map((item) => [item.employee_id, item]));

  const items = employees.map((employee) => {
    const adjustment = adjustments.get(employee.id);
    return calculateEmployee(employee, entriesByEmployee.get(employee.id) || {}, {
      month,
      holidays,
      settings,
      today,
      bonus: adjustment?.bonus || 0,
      deduction: adjustment?.deduction || 0
    });
  });

  const now = new Date().toISOString();
  db.exec('BEGIN');
  try {
    let periodId;
    if (existing) {
      periodId = existing.id;
      db.prepare('UPDATE payroll_periods SET notes = COALESCE(?, notes), updated_at = ? WHERE id = ?')
        .run(notes, now, periodId);
      db.prepare('DELETE FROM payroll_items WHERE period_id = ?').run(periodId);
    } else {
      const result = db.prepare(
        `INSERT INTO payroll_periods (period, status, notes, created_by, created_at, updated_at)
         VALUES (?, 'draft', ?, ?, ?, ?)`
      ).run(month, notes, userId, now, now);
      periodId = Number(result.lastInsertRowid);
    }
    const insert = db.prepare(
      `INSERT INTO payroll_items
       (period_id, employee_id, employee_number_snapshot, full_name_snapshot, position_snapshot, department_snapshot,
        base_salary, hourly_rate, planned_days, worked_days, hours, overtime_hours, vacation_days, sick_days, absent_days,
        base_pay, hourly_pay, overtime_pay, bonus, deduction, gross, tax_rate, tax, net, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const item of items) {
      const adjustment = adjustments.get(item.employeeId);
      const note = adjustment?.note || null;
      insert.run(
        periodId, item.employeeId, item.employeeNumber, item.fullName, item.position, item.departmentName,
        item.baseSalary, item.hourlyRate, item.plannedDays, item.workedDays, item.hours, item.overtimeHours,
        item.vacationDays, item.sickDays, item.absentDays, item.basePay, item.hourlyPay, item.overtimePay,
        item.bonus, item.deduction, item.gross, item.taxRate, item.tax, item.net, note
      );
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return getPayroll(db, month, settings);
}

export function updatePayrollItem(db, itemId, { bonus, deduction, note }, settings) {
  const row = db.prepare(
    `SELECT pi.*, pp.status, pp.period FROM payroll_items pi
     JOIN payroll_periods pp ON pp.id = pi.period_id WHERE pi.id = ?`
  ).get(itemId);
  if (!row) throw new HttpError(404, 'Строка расчёта не найдена', 'NOT_FOUND');
  if (row.status !== 'draft') throw new HttpError(409, 'Период утверждён и не может быть изменён', 'PERIOD_LOCKED');

  const nextBonus = bonus === undefined ? row.bonus : Math.max(0, Number(bonus));
  const nextDeduction = deduction === undefined ? row.deduction : Math.max(0, Number(deduction));
  const nextNote = note === undefined ? row.note : String(note || '').trim().slice(0, 500);
  const gross = roundMoney(Math.max(0, row.base_pay + row.hourly_pay + row.overtime_pay + nextBonus - nextDeduction));
  const tax = roundMoney(gross * row.tax_rate / 100);
  const net = roundMoney(gross - tax);
  db.prepare(
    'UPDATE payroll_items SET bonus = ?, deduction = ?, gross = ?, tax = ?, net = ?, note = ? WHERE id = ?'
  ).run(nextBonus, nextDeduction, gross, tax, net, nextNote, itemId);
  const updated = db.prepare('SELECT * FROM payroll_items WHERE id = ?').get(itemId);
  const mapped = mapPayrollItem(updated);
  const periodRow = getPayrollPeriodRecord(db, row.period);
  return {
    item: mapped,
    period: mapPayrollPeriod(periodRow),
    totals: totalsOf(db.prepare('SELECT * FROM payroll_items WHERE period_id = ?').all(row.period_id).map(mapPayrollItem)),
    settings
  };
}

export function setPayrollStatus(db, month, status, { userId = null } = {}) {
  const period = getPayrollPeriodRecord(db, month);
  if (!period) throw new HttpError(404, 'Период не рассчитан', 'NOT_FOUND');
  const now = new Date().toISOString();
  let approvedAt = period.approved_at;
  let paidAt = period.paid_at;
  const allowedTransitions = {
    draft: new Set(['draft', 'approved']),
    approved: new Set(['approved', 'paid', 'draft']),
    paid: new Set(['paid'])
  };
  const allowed = allowedTransitions[period.status]?.has(status) ?? false;
  if (!allowed) {
    throw new HttpError(409, 'Недопустимый переход статуса расчёта', 'INVALID_STATUS_TRANSITION');
  }
  if (status === 'approved') {
    approvedAt = approvedAt || now;
    paidAt = null;
  } else if (status === 'paid') {
    approvedAt = approvedAt || now;
    paidAt = now;
  } else if (status === 'draft') {
    approvedAt = null;
    paidAt = null;
  }
  db.prepare(
    'UPDATE payroll_periods SET status = ?, approved_at = ?, paid_at = ?, updated_at = ? WHERE id = ?'
  ).run(status, approvedAt, paidAt, now, period.id);
  return getPayrollPeriodRecord(db, month);
}

export function getEmployeePayrollHistory(db, employeeId, limit = 24) {
  return db.prepare(
    `SELECT pi.*, pp.period, pp.status, pp.paid_at
     FROM payroll_items pi JOIN payroll_periods pp ON pp.id = pi.period_id
     WHERE pi.employee_id = ? ORDER BY pp.period DESC LIMIT ?`
  ).all(employeeId, limit).map((row) => ({
    ...mapPayrollItem(row),
    period: row.period,
    status: row.status,
    paidAt: row.paid_at
  }));
}
