import { openDatabase } from './index.js';
import { config } from '../config.js';

const db = openDatabase(config.dbPath);

console.log('Очистка демо-данных...');

// Получаем ID демо-сотрудников
const demoEmployees = db.prepare("SELECT id FROM employees WHERE employee_number LIKE 'PAN-%'").all();
const demoEmployeeIds = demoEmployees.map(e => e.id);

if (demoEmployeeIds.length === 0) {
  console.log('Демо-сотрудники не найдены.');
} else {
  const placeholders = demoEmployeeIds.map(() => '?').join(',');
  
  // 1. Сначала удаляем связанные записи (child tables)
  
  // payroll_items (RESTRICT на employee_id - нужно удалить сначала)
  const deletedPayrollItems = db.prepare(`DELETE FROM payroll_items WHERE employee_id IN (${placeholders})`).run(...demoEmployeeIds);
  console.log(`Удалено позиций зарплаты: ${deletedPayrollItems.changes}`);
  
  // salary_history (CASCADE - удалится автоматически, но сделаем явно)
  const deletedSalaryHistory = db.prepare(`DELETE FROM salary_history WHERE employee_id IN (${placeholders})`).run(...demoEmployeeIds);
  console.log(`Удалено записей истории окладов: ${deletedSalaryHistory.changes}`);
  
  // timesheet_entries (CASCADE)
  const deletedTimesheets = db.prepare(`DELETE FROM timesheet_entries WHERE employee_id IN (${placeholders})`).run(...demoEmployeeIds);
  console.log(`Удалено табельных записей: ${deletedTimesheets.changes}`);
  
  // 2. Удаляем самих демо-сотрудников
  const deletedEmployees = db.prepare(`DELETE FROM employees WHERE employee_number LIKE 'PAN-%'`).run();
  console.log(`Удалено сотрудников: ${deletedEmployees.changes}`);
}

// 3. Удаляем демо-пользователей (users.employee_id = SET NULL)
const deletedUsers = db.prepare("DELETE FROM users WHERE email LIKE '%@panda.ru'").run();
console.log(`Удалено пользователей: ${deletedUsers.changes}`);

// 4. Удаляем сессии демо-пользователей (CASCADE на user_id)
const deletedSessions = db.prepare("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@panda.ru')").run();
console.log(`Удалено сессий: ${deletedSessions.changes}`);

// 5. Удаляем демо-периоды зарплаты
const deletedPeriods = db.prepare("DELETE FROM payroll_periods WHERE period = '2026-10'").run();
console.log(`Удалено периодов зарплаты: ${deletedPeriods.changes}`);

// 6. Очищаем аудит демо-пользователей (SET NULL на user_id)
const deletedAudit = db.prepare("DELETE FROM audit_log WHERE user_id IN (SELECT id FROM users WHERE email LIKE '%@panda.ru')").run();
console.log(`Удалено записей аудита: ${deletedAudit.changes}`);

console.log('✅ Очистка завершена. База готова для чистой поставки.');

db.close();