import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { config } from '../config.js';
import { hashPassword } from '../lib/auth.js';
import { addMonths, currentMonth, employeeWorkdays, todayISO, workdaysOfMonth } from '../lib/dates.js';
import { generatePayroll, setPayrollStatus } from '../lib/payroll-service.js';
import { readSettings } from '../db/index.js';

/**
 * Демо-данные для презентации клиенту
 * Минимальный набор: 3 отдела, 5 сотрудников, 2 месяца табеля, зарплата, отпуска, больничные
 */

const DEMO_DEPARTMENTS = [
  ['Управление', '#2F7D5B'],
  ['Разработка', '#4A7C9B'],
  ['Дизайн', '#8A6DA8'],
];

const DEMO_EMPLOYEES = [
  ['Иван Петров', 'Senior Frontend-разработчик', 'Разработка', 180000, '2023-01-15', 'ivan.petrov@demo.ru', '+7 900 111-22-33'],
  ['Мария Сидорова', 'UX/UI-дизайнер', 'Дизайн', 150000, '2023-03-20', 'maria.sidrova@demo.ru', '+7 900 222-33-44'],
  ['Алексей Волков', 'Backend-разработчик', 'Разработка', 190000, '2022-11-10', 'alex.volkov@demo.ru', '+7 900 333-44-55'],
  ['Елена Козлова', 'HR-менеджер', 'Управление', 120000, '2024-02-01', 'elena.kozlova@demo.ru', '+7 900 444-55-66'],
  ['Дмитрий Орлов', 'Team Lead Разработки', 'Разработка', 220000, '2022-06-01', 'dmitry.orlov@demo.ru', '+7 900 555-66-77'],
];

const DEMO_HOLIDAYS = [
  ...['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08']
    .map((date) => [date, 'Новогодние каникулы']),
  ['2026-02-23', 'День защитника Отечества'],
  ['2026-03-08', 'Международный женский день'],
  ['2026-05-01', 'Праздник Весны и Труда'],
  ['2026-05-09', 'День Победы'],
  ['2026-06-12', 'День России'],
  ['2026-11-04', 'День народного единства'],
];

function isSeeded(db) {
  return db.prepare('SELECT COUNT(*) AS count FROM users').get().count > 0;
}

export function seedDemoDatabase(db, { force = false } = {}) {
  // Демо-данные не должны создаваться в production ни при каких условиях
  if (process.env.NODE_ENV === 'production') {
    return { seeded: false, reason: 'demo seeding disabled in production' };
  }
  if (!force && isSeeded(db)) {
    return { seeded: false, reason: 'database already has users' };
  }
  
  // Если force=true, очищаем демо-данные перед перезапуском (в правильном порядке для FK)
  if (force) {
    // Получаем ID демо-сотрудников перед удалением
    const demoEmployeeIds = db.prepare("SELECT id FROM employees WHERE employee_number LIKE 'DEMO-%'").all().map(r => r.id);
    
    // Сначала дочерние таблицы
    db.exec("DELETE FROM feedback WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@demo.ru' OR email LIKE 'demo-%@%')");
    
    // payroll_items для демо-сотрудников (любые периоды) - используем prepare/run для параметров
    if (demoEmployeeIds.length > 0) {
      const placeholders = demoEmployeeIds.map(() => '?').join(',');
      db.prepare(`DELETE FROM payroll_items WHERE employee_id IN (${placeholders})`).run(...demoEmployeeIds);
    }
    
    // payroll_items и periods для конкретных месяцев
    db.prepare('DELETE FROM payroll_items WHERE period_id IN (SELECT id FROM payroll_periods WHERE period IN (?, ?))')
      .run(addMonths(currentMonth(), -1), currentMonth());
    db.prepare('DELETE FROM payroll_periods WHERE period IN (?, ?)')
      .run(addMonths(currentMonth(), -1), currentMonth());
    
    db.exec("DELETE FROM timesheet_entries WHERE employee_id IN (SELECT id FROM employees WHERE employee_number LIKE 'DEMO-%')");
    db.exec("DELETE FROM salary_history WHERE employee_id IN (SELECT id FROM employees WHERE employee_number LIKE 'DEMO-%')");
    db.prepare('DELETE FROM users WHERE email IN (?, ?)')
      .run(config.seedAdminEmail, config.seedEmployeeEmail);
    
    // Потом родительские
    db.exec("DELETE FROM employees WHERE employee_number LIKE 'DEMO-%'");
    db.prepare('DELETE FROM departments WHERE name IN (?, ?, ?)')
      .run('Управление', 'Разработка', 'Дизайн');
    db.exec("DELETE FROM holidays WHERE date IN (SELECT date FROM holidays WHERE name LIKE '%2026%' OR name LIKE '%2027%')");
  }
  
  const settings = readSettings(db);
  const now = new Date().toISOString();
  const previousMonth = addMonths(currentMonth(), -1); // Октябрь 2026
  const thisMonth = currentMonth(); // Ноябрь 2026
  const today = todayISO();

  db.exec('BEGIN');
  try {
    // Праздники
    const insertHoliday = db.prepare(
      'INSERT INTO holidays (date, name, is_working_day, created_at) VALUES (?, ?, 0, ?) ON CONFLICT(date) DO NOTHING'
    );
    for (const [date, name] of DEMO_HOLIDAYS) insertHoliday.run(date, name, now);

    // Отделы
    const insertDepartment = db.prepare(
      'INSERT INTO departments (name, color, created_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET color=excluded.color, head_employee_id=NULL'
    );
    const getDepartment = db.prepare('SELECT id FROM departments WHERE name = ?');
    const departmentIds = new Map();
    for (const [name, color] of DEMO_DEPARTMENTS) {
      insertDepartment.run(name, color, now);
      const dept = getDepartment.get(name);
      departmentIds.set(name, dept?.id);
    }

    // Сотрудники
    const insertEmployee = db.prepare(
      `INSERT INTO employees
       (employee_number, full_name, email, phone, position, department_id, hire_date, termination_date, status,
         employment_type, base_salary, hourly_rate, currency, tax_rate, payout_day, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'active', 'full', ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(employee_number) DO UPDATE SET
         full_name=excluded.full_name, email=excluded.email, phone=excluded.phone, position=excluded.position,
         department_id=excluded.department_id, hire_date=excluded.hire_date,
         employment_type=excluded.employment_type, base_salary=excluded.base_salary,
         hourly_rate=excluded.hourly_rate, currency=excluded.currency, tax_rate=excluded.tax_rate, payout_day=excluded.payout_day,
         notes=excluded.notes, updated_at=excluded.updated_at`
    );
    const getEmployee = db.prepare('SELECT id FROM employees WHERE employee_number = ?');
    const insertSalary = db.prepare(
      `INSERT INTO salary_history (employee_id, effective_date, base_salary, hourly_rate, currency, reason, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`
    );
    const employeeIds = [];
    DEMO_EMPLOYEES.forEach(([fullName, position, department, salary, hireDate, email, phone], index) => {
      const employeeNumber = `DEMO-${String(index + 1).padStart(3, '0')}`;
      insertEmployee.run(
        employeeNumber,
        fullName,
        email,
        phone,
        position,
        departmentIds.get(department),
        hireDate,
        salary,
        0, // hourly_rate defaults to 0
        settings.currency,
        13, // tax_rate
        settings.payoutDay,
        null, // notes
        now,
        now
      );
      const employee = getEmployee.get(employeeNumber);
      const employeeId = employee?.id;
      employeeIds.push(employeeId);
      // История окладов
      const existingSalary = db.prepare('SELECT id FROM salary_history WHERE employee_id = ? AND effective_date = ?').get(employeeId, hireDate);
      if (!existingSalary) {
        insertSalary.run(employeeId, hireDate, salary, 0, settings.currency, 'Первичный оклад', now);
      }
    });

    // Пользователи: админ + сотрудник (привязан к Ивану Петрова = employeeIds[0])
    const adminHash = hashPassword(config.seedAdminPassword);
    const employeeHash = hashPassword(config.seedEmployeePassword);
    
    db.prepare(
      `INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at, updated_at)
       VALUES (?, ?, 'admin', NULL, 1, 0, ?, ?)
       ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, updated_at=excluded.updated_at`
    ).run(config.seedAdminEmail, adminHash, now, now);
    
    db.prepare(
      `INSERT INTO users (email, password_hash, role, employee_id, is_active, must_change_password, created_at, updated_at)
       VALUES (?, ?, 'employee', ?, 1, 0, ?, ?)
       ON CONFLICT(email) DO UPDATE SET password_hash=excluded.password_hash, employee_id=excluded.employee_id, updated_at=excluded.updated_at`
    ).run(config.seedEmployeeEmail, employeeHash, employeeIds[0], now, now);

    // Табель: предыдущий месяц (октябрь) + текущий (ноябрь)
    const insertEntry = db.prepare(
      `INSERT INTO timesheet_entries
       (employee_id, work_date, entry_type, hours, overtime_hours, start_time, end_time, comment, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
       ON CONFLICT(employee_id, work_date) DO UPDATE SET
         entry_type=excluded.entry_type, hours=excluded.hours, overtime_hours=excluded.overtime_hours,
         start_time=excluded.start_time, end_time=excluded.end_time, comment=excluded.comment,
         updated_at=excluded.updated_at`
    );
    
    const loadMonthHolidays = (month) => {
      const nextMonth = `${addMonths(month, 1)}-01`;
      return db.prepare('SELECT date, is_working_day FROM holidays WHERE date >= ? AND date < ?').all(`${month}-01`, nextMonth)
        .map((row) => ({ date: row.date, isWorkingDay: Boolean(row.is_working_day) }));
    };

    const seedWorkdays = (month, holidays) => {
      employeeIds.forEach((employeeId, index) => {
        const employee = DEMO_EMPLOYEES[index];
        const hireDate = employee[4];
        for (const date of employeeWorkdays(month, hireDate, null, holidays)) {
          if (month === thisMonth && date > today) continue;
          
          let type = 'work';
          let hours = settings.workdayHours;
          let overtime = 0;
          let comment = null;

          // Сценарии для демонстрации:
          if (month === previousMonth) {
            // Иван Петров (0) - отпуск 12-16 октября
            if (index === 0 && date >= `${month}-12` && date <= `${month}-16`) {
              type = 'vacation'; hours = 0; comment = 'Ежегодный оплачиваемый отпуск';
            }
            // Мария Сидорова (1) - больничный 20-22 октября
            else if (index === 1 && date >= `${month}-20` && date <= `${month}-22`) {
              type = 'sick'; hours = 0; comment = 'Больничный лист';
            }
            // Алексей Волков (2) - переработка 14 октября
            else if (index === 2 && date === `${month}-14`) {
              overtime = 3; comment = 'Релиз версии 2.0';
            }
            // Елена Козлова (3) - отсутствие 7 октября
            else if (index === 3 && date === `${month}-07`) {
              type = 'absent'; hours = 0; comment = 'Отсутствовала без уведомления';
            }
            // Дмитрий Орлов (4) - переработка 10 октября
            else if (index === 4 && date === `${month}-10`) {
              overtime = 2; comment = 'Код-ревью';
            }
          }
          
          if (month === thisMonth) {
            // Иван Петров - отпуск 12-13 ноября
            if (index === 0 && (date === `${month}-12` || date === `${month}-13`)) {
              type = 'vacation'; hours = 0; comment = 'Ежегодный оплачиваемый отпуск';
            }
            // Мария - переработка 10 ноября
            else if (index === 1 && date === `${month}-10`) {
              overtime = 2; comment = 'Дизайн-система';
            }
            // Алексей - переработка 15 ноября
            else if (index === 2 && date === `${month}-15`) {
              overtime = 4; comment = 'Миграция БД';
            }
          }

          const endHour = 9 + settings.workdayHours + overtime;
          insertEntry.run(
            employeeId, date, type, hours, overtime,
            type === 'work' ? '09:00' : null,
            type === 'work' ? `${String(Math.min(endHour, 23)).padStart(2, '0')}:00` : null,
            comment, now, now
          );
        }
        // Работа в субботу для демо (только октябрь, Дмитрий Орлов)
        if (month === previousMonth && index === 4) {
          const saturday = `${month}-03`;
          insertEntry.run(employeeId, saturday, 'work', 6, 6, '10:00', '17:00', 'Деплой на прод', now, now);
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

  // Генерация зарплаты за прошлый месяц + утверждение
  try {
    generatePayroll(db, previousMonth, settings, { autoFillMissing: false, notes: 'Закрытие октября' });
    setPayrollStatus(db, previousMonth, 'approved');
    // Текущий месяц в черновике (показать процесс)
    generatePayroll(db, thisMonth, settings, { autoFillMissing: true, notes: 'Черновик ноября' });
  } catch (error) {
    console.error('Demo payroll generation skipped:', error.message);
  }

  return {
    seeded: true,
    adminEmail: config.seedAdminEmail,
    employeeEmail: config.seedEmployeeEmail,
    previousMonth,
    thisMonth,
    workdays: workdaysOfMonth(thisMonth).length,
    employees: DEMO_EMPLOYEES.length,
    departments: DEMO_DEPARTMENTS.length
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { openDatabase } = await import('../db/index.js');
  const db = openDatabase(config.dbPath);
  const result = seedDemoDatabase(db, { force: true });
  console.log('✅ DEMO-сидинг завершён:', result);
  db.close();
}