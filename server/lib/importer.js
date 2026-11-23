import ExcelJS from 'exceljs';
import { DEPARTMENT_COLORS, generateEmployeeNumber, recordSalary } from './employees.js';
import { isoDate, optionalText, text } from './validate.js';
import { roundHours, todayISO } from './dates.js';
import { dateAllowedForEmployee, getPeriodLock } from './timesheet-service.js';
import { generatePayroll, updatePayrollItem } from './payroll-service.js';
import { HttpError } from './errors.js';

const HEADER_ALIASES = {
  'табельный номер': 'employeeNumber',
  'номер': 'employeeNumber',
  'фио': 'fullName',
  'ф.и.о.': 'fullName',
  'сотрудник': 'fullName',
  'employee': 'fullName',
  'email': 'email',
  'почта': 'email',
  'e-mail': 'email',
  'телефон': 'phone',
  'должность': 'position',
  'отдел': 'department',
  'подразделение': 'department',
  'дата приема': 'hireDate',
  'дата приёма': 'hireDate',
  'дата найма': 'hireDate',
  'дата увольнения': 'terminationDate',
  'оклад': 'baseSalary',
  'зарплата': 'baseSalary',
  'ндфл, %': 'taxRate',
  'ндфл': 'taxRate',
  'ставка налога': 'taxRate',
  'статус': 'status',
  'тип занятости': 'employmentType',
  'занятость': 'employmentType'
};

function normalizeHeader(value) {
  return String(value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((part) => part.text).join('');
    if (value.text !== undefined) return String(value.text);
    if (value.result !== undefined) return String(value.result);
    if (value.hyperlink) return String(value.text || value.hyperlink);
  }
  return String(value).trim();
}

function parseNumber(value, fallback = 0) {
  if (typeof value === 'number') return value;
  const normalized = String(value ?? '')
    .replace(/\s/g, '')
    .replace(/[₽₸€$Br]/gi, '')
    .replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeDate(value, fallback = null) {
  if (!value) return fallback;
  if (value instanceof Date) {
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }
  if (typeof value === 'number' && value > 20000) {
    const date = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
    return date.toISOString().slice(0, 10);
  }
  const textValue = String(value).trim();
  let match = textValue.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);
  if (match) {
    return `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
  }
  match = textValue.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const parsed = new Date(textValue);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return fallback;
}

function mapStatus(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (['active', 'работает', 'активен', 'действующий'].includes(raw)) return 'active';
  if (['on_leave', 'в отпуске', 'отпуск'].includes(raw)) return 'on_leave';
  if (['terminated', 'уволен', 'уволена', 'архив'].includes(raw)) return 'terminated';
  return 'active';
}

function mapEmployment(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (['part', 'частичная', 'неполная', 'part-time'].includes(raw)) return 'part';
  if (['contract', 'договор', 'подряд', 'contractor'].includes(raw)) return 'contract';
  return 'full';
}

export function parseCsv(textValue) {
  const content = String(textValue).replace(/^\uFEFF/, '');
  const delimiter = (content.split('\n')[0].match(/;/g) || []).length >= (content.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    const next = content[index + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((line) => line.some((cell) => String(cell).trim() !== ''));
}

export async function readTabularFile(file) {
  const extension = String(file.originalname || '').split('.').pop()?.toLowerCase();
  if (extension === 'csv') {
    return parseCsv(file.buffer.toString('utf8'));
  }
  if (extension !== 'xlsx' && extension !== 'xlsm') {
    throw new Error('Поддерживаются файлы .xlsx и .csv');
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file.buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('В файле нет листов');
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = [];
    row.eachCell({ includeEmpty: true }, (cell) => {
      values.push(cell.value instanceof Date ? cell.value : cellText(cell.value));
    });
    rows.push(values);
  });
  return rows;
}

export function extractEmployeeRecords(matrix) {
  let headerIndex = -1;
  let mapping = null;
  for (let index = 0; index < Math.min(matrix.length, 15); index += 1) {
    const normalized = matrix[index].map(normalizeHeader);
    if (normalized.includes('фио') || normalized.includes('сотрудник')) {
      headerIndex = index;
      mapping = normalized.map((header) => HEADER_ALIASES[header] || null);
      break;
    }
  }
  if (headerIndex === -1) {
    throw new Error('Не найден заголовок таблицы. Нужна колонка «ФИО» или «Сотрудник». Скачайте шаблон импорта.');
  }
  if (!mapping.includes('fullName')) {
    throw new Error('В заголовке нет колонки «ФИО»');
  }
  const records = [];
  const issues = [];
  for (let index = headerIndex + 1; index < matrix.length; index += 1) {
    const cells = matrix[index];
    if (!cells || cells.every((cell) => cellText(cell) === '')) continue;
    const record = {};
    mapping.forEach((key, column) => {
      if (key) record[key] = cells[column];
    });
    if (!cellText(record.fullName)) {
      if (!Object.values(record).some((value) => cellText(value))) continue;
      issues.push({ row: index + 1, message: 'Не указано ФИО' });
      continue;
    }
    records.push({ ...record, rowNumber: index + 1 });
  }
  return { records, issues };
}

export function normalizeEmployeeRecord(record, settings) {
  const fullName = text(cellText(record.fullName), 'ФИО', { min: 2, max: 150 });
  const hireDate = normalizeDate(record.hireDate, todayISO());
  const terminationDate = normalizeDate(record.terminationDate, null);
  const salary = parseNumber(record.baseSalary, 0);
  if (salary < 0 || salary > 100000000) {
    throw new Error('Некорректный оклад');
  }
  const taxRate = parseNumber(record.taxRate, settings.taxRate);
  if (taxRate < 0 || taxRate > 100) throw new Error('Некорректная ставка НДФЛ');
  const status = mapStatus(record.status);
  return {
    employeeNumber: cellText(record.employeeNumber) || null,
    fullName,
    email: cellText(record.email).toLowerCase() || null,
    phone: cellText(record.phone) || null,
    position: cellText(record.position) || '',
    department: cellText(record.department) || null,
    hireDate,
    terminationDate: status === 'terminated' ? (terminationDate || todayISO()) : terminationDate,
    status,
    employmentType: mapEmployment(record.employmentType),
    baseSalary: salary,
    taxRate,
    rowNumber: record.rowNumber
  };
}

export function importEmployeeRecords(db, records, { settings, createDepartments = true, userId = null } = {}) {
  const normalized = [];
  const errors = [];
  for (const record of records) {
    try {
      normalized.push(normalizeEmployeeRecord(record, settings));
    } catch (error) {
      errors.push({ row: record.rowNumber, message: error.message });
    }
  }

  const existingNumbers = new Set(db.prepare('SELECT employee_number FROM employees').all().map((row) => row.employee_number.toLowerCase()));
  const existingEmails = new Set(
    db.prepare('SELECT email FROM employees WHERE email IS NOT NULL').all().map((row) => row.email.toLowerCase())
  );
  const departments = db.prepare('SELECT id, name FROM departments').all();
  const departmentLookup = new Map(departments.map((row) => [row.name.toLowerCase(), row.id]));
  let created = 0;
  let skipped = 0;
  const now = new Date().toISOString();
  const insertDepartment = db.prepare('INSERT INTO departments (name, color, created_at) VALUES (?, ?, ?)');
  const insertEmployee = db.prepare(
    `INSERT INTO employees
     (employee_number, full_name, email, phone, position, department_id, hire_date, termination_date, status,
      employment_type, base_salary, currency, tax_rate, payout_day, notes, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
  );

  db.exec('BEGIN');
  try {
    for (const record of normalized) {
      if (record.employeeNumber && existingNumbers.has(record.employeeNumber.toLowerCase())) {
        errors.push({ row: record.rowNumber, message: `Табельный номер ${record.employeeNumber} уже существует` });
        skipped += 1;
        continue;
      }
      if (record.email && existingEmails.has(record.email)) {
        errors.push({ row: record.rowNumber, message: `Email ${record.email} уже используется` });
        skipped += 1;
        continue;
      }
      let departmentId = null;
      if (record.department) {
        departmentId = departmentLookup.get(record.department.toLowerCase()) || null;
        if (!departmentId) {
          if (!createDepartments) {
            errors.push({ row: record.rowNumber, message: `Отдел «${record.department}» не найден` });
            skipped += 1;
            continue;
          }
          const color = DEPARTMENT_COLORS[departmentLookup.size % DEPARTMENT_COLORS.length];
          const result = insertDepartment.run(record.department, color, now);
          departmentId = Number(result.lastInsertRowid);
          departmentLookup.set(record.department.toLowerCase(), departmentId);
        }
      }
      const employeeNumber = record.employeeNumber || generateEmployeeNumber(db);
      const result = insertEmployee.run(
        employeeNumber,
        record.fullName,
        record.email,
        record.phone,
        record.position,
        departmentId,
        record.hireDate,
        record.terminationDate,
        record.status,
        record.employmentType,
        record.baseSalary,
        settings.currency,
        record.taxRate,
        settings.payoutDay,
        now,
        now
      );
      const employeeId = Number(result.lastInsertRowid);
      existingNumbers.add(employeeNumber.toLowerCase());
      if (record.email) existingEmails.add(record.email);
      if (record.baseSalary > 0) {
        recordSalary(db, employeeId, record.baseSalary, settings.currency, record.hireDate, 'Импорт сотрудников', userId);
      }
      created += 1;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { created, skipped, errors, total: records.length };
}

export async function importEmployeesFromFile(db, file, settings, userId) {
  const matrix = await readTabularFile(file);
  const { records, issues } = extractEmployeeRecords(matrix);
  const result = importEmployeeRecords(db, records, { settings, userId });
  return { ...result, errors: [...issues.map((issue) => ({ row: issue.row, message: issue.message })), ...result.errors] };
}

/* ------------------------------------------------------------------ */
/* Timesheet import                                                    */
/* ------------------------------------------------------------------ */

const TIMESHEET_HEADER_ALIASES = {
  'табельный номер': 'employeeNumber',
  'номер': 'employeeNumber',
  'фио': 'fullName',
  'ф.и.о.': 'fullName',
  'сотрудник': 'fullName',
  'дата': 'date',
  'рабочая дата': 'date',
  'дата табеля': 'date',
  'тип': 'type',
  'тип записи': 'type',
  'статус': 'type',
  'часы': 'hours',
  'отработано часов': 'hours',
  'переработка': 'overtimeHours',
  'переработка, ч': 'overtimeHours',
  'сверхурочные': 'overtimeHours',
  'комментарий': 'comment',
  'примечание': 'comment'
};

const ENTRY_TYPE_ALIASES = {
  work: 'work',
  'рабочий': 'work',
  'рабочий день': 'work',
  'явка': 'work',
  'я': 'work',
  vacation: 'vacation',
  'отпуск': 'vacation',
  'о': 'vacation',
  sick: 'sick',
  'больничный': 'sick',
  'б': 'sick',
  business_trip: 'business_trip',
  'командировка': 'business_trip',
  'к': 'business_trip',
  dayoff: 'dayoff',
  'выходной': 'dayoff',
  'в': 'dayoff',
  holiday: 'holiday',
  'праздник': 'holiday',
  'п': 'holiday',
  absent: 'absent',
  'прогул': 'absent',
  'н': 'absent'
};

function findHeader(matrix, aliases, predicate) {
  for (let index = 0; index < Math.min(matrix.length, 20); index += 1) {
    const normalized = matrix[index].map(normalizeHeader);
    const mapping = normalized.map((header) => aliases[header] || null);
    if (predicate(mapping)) return { headerIndex: index, mapping };
  }
  return null;
}

function mapEntryType(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (!raw) return 'work';
  return ENTRY_TYPE_ALIASES[raw] || null;
}

export function extractTimesheetRecords(matrix) {
  const header = findHeader(
    matrix,
    TIMESHEET_HEADER_ALIASES,
    (mapping) => mapping.includes('date') && (mapping.includes('employeeNumber') || mapping.includes('fullName'))
  );
  if (!header) {
    throw new Error('Не найден заголовок табеля. Нужны колонки «Дата» и «ФИО» или «Табельный номер». Скачайте шаблон импорта.');
  }
  const records = [];
  const issues = [];
  for (let index = header.headerIndex + 1; index < matrix.length; index += 1) {
    const cells = matrix[index];
    if (!cells || cells.every((cell) => cellText(cell) === '')) continue;
    const record = {};
    header.mapping.forEach((key, column) => {
      if (key) record[key] = cells[column];
    });
    if (!cellText(record.employeeNumber) && !cellText(record.fullName)) {
      issues.push({ row: index + 1, message: 'Не указан сотрудник (табельный номер или ФИО)' });
      continue;
    }
    if (!cellText(record.date)) {
      issues.push({ row: index + 1, message: 'Не указана дата' });
      continue;
    }
    records.push({ ...record, rowNumber: index + 1 });
  }
  return { records, issues };
}

function employeeLookups(db) {
  const employees = db.prepare(
    'SELECT id, employee_number, full_name, hire_date, termination_date FROM employees'
  ).all();
  return {
    employees,
    byNumber: new Map(
      employees
        .filter((employee) => employee.employee_number)
        .map((employee) => [String(employee.employee_number).trim().toLowerCase(), employee])
    ),
    byName: new Map(
      employees.map((employee) => [String(employee.full_name).trim().toLowerCase(), employee])
    )
  };
}

function resolveEmployee(lookup, record) {
  const number = cellText(record.employeeNumber).toLowerCase();
  if (number && lookup.byNumber.has(number)) return lookup.byNumber.get(number);
  const name = cellText(record.fullName).toLowerCase();
  if (name && lookup.byName.has(name)) return lookup.byName.get(name);
  return null;
}

export function importTimesheetRecords(db, records, { month = null, settings, userId = null } = {}) {
  const lookup = employeeLookups(db);
  const normalized = [];
  const errors = [];

  for (const record of records) {
    try {
      const employee = resolveEmployee(lookup, record);
      if (!employee) throw new Error('Сотрудник не найден по табельному номеру или ФИО');
      const date = normalizeDate(record.date, null);
      if (!date) throw new Error('Некорректная дата');
      if (month && !date.startsWith(month)) throw new Error(`Дата вне выбранного периода ${month}`);
      if (!dateAllowedForEmployee(date, {
        hireDate: employee.hire_date,
        terminationDate: employee.termination_date
      })) {
        throw new Error('Дата находится вне периода работы сотрудника');
      }
      const type = mapEntryType(record.type);
      if (!type) throw new Error('Неизвестный тип записи');
      const hours = type === 'work' ? parseNumber(record.hours, settings.workdayHours) : 0;
      const overtimeHours = type === 'work' ? parseNumber(record.overtimeHours, 0) : 0;
      if (hours < 0 || hours > 24) throw new Error('Часы должны быть от 0 до 24');
      if (overtimeHours < 0 || overtimeHours > 24) throw new Error('Переработка должна быть от 0 до 24');
      if (roundHours(hours + overtimeHours) > 24) {
        throw new Error('Сумма рабочих часов и переработки не может превышать 24');
      }
      const lock = getPeriodLock(db, date.slice(0, 7));
      if (lock.locked) {
        throw new Error(`Период ${date.slice(0, 7)} закрыт: зарплата утверждена или выплачена`);
      }
      normalized.push({
        employeeId: employee.id,
        date,
        type,
        hours: roundHours(hours),
        overtimeHours: roundHours(overtimeHours),
        comment: optionalText(record.comment, 'Комментарий', 500),
        rowNumber: record.rowNumber
      });
    } catch (error) {
      errors.push({ row: record.rowNumber, message: error.message });
    }
  }

  const existingEntry = db.prepare('SELECT id FROM timesheet_entries WHERE employee_id = ? AND work_date = ?');
  const upsert = db.prepare(
    `INSERT INTO timesheet_entries
     (employee_id, work_date, entry_type, hours, overtime_hours, start_time, end_time, comment, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)
     ON CONFLICT(employee_id, work_date) DO UPDATE SET
       entry_type = excluded.entry_type, hours = excluded.hours, overtime_hours = excluded.overtime_hours,
       start_time = NULL, end_time = NULL, comment = excluded.comment, updated_at = excluded.updated_at`
  );
  const now = new Date().toISOString();
  let created = 0;
  let updated = 0;

  db.exec('BEGIN');
  try {
    for (const record of normalized) {
      const existing = existingEntry.get(record.employeeId, record.date);
      upsert.run(
        record.employeeId, record.date, record.type, record.hours, record.overtimeHours,
        record.comment, userId, now, now
      );
      if (existing) updated += 1;
      else created += 1;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  return {
    created,
    updated,
    skipped: records.length - created - updated,
    errors,
    total: records.length
  };
}

export async function importTimesheetFromFile(db, file, settings, userId, { month = null } = {}) {
  const matrix = await readTabularFile(file);
  const { records, issues } = extractTimesheetRecords(matrix);
  const result = importTimesheetRecords(db, records, { month, settings, userId });
  const allErrors = [...issues.map((issue) => ({ row: issue.row, message: issue.message })), ...result.errors];
  return {
    ...result,
    total: records.length + issues.length,
    skipped: result.skipped + issues.length,
    errors: allErrors
  };
}

/* ------------------------------------------------------------------ */
/* Accruals import                                                     */
/* ------------------------------------------------------------------ */

const ACCRUAL_HEADER_ALIASES = {
  'табельный номер': 'employeeNumber',
  'номер': 'employeeNumber',
  'фио': 'fullName',
  'ф.и.о.': 'fullName',
  'сотрудник': 'fullName',
  'премия': 'bonus',
  'бонус': 'bonus',
  'начисление': 'bonus',
  'премия, руб': 'bonus',
  'удержание': 'deduction',
  'вычет': 'deduction',
  'удержание, руб': 'deduction',
  'комментарий': 'note',
  'примечание': 'note'
};

export function extractAccrualRecords(matrix) {
  const header = findHeader(
    matrix,
    ACCRUAL_HEADER_ALIASES,
    (mapping) => (mapping.includes('employeeNumber') || mapping.includes('fullName'))
      && (mapping.includes('bonus') || mapping.includes('deduction'))
  );
  if (!header) {
    throw new Error('Не найден заголовок начислений. Нужны колонки «ФИО» или «Табельный номер», а также «Премия» или «Удержание». Скачайте шаблон импорта.');
  }
  const records = [];
  const issues = [];
  for (let index = header.headerIndex + 1; index < matrix.length; index += 1) {
    const cells = matrix[index];
    if (!cells || cells.every((cell) => cellText(cell) === '')) continue;
    const record = {};
    header.mapping.forEach((key, column) => {
      if (key) record[key] = cells[column];
    });
    if (!cellText(record.employeeNumber) && !cellText(record.fullName)) {
      issues.push({ row: index + 1, message: 'Не указан сотрудник (табельный номер или ФИО)' });
      continue;
    }
    if (!cellText(record.bonus) && !cellText(record.deduction)) {
      issues.push({ row: index + 1, message: 'Не указана премия или удержание' });
      continue;
    }
    records.push({ ...record, rowNumber: index + 1 });
  }
  return { records, issues };
}

export async function importAccrualsFromFile(db, file, settings, userId, { month }) {
  const matrix = await readTabularFile(file);
  const { records, issues } = extractAccrualRecords(matrix);
  const errors = issues.map((issue) => ({ row: issue.row, message: issue.message }));
  let skipped = issues.length;

  if (!records.length) {
    return { month, updated: 0, skipped, errors, total: issues.length };
  }

  const lock = getPeriodLock(db, month);
  if (lock.locked) {
    throw new HttpError(
      409,
      `Период ${month} уже утверждён или выплачен. Верните расчёт в черновик, чтобы изменить начисления.`,
      'PERIOD_LOCKED'
    );
  }

  let period = db.prepare('SELECT * FROM payroll_periods WHERE period = ?').get(month);
  if (!period) {
    generatePayroll(db, month, settings, { userId, autoFillMissing: false });
    period = db.prepare('SELECT * FROM payroll_periods WHERE period = ?').get(month);
  }
  if (!period) throw new HttpError(500, 'Не удалось создать расчётный период', 'PAYROLL_PERIOD_ERROR');

  const itemRows = db.prepare(
    'SELECT id, employee_id, bonus, deduction, note FROM payroll_items WHERE period_id = ?'
  ).all(period.id);
  const itemByEmployee = new Map(itemRows.map((item) => [item.employee_id, item]));
  const lookup = employeeLookups(db);
  let updated = 0;

  for (const record of records) {
    try {
      const employee = resolveEmployee(lookup, record);
      if (!employee) throw new Error('Сотрудник не найден по табельному номеру или ФИО');
      const item = itemByEmployee.get(employee.id);
      if (!item) throw new Error('Сотрудник не входит в расчёт за выбранный период');
      const bonusText = cellText(record.bonus);
      const deductionText = cellText(record.deduction);
      const bonus = bonusText ? parseNumber(bonusText, NaN) : item.bonus;
      const deduction = deductionText ? parseNumber(deductionText, NaN) : item.deduction;
      if (!Number.isFinite(bonus) || bonus < 0) throw new Error('Некорректная сумма премии');
      if (!Number.isFinite(deduction) || deduction < 0) throw new Error('Некорректная сумма удержания');
      const note = cellText(record.note) || undefined;
      updatePayrollItem(db, item.id, { bonus, deduction, note }, settings);
      updated += 1;
    } catch (error) {
      errors.push({ row: record.rowNumber, message: error.message });
      skipped += 1;
    }
  }

  return { month, updated, skipped, errors, total: records.length + issues.length };
}
