import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from '../server/db/index.js';
import { seedDatabase } from '../server/db/seed.js';
import { seedDemoDatabase } from '../server/db/seed-demo.js';
import { resetAdminPassword } from '../server/lib/admin-account.js';
import { hashPassword, verifyPassword } from '../server/lib/auth.js';
import { config } from '../server/config.js';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const originalConfig = { ...config };

const ADMIN_EMAIL = 'admin@example.test';
const ADMIN_PASSWORD = 'TestAdminPassword123';
const EMPLOYEE_EMAIL = 'employee@example.test';

function configure({ seedDemoData, adminEmail = ADMIN_EMAIL, adminPassword = ADMIN_PASSWORD }) {
  config.seedDemoData = seedDemoData;
  config.seedAdminEmail = adminEmail;
  config.seedAdminPassword = adminPassword;
  config.seedEmployeeEmail = EMPLOYEE_EMAIL;
  config.seedEmployeePassword = 'TestEmployeePassword123';
}

function count(db, table) {
  return db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
}

function getAdmin(db) {
  return db.prepare("SELECT * FROM users WHERE role = 'admin'").get();
}

afterEach(() => {
  Object.assign(config, originalConfig);
});

test('SEED_DEMO_DATA=false creates only the administrator', () => {
  configure({ seedDemoData: false });
  const db = openDatabase(':memory:');
  try {
    const result = seedDatabase(db);

    assert.equal(result.seeded, false);
    assert.equal(result.adminCreated, true);
    assert.equal(result.adminEmail, ADMIN_EMAIL);

    const admin = getAdmin(db);
    assert.ok(admin);
    assert.equal(admin.email, ADMIN_EMAIL);
    assert.equal(admin.employee_id, null);
    assert.equal(admin.is_active, 1);
    assert.equal(admin.must_change_password, 1);
    assert.equal(verifyPassword(ADMIN_PASSWORD, admin.password_hash), true);

    assert.equal(count(db, 'users'), 1);
    assert.equal(count(db, 'employees'), 0);
    assert.equal(count(db, 'departments'), 0);
    assert.equal(count(db, 'timesheet_entries'), 0);
    assert.equal(count(db, 'payroll_periods'), 0);
  } finally {
    db.close();
  }
});

test('force does not bypass SEED_DEMO_DATA=false', () => {
  configure({ seedDemoData: false });
  const db = openDatabase(':memory:');
  try {
    const result = seedDatabase(db, { force: true });

    assert.equal(result.seeded, false);
    assert.equal(result.adminCreated, true);
    assert.equal(count(db, 'employees'), 0);
    assert.equal(count(db, 'timesheet_entries'), 0);
    assert.equal(count(db, 'payroll_periods'), 0);
  } finally {
    db.close();
  }
});

test('a repeated run does not change the existing administrator password or create a duplicate', () => {
  configure({ seedDemoData: false });
  const db = openDatabase(':memory:');
  try {
    seedDatabase(db);
    const admin = getAdmin(db);
    const customHash = hashPassword('ChangedAdminPassword123');
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(customHash, admin.id);

    const result = seedDatabase(db);

    assert.equal(result.seeded, false);
    assert.equal(result.adminCreated, false);
    assert.equal(result.adminStatus, 'exists');

    const after = getAdmin(db);
    assert.equal(after.password_hash, customHash);
    assert.equal(verifyPassword('ChangedAdminPassword123', after.password_hash), true);
    assert.equal(verifyPassword(ADMIN_PASSWORD, after.password_hash), false);
    assert.equal(count(db, 'users'), 1);
  } finally {
    db.close();
  }
});

test('existing employees and business data are preserved', () => {
  configure({ seedDemoData: false });
  const db = openDatabase(':memory:');
  try {
    const now = new Date().toISOString();
    const department = db.prepare(
      'INSERT INTO departments (name, color, created_at) VALUES (?, ?, ?)'
    ).run('Отдел клиента', '#123456', now);
    db.prepare(
      `INSERT INTO employees
       (employee_number, full_name, position, department_id, hire_date, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run('REAL-001', 'Реальный Сотрудник', 'Инженер', department.lastInsertRowid, '2024-01-01', now, now);

    const result = seedDatabase(db);

    assert.equal(result.adminCreated, true);
    assert.equal(count(db, 'employees'), 1);
    assert.equal(count(db, 'departments'), 1);
    assert.equal(count(db, 'timesheet_entries'), 0);
    const employee = db.prepare('SELECT * FROM employees WHERE employee_number = ?').get('REAL-001');
    assert.equal(employee.full_name, 'Реальный Сотрудник');
    assert.equal(employee.status, 'active');
  } finally {
    db.close();
  }
});

test('SEED_DEMO_DATA=true seeds demo data once and keeps the administrator password', () => {
  configure({ seedDemoData: true });
  const db = openDatabase(':memory:');
  try {
    const first = seedDatabase(db);
    assert.equal(first.seeded, true);
    assert.equal(first.adminCreated, true);
    assert.ok(count(db, 'employees') > 0);
    assert.equal(count(db, 'users'), 2);

    const adminBefore = getAdmin(db);
    const usersBefore = count(db, 'users');
    const employeesBefore = count(db, 'employees');

    const second = seedDatabase(db);

    assert.equal(second.seeded, false);
    assert.equal(second.reason, 'database already has employees');
    assert.equal(count(db, 'users'), usersBefore);
    assert.equal(count(db, 'employees'), employeesBefore);
    assert.equal(getAdmin(db).password_hash, adminBefore.password_hash);
  } finally {
    db.close();
  }
});

test('disabling demo seeding does not change employee passwords', () => {
  configure({ seedDemoData: true });
  const db = openDatabase(':memory:');
  try {
    seedDatabase(db);
    const employeeBefore = db.prepare("SELECT * FROM users WHERE role = 'employee'").get();
    assert.ok(employeeBefore);

    configure({ seedDemoData: false });
    seedDatabase(db);

    const employeeAfter = db.prepare("SELECT * FROM users WHERE role = 'employee'").get();
    assert.equal(employeeAfter.password_hash, employeeBefore.password_hash);
    assert.equal(verifyPassword('TestEmployeePassword123', employeeAfter.password_hash), true);
  } finally {
    db.close();
  }
});

test('DEMO seeding still creates demo accounts and demo data', () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'demo';
  configure({ seedDemoData: true });
  const db = openDatabase(':memory:');
  try {
    const result = seedDemoDatabase(db, { force: false });

    assert.equal(result.seeded, true);
    assert.equal(getAdmin(db).email, ADMIN_EMAIL);
    assert.equal(count(db, 'users'), 2);
    assert.ok(count(db, 'employees') > 0);
    assert.ok(count(db, 'timesheet_entries') > 0);
  } finally {
    db.close();
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test('explicit reset updates the administrator only and requires a password change', () => {
  configure({ seedDemoData: true });
  const db = openDatabase(':memory:');
  try {
    seedDatabase(db);
    const employeeBefore = db.prepare("SELECT * FROM users WHERE role = 'employee'").get();
    const admin = getAdmin(db);
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(hashPassword('OldAdminPassword123'), admin.id);

    configure({ seedDemoData: false });
    const result = resetAdminPassword(db);

    assert.equal(result.ok, true);
    assert.equal(result.status, 'reset');
    const after = getAdmin(db);
    assert.equal(after.email, ADMIN_EMAIL);
    assert.equal(after.must_change_password, 1);
    assert.equal(verifyPassword(ADMIN_PASSWORD, after.password_hash), true);
    assert.equal(verifyPassword('OldAdminPassword123', after.password_hash), false);
    assert.equal(count(db, 'users'), 2);

    const employeeAfter = db.prepare("SELECT * FROM users WHERE role = 'employee'").get();
    assert.equal(employeeAfter.password_hash, employeeBefore.password_hash);
  } finally {
    db.close();
  }
});

test('explicit reset can create the administrator for initial setup', () => {
  configure({ seedDemoData: false });
  const db = openDatabase(':memory:');
  try {
    const result = resetAdminPassword(db, { createIfMissing: true });

    assert.equal(result.ok, true);
    assert.equal(result.status, 'created');
    const admin = getAdmin(db);
    assert.ok(admin);
    assert.equal(admin.must_change_password, 1);
    assert.equal(verifyPassword(ADMIN_PASSWORD, admin.password_hash), true);
    assert.equal(count(db, 'users'), 1);
    assert.equal(count(db, 'employees'), 0);
  } finally {
    db.close();
  }
});

test('production environment with SEED_DEMO_DATA=false creates the administrator without demo data', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'panda-seed-prod-'));
  const dbPath = path.join(tempDir, 'panda.db');
  const runnerPath = path.join(tempDir, 'run-seed.mjs');
  const dbModuleUrl = pathToFileURL(path.join(projectRoot, 'server', 'db', 'index.js')).href;
  const seedModuleUrl = pathToFileURL(path.join(projectRoot, 'server', 'db', 'seed.js')).href;

  fs.writeFileSync(
    runnerPath,
    `import { openDatabase } from ${JSON.stringify(dbModuleUrl)};
import { seedDatabase } from ${JSON.stringify(seedModuleUrl)};
const db = openDatabase(process.env.DB_PATH);
try {
  console.log(JSON.stringify(seedDatabase(db)));
} finally {
  db.close();
}
`,
    'utf8'
  );

  try {
    const output = execFileSync(process.execPath, [runnerPath], {
      cwd: projectRoot,
      encoding: 'utf8',
      env: {
        ...process.env,
        NODE_ENV: 'production',
        DB_PATH: dbPath,
        DATA_DIR: tempDir,
        PORT: '0',
        COOKIE_SECURE: 'false',
        TRUST_PROXY: 'false',
        ADMIN_EMAIL: ADMIN_EMAIL,
        ADMIN_PASSWORD: ADMIN_PASSWORD,
        EMPLOYEE_PASSWORD: '',
        SEED_DEMO_DATA: 'false'
      }
    });

    const result = JSON.parse(output.trim().split(/\r?\n/).pop());
    assert.equal(result.seeded, false);
    assert.equal(result.adminCreated, true);
    assert.equal(result.adminEmail, ADMIN_EMAIL);

    const db = openDatabase(dbPath);
    try {
      const admin = getAdmin(db);
      assert.ok(admin);
      assert.equal(admin.email, ADMIN_EMAIL);
      assert.equal(admin.must_change_password, 1);
      assert.equal(verifyPassword(ADMIN_PASSWORD, admin.password_hash), true);
      assert.equal(count(db, 'users'), 1);
      assert.equal(count(db, 'employees'), 0);
      assert.equal(count(db, 'timesheet_entries'), 0);
      assert.equal(count(db, 'payroll_periods'), 0);
    } finally {
      db.close();
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
