export const DEPARTMENT_COLORS = [
  '#2F7D5B', '#4A7C9B', '#B7793C', '#8A6DA8', '#C05A4B',
  '#5B8C5A', '#C18B3E', '#6C7A89', '#3F7E77', '#A35D7A'
];

export function generateEmployeeNumber(db) {
  const rows = db.prepare("SELECT employee_number FROM employees WHERE employee_number LIKE 'PAN-%'").all();
  let max = 0;
  for (const row of rows) {
    const parsed = Number.parseInt(String(row.employee_number).slice(4), 10);
    if (Number.isFinite(parsed) && parsed > max) max = parsed;
  }
  return `PAN-${String(max + 1).padStart(3, '0')}`;
}

export function mapEmployeeRow(row) {
  if (!row) return null;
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    account: row.user_id ? {
      id: row.user_id,
      email: row.account_email,
      isActive: Boolean(row.account_active),
      mustChangePassword: Boolean(row.account_must_change),
      lastLoginAt: row.account_last_login
    } : null
  };
}

export function getEmployeeById(db, id) {
  const row = db.prepare(
    `SELECT e.*, d.name AS department_name, d.color AS department_color,
            u.id AS user_id, u.email AS account_email, u.is_active AS account_active,
            u.must_change_password AS account_must_change, u.last_login_at AS account_last_login
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN users u ON u.employee_id = e.id AND u.role = 'employee'
     WHERE e.id = ?`
  ).get(id);
  return mapEmployeeRow(row);
}

export function recordSalary(db, employeeId, baseSalary, currency, effectiveDate, reason, userId = null, hourlyRate = 0) {
  db.prepare(
    `INSERT INTO salary_history (employee_id, effective_date, base_salary, hourly_rate, currency, reason, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(employeeId, effectiveDate, baseSalary, hourlyRate, currency, reason, userId, new Date().toISOString());
}

export function salaryHistory(db, employeeId) {
  return db.prepare(
    `SELECT sh.*, u.email AS created_by_email
     FROM salary_history sh LEFT JOIN users u ON u.id = sh.created_by
     WHERE sh.employee_id = ? ORDER BY sh.effective_date DESC, sh.id DESC`
  ).all(employeeId).map((row) => ({
    id: row.id,
    effectiveDate: row.effective_date,
    baseSalary: row.base_salary,
    hourlyRate: row.hourly_rate,
    currency: row.currency,
    reason: row.reason,
    createdByEmail: row.created_by_email,
    createdAt: row.created_at
  }));
}
