import {
  cutoffForMonth,
  datesOfMonth,
  employeeWorkdays,
  holidayMap,
  isDateInRange,
  isWeekend,
  monthBounds,
  monthLabel,
  todayISO,
  weekday,
  workdaysOfMonth,
  roundHours
} from './dates.js';

export function loadHolidays(db, month = null) {
  if (!month) {
    return db.prepare('SELECT id, date, name, is_working_day FROM holidays ORDER BY date').all().map((row) => ({
      id: row.id,
      date: row.date,
      name: row.name,
      isWorkingDay: Boolean(row.is_working_day)
    }));
  }
  const { start, end } = monthBounds(month);
  return db.prepare(
    'SELECT id, date, name, is_working_day FROM holidays WHERE date >= ? AND date <= ? ORDER BY date'
  ).all(start, end).map((row) => ({
    id: row.id,
    date: row.date,
    name: row.name,
    isWorkingDay: Boolean(row.is_working_day)
  }));
}

export function getEmployeesForMonth(db, month, { departmentId = null, search = '', includeArchived = false } = {}) {
  const { start, end } = monthBounds(month);
  const params = [end, start];
  let sql = `
    SELECT e.*, d.name AS department_name, d.color AS department_color,
           u.id AS user_id, u.email AS account_email, u.is_active AS account_active,
           u.must_change_password AS account_must_change
    FROM employees e
    LEFT JOIN departments d ON d.id = e.department_id
    LEFT JOIN users u ON u.employee_id = e.id AND u.role = 'employee'
    WHERE e.hire_date <= ? AND (e.termination_date IS NULL OR e.termination_date >= ?)
  `;
  if (!includeArchived) {
    sql += " AND (e.status <> 'terminated' OR e.termination_date >= ?)";
    params.push(start);
  }
  if (departmentId) {
    sql += ' AND e.department_id = ?';
    params.push(departmentId);
  }
  if (search) {
    sql += ' AND (e.full_name LIKE ? OR e.employee_number LIKE ? OR e.position LIKE ?)';
    const term = `%${search}%`;
    params.push(term, term, term);
  }
  sql += ' ORDER BY e.full_name COLLATE NOCASE';
  return db.prepare(sql).all(...params).map(mapEmployee);
}

function mapEmployee(row) {
  return {
    id: row.id,
    employeeNumber: row.employee_number,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    position: row.position,
    departmentId: row.department_id,
    departmentName: row.department_name,
    departmentColor: row.department_color,
    hireDate: row.hire_date,
    terminationDate: row.termination_date,
    status: row.status,
    employmentType: row.employment_type,
    baseSalary: row.base_salary,
    hourlyRate: row.hourly_rate,
    currency: row.currency,
    taxRate: row.tax_rate,
    payoutDay: row.payout_day,
    notes: row.notes,
    account: row.user_id ? {
      id: row.user_id,
      email: row.account_email,
      isActive: Boolean(row.account_active),
      mustChangePassword: Boolean(row.account_must_change)
    } : null
  };
}

export function mapEntry(row) {
  if (!row) return null;
  return {
    id: row.id,
    employeeId: row.employee_id,
    date: row.work_date,
    type: row.entry_type,
    hours: row.hours,
    overtimeHours: row.overtime_hours,
    startTime: row.start_time,
    endTime: row.end_time,
    comment: row.comment,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function getTimesheetEntries(db, month, employeeIds = null) {
  const { start, end } = monthBounds(month);
  let rows;
  if (employeeIds && employeeIds.length) {
    const placeholders = employeeIds.map(() => '?').join(',');
    rows = db.prepare(
      `SELECT * FROM timesheet_entries WHERE work_date >= ? AND work_date <= ? AND employee_id IN (${placeholders}) ORDER BY work_date`
    ).all(start, end, ...employeeIds);
  } else {
    rows = db.prepare(
      'SELECT * FROM timesheet_entries WHERE work_date >= ? AND work_date <= ? ORDER BY work_date'
    ).all(start, end);
  }
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.employee_id)) grouped.set(row.employee_id, {});
    grouped.get(row.employee_id)[row.work_date] = mapEntry(row);
  }
  return grouped;
}

export function getPeriodLock(db, month) {
  const period = db.prepare('SELECT period, status FROM payroll_periods WHERE period = ?').get(month);
  return {
    locked: Boolean(period && period.status !== 'draft'),
    payrollStatus: period?.status || null
  };
}

export function buildDayMeta(month, holidays, today = todayISO()) {
  const holidayIndex = holidayMap(holidays);
  const cutoff = cutoffForMonth(month, today);
  return datesOfMonth(month).map((date) => {
    const holiday = holidayIndex.get(date);
    const weekend = isWeekend(date);
    return {
      date,
      day: Number(date.slice(8, 10)),
      weekday: weekday(date),
      weekdayShort: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][weekday(date)],
      isWeekend: weekend,
      isHoliday: Boolean(holiday && !holiday.isWorkingDay),
      holidayName: holiday?.name || null,
      isWorkingDay: holiday ? Boolean(holiday.isWorkingDay) : !weekend,
      isFuture: cutoff ? date > cutoff : false,
      isToday: date === today
    };
  });
}

export function summarizeEntries(entries, plannedDates, cutoff) {
  let hours = 0;
  let overtimeHours = 0;
  let workedDays = 0;
  let vacationDays = 0;
  let sickDays = 0;
  let absentDays = 0;
  let businessTripDays = 0;
  let missingDays = 0;
  for (const entry of Object.values(entries)) {
    hours += Number(entry.hours) || 0;
    overtimeHours += Number(entry.overtimeHours) || 0;
    if (entry.type === 'work' && Number(entry.hours) > 0) workedDays += 1;
    if (entry.type === 'vacation') vacationDays += 1;
    if (entry.type === 'sick') sickDays += 1;
    if (entry.type === 'absent') absentDays += 1;
    if (entry.type === 'business_trip') businessTripDays += 1;
  }
  if (cutoff) {
    for (const date of plannedDates) {
      if (date <= cutoff && !entries[date]) missingDays += 1;
    }
  }
  return {
    hours: roundHours(hours),
    overtimeHours: roundHours(overtimeHours),
    workedDays,
    vacationDays,
    sickDays,
    absentDays,
    businessTripDays,
    missingDays
  };
}

export function getTimesheetData(db, month, options = {}) {
  const today = options.today || todayISO();
  const workdayHours = options.workdayHours || 8;
  const currency = options.currency || 'RUB';
  const holidays = loadHolidays(db, month);
  const employees = getEmployeesForMonth(db, month, options);
  const employeeIds = employees.map((employee) => employee.id);
  const entriesByEmployee = getTimesheetEntries(db, month, employeeIds);
  const days = buildDayMeta(month, holidays, today);
  const { locked, payrollStatus } = getPeriodLock(db, month);
  const cutoff = cutoffForMonth(month, today);

  const rows = employees.map((employee) => {
    const entries = entriesByEmployee.get(employee.id) || {};
    const plannedDates = employeeWorkdays(month, employee.hireDate, employee.terminationDate, holidays);
    const totals = summarizeEntries(entries, plannedDates, cutoff);
    return {
      ...employee,
      entries,
      totals,
      plannedDays: plannedDates.length,
      plannedHours: roundHours(plannedDates.length * workdayHours)
    };
  });

  const summary = rows.reduce(
    (acc, employee) => {
      acc.hours += employee.totals.hours;
      acc.overtimeHours += employee.totals.overtimeHours;
      acc.missingDays += employee.totals.missingDays;
      acc.vacationDays += employee.totals.vacationDays;
      acc.sickDays += employee.totals.sickDays;
      acc.absentDays += employee.totals.absentDays;
      acc.businessTripDays += employee.totals.businessTripDays;
      return acc;
    },
    { hours: 0, overtimeHours: 0, missingDays: 0, vacationDays: 0, sickDays: 0, absentDays: 0, businessTripDays: 0 }
  );
  summary.hours = roundHours(summary.hours);
  summary.overtimeHours = roundHours(summary.overtimeHours);

  return {
    month,
    monthLabel: monthLabel(month),
    days,
    holidays,
    employees: rows,
    summary,
    locked,
    payrollStatus,
    workdays: workdaysOfMonth(month, holidays).length,
    settings: {
      workdayHours,
      currency
    }
  };
}

export function fillMonth(
  db,
  month,
  { employeeIds = [], hours = 8, skipExisting = true, userId = null, today = todayISO(), includeFuture = false, entryType = 'work' } = {}
) {
  const holidays = loadHolidays(db, month);
  const employees = getEmployeesForMonth(db, month);
  const selected = employeeIds.length
    ? employees.filter((employee) => employeeIds.includes(employee.id))
    : employees;
  const cutoff = includeFuture ? monthBounds(month).end : cutoffForMonth(month, today);
  if (!cutoff) return { created: 0, updated: 0, employees: 0 };
  const insert = db.prepare(
    `INSERT INTO timesheet_entries
      (employee_id, work_date, entry_type, hours, overtime_hours, comment, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, 0, NULL, ?, ?, ?)
     ON CONFLICT(employee_id, work_date) DO UPDATE SET
       entry_type = excluded.entry_type, hours = excluded.hours, updated_at = excluded.updated_at`
  );
  const exists = db.prepare('SELECT id FROM timesheet_entries WHERE employee_id = ? AND work_date = ?');
  const now = new Date().toISOString();
  let created = 0;
  let updated = 0;
  db.exec('BEGIN');
  try {
    for (const employee of selected) {
      const planned = employeeWorkdays(month, employee.hireDate, employee.terminationDate, holidays);
      for (const date of planned) {
        if (date > cutoff) continue;
        const current = exists.get(employee.id, date);
        if (current) {
          if (skipExisting) continue;
          insert.run(employee.id, date, entryType, Number(hours), userId, now, now);
          updated += 1;
        } else {
          insert.run(employee.id, date, entryType, Number(hours), userId, now, now);
          created += 1;
        }
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { created, updated, employees: selected.length };
}

export function ensureLocked(db, month) {
  const { locked, payrollStatus } = getPeriodLock(db, month);
  return { locked, payrollStatus };
}

export function dateAllowedForEmployee(date, employee) {
  return isDateInRange(date, employee.hireDate, employee.terminationDate);
}
