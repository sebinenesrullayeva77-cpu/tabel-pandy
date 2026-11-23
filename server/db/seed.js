import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from '../config.js';
import { hashPassword } from '../lib/auth.js';
import { ensureAdminAccount } from '../lib/admin-account.js';
import { addMonths, currentMonth, employeeWorkdays, todayISO, workdaysOfMonth } from '../lib/dates.js';
import { generatePayroll, setPayrollStatus } from '../lib/payroll-service.js';
import { readSettings } from '../db/index.js';

const DEPARTMENTS = [
  ['Управление', '#2F7D5B'],
  ['Разработка', '#4A7C9B'],
  ['Дизайн', '#8A6DA8'],
  ['Продажи', '#B7793C'],
  ['Бухгалтерия', '#3F7E77'],
  ['Поддержка', '#C05A4B']
];

const EMPLOYEES = [
  ['Анна Волкова', 'Senior Product Designer', 'Дизайн', 145000, '2023-02-13', 'a.volkova@panda.ru', '+7 495 120-14-01'],
  ['Михаил Соколов', 'Backend-разработчик', 'Разработка', 180000, '2022-09-05', 'm.sokolov@panda.ru', '+7 495 120-14-02'],
  ['Елена Крылова', 'HR-менеджер', 'Управление', 110000, '2024-01-22', 'e.krylova@panda.ru', '+7 495 120-14-03'],
  ['Дмитрий Орлов', 'Frontend-разработчик', 'Разработка', 165000, '2023-06-19', 'd.orlov@panda.ru', '+7 495 120-14-04'],
  ['Мария Лебедева', 'Бухгалтер', 'Бухгалтерия', 125000, '2021-11-08', 'm.lebedeva@panda.ru', '+7 495 120-14-05'],
  ['Игорь Панов', 'Менеджер по продажам', 'Продажи', 95000, '2024-04-01', 'i.panov@panda.ru', '+7 495 120-14-06'],
  ['Софья Никитина', 'UX/UI-дизайнер', 'Дизайн', 120000, '2024-08-12', 's.nikitina@panda.ru', '+7 495 120-14-07'],
  ['Артём Зайцев', 'Системный администратор', 'Разработка', 140000, '2023-03-27', 'a.zaytsev@panda.ru', '+7 495 120-14-08'],
  ['Ольга Миронова', 'Специалист поддержки', 'Поддержка', 85000, '2025-02-10', 'o.mironova@panda.ru', '+7 495 120-14-09'],
  ['Павел Ковалёв', 'Аккаунт-менеджер', 'Продажи', 105000, '2023-10-16', 'p.kovalev@panda.ru', '+7 495 120-14-10']
];

const HOLIDAYS = [
  ...['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08']
    .map((date) => [date, 'Новогодние каникулы']),
  ['2026-02-23', 'День защитника Отечества'],
  ['2026-03-08', 'Международный женский день'],
  ['2026-05-01', 'Праздник Весны и Труда'],
  ['2026-05-09', 'День Победы'],
  ['2026-06-12', 'День России'],
  ['2026-11-04', 'День народного единства'],
  ...['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08']
    .map((date) => [date, 'Новогодние каникулы']),
  ['2027-02-23', 'День защитника Отечества'],
  ['2027-03-08', 'Международный женский день'],
  ['2027-05-01', 'Праздник Весны и Труда'],
  ['2027-05-09', 'День Победы'],
  ['2027-06-12', 'День России'],
  ['2027-11-04', 'День народного единства']
];

function hasSeedData(db) {
  return db.prepare('SELECT COUNT(*) AS count FROM employees').get().count > 0;
}

export function seedDatabase(db, { force = false } = {}) {
  // Системный администратор создаётся всегда при первом запуске,
  // независимо от SEED_DEMO_DATA. Существующий пароль не перезаписывается.
  const admin = ensureAdminAccount(db);

  // Демонстрационные отделы, сотрудники, табели и начисления — только при SEED_DEMO_DATA=true.
  if (!config.seedDemoData) {
    return {
      seeded: false,
      adminCreated: admin.created,
      adminStatus: admin.status,
      adminEmail: admin.adminEmail,
      reason: 'demo data seeding disabled (SEED_DEMO_DATA=false)'
    };
  }
  if (!force && hasSeedData(db)) {
    return {
      seeded: false,
      adminCreated: admin.created,
      adminStatus: admin.status,
      adminEmail: admin.adminEmail,
      reason: 'database already has employees'
    };
  }
  const settings = readSettings(db);
  const now = new Date().toISOString();
  const previousMonth = addMonths(currentMonth(), -1);
  const thisMonth = currentMonth();
  const today = todayISO();

  db.exec('BEGIN');
  try {
    const insertHoliday = db.prepare(
      'INSERT INTO holidays (date, name, is_working_day, created_at) VALUES (?, ?, 0, ?) ON CONFLICT(date) DO NOTHING'
    );
    for (const [date, name] of HOLIDAYS) insertHoliday.run(date, name, now);

    // Получаем или создаём отделы (идемпотентно)
    const insertDepartment = db.prepare(
      'INSERT INTO departments (name, color, created_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET color=excluded.color, head_employee_id=NULL'
    );
    const getDepartment = db.prepare('SELECT id FROM departments WHERE name = ?');
    const departmentIds = new Map();
    for (const [name, color] of DEPARTMENTS) {
      insertDepartment.run(name, color, now);
      const dept = getDepartment.get(name);
      departmentIds.set(name, dept?.id);
    }

    const insertEmployee = db.prepare(
      `INSERT INTO employees
       (employee_number, full_name, email, phone, position, department_id, hire_date, termination_date, status,
         employment_type, base_salary, hourly_rate, currency, tax_rate, payout_day, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'active', 'full', ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const getEmployee = db.prepare('SELECT id FROM employees WHERE employee_number = ?');
    const insertSalary = db.prepare(
      `INSERT INTO salary_history (employee_id, effective_date, base_salary, hourly_rate, currency, reason, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
    );
    const employeeIds = [];
    EMPLOYEES.forEach(([fullName, position, department, salary, hireDate, email, phone], index) => {
      const employeeNumber = `PAN-${String(index + 1).padStart(3, '0')}`;
      const deptId = departmentIds.get(department);
      insertEmployee.run(
        employeeNumber,
        fullName,
        email,
        phone,
        position,
        deptId,
        hireDate,
        salary,
        0, // hourly_rate defaults to 0 for existing employees
        settings.currency,
        13, // tax_rate
        settings.payoutDay,
        null, // notes
        now,
        now
      );
      const employee = getEmployee.get(employeeNumber);
      if (!employee) {
        throw new Error(`Employee not found after insert: ${employeeNumber}, department: ${department}, departmentId: ${departmentIds.get(department)}`);
      }
      const employeeId = employee.id;
      employeeIds.push(employeeId);
      // Salary history - insert if not exists for this date
      const existingSalary = db.prepare('SELECT id FROM salary_history WHERE employee_id = ? AND effective_date = ?').get(employeeId, hireDate);
      if (!existingSalary) {
        insertSalary.run(employeeId, hireDate, salary, 0, settings.currency, 'Первичный оклад', now);
      }
    });

    // Демо-учётная запись сотрудника. Существующий пароль не перезаписываем.
    const employeeHash = hashPassword(config.seedEmployeePassword);
    db.prepare(
      `INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at, updated_at)
       VALUES (?, ?, 'employee', ?, 1, 1, ?, ?)
       ON CONFLICT(email) DO NOTHING`
    ).run(config.seedEmployeeEmail, employeeHash, employeeIds[0], now, now);

    const insertEntry = db.prepare(
      `INSERT INTO timesheet_entries
       (employee_id, work_date, entry_type, hours, overtime_hours, start_time, end_time, comment, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    );
    const loadMonthHolidays = (month) => {
      const nextMonth = `${addMonths(month, 1)}-01`;
      return db.prepare('SELECT date, is_working_day FROM holidays WHERE date >= ? AND date < ?').all(`${month}-01`, nextMonth)
        .map((row) => ({ date: row.date, isWorkingDay: Boolean(row.is_working_day) }));
    };
    const seedWorkdays = (month, holidays) => {
      employeeIds.forEach((employeeId, index) => {
        const employee = EMPLOYEES[index];
        const hireDate = employee[4];
        for (const date of employeeWorkdays(month, hireDate, null, holidays)) {
          if (month === thisMonth && date > today) continue;
          let type = 'work';
          let hours = settings.workdayHours;
          let overtime = 0;
          let comment = null;
          if (month === previousMonth) {
            if (index === 2 && date >= `${month}-12` && date <= `${month}-16`) {
              type = 'vacation';
              hours = 0;
              comment = 'Ежегодный оплачиваемый отпуск';
            } else if (index === 6 && date >= `${month}-20` && date <= `${month}-22`) {
              type = 'sick';
              hours = 0;
              comment = 'Больничный лист';
            } else if (index === 9 && date === `${month}-07`) {
              type = 'absent';
              hours = 0;
              comment = 'Отсутствовал без уведомления';
            }
            if (type === 'work' && [1, 3, 7].includes(index) && date === `${month}-14`) {
              overtime = 2;
              comment = 'Релиз проекта';
            }
          }
          if (month === thisMonth) {
            if (index === 0 && (date === `${month}-12` || date === `${month}-13`)) {
              type = 'vacation';
              hours = 0;
              comment = 'Ежегодный оплачиваемый отпуск';
            }
            if (type === 'work' && index === 1 && date === `${month}-10`) {
              overtime = 3;
              comment = 'Миграция базы данных';
            }
          }
          const endHour = 9 + settings.workdayHours + overtime;
          insertEntry.run(
            employeeId,
            date,
            type,
            hours,
            overtime,
            type === 'work' ? '09:00' : null,
            type === 'work' ? `${String(Math.min(endHour, 23)).padStart(2, '0')}:00` : null,
            comment,
            now,
            now
          );
        }
        if (month === previousMonth && index === 5) {
          const saturday = `${month}-03`;
          insertEntry.run(employeeId, saturday, 'work', 4, 4, '10:00', '15:00', 'Работа в выходной день', now, now);
        }
      });
    };
    seedWorkdays(previousMonth, loadMonthHolidays(previousMonth));
    seedWorkdays(thisMonth, loadMonthHolidays(thisMonth));

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  try {
    generatePayroll(db, previousMonth, settings, { autoFillMissing: false, notes: 'Закрытие месяца' });
    setPayrollStatus(db, previousMonth, 'approved');
  } catch (error) {
    // Payroll generation is not critical for initial seed; the admin can recalculate manually.
    console.error('Seed payroll skipped:', error.message);
  }

  return {
    seeded: true,
    adminCreated: admin.created,
    adminStatus: admin.status,
    adminEmail: admin.adminEmail,
    employeeEmail: config.seedEmployeeEmail,
    previousMonth,
    thisMonth,
    workdays: workdaysOfMonth(thisMonth).length
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { openDatabase } = await import('../db/index.js');
  const db = openDatabase(config.dbPath);
  const result = seedDatabase(db);
  console.log(result);
  db.close();
}