import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { audit } from '../lib/audit.js';
import { googleStatus } from '../lib/google-sheets.js';
import { readSettings, writeSetting } from '../db/index.js';
import { bodyObject, bool, isoDate, numberInRange, oneOf, optionalText, text } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';
import { currentYear, todayISO } from '../lib/dates.js';

const upload = multer({ storage: multer.memoryStorage() });

const SETTING_MAP = {
  companyName: 'company_name',
  companyShort: 'company_short',
  companyTagline: 'company_tagline',
  currency: 'currency',
  workdayHours: 'workday_hours',
  overtimeMultiplier: 'overtime_multiplier',
  taxRate: 'tax_rate',
  sickPayPercent: 'sick_pay_percent',
  missingDaysPolicy: 'missing_days_policy',
  payoutDay: 'payout_day',
  timezone: 'timezone',
  payrollNote: 'payroll_note'
};

export function createSettingsRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const settings = readSettings(db);
    res.json({
      settings: {
        companyName: settings.companyName,
        companyShort: settings.companyShort,
        companyTagline: settings.companyTagline,
        currency: settings.currency,
        workdayHours: settings.workdayHours,
        overtimeMultiplier: settings.overtimeMultiplier,
        taxRate: settings.taxRate,
        sickPayPercent: settings.sickPayPercent,
        missingDaysPolicy: settings.missingDaysPolicy,
        payoutDay: settings.payoutDay,
        timezone: settings.timezone,
        payrollNote: settings.payrollNote
      },
      google: googleStatus(),
      version: config.version,
      legal: {
        dataStorage: 'Локальная база SQLite на сервере организации',
        sessions: 'Серверные сессии с защищёнными httpOnly-cookie',
        passwords: 'scrypt с индивидуальной солью'
      }
    });
  });

  router.patch('/', (req, res) => {
    const body = bodyObject(req.body);
    const updates = {};
    for (const [apiKey, dbKey] of Object.entries(SETTING_MAP)) {
      if (body[apiKey] !== undefined) updates[dbKey] = body[apiKey];
    }
    if (!Object.keys(updates).length) {
      res.json({ settings: readSettings(db) });
      return;
    }
    db.exec('BEGIN');
    try {
      for (const [key, value] of Object.entries(updates)) {
        try {
          writeSetting(db, key, value);
        } catch (error) {
          throw new HttpError(400, error.message, 'SETTING_INVALID', { key });
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    audit(db, req, { action: 'settings.updated', entity: 'settings', details: { keys: Object.keys(updates) } });
    res.json({ settings: readSettings(db) });
  });

  router.get('/holidays', (req, res) => {
    const year = req.query.year ? numberInRange(req.query.year, 'Год', 2000, 2100, { integer: true }) : currentYear();
    const holidays = db.prepare(
      'SELECT id, date, name, is_working_day FROM holidays WHERE date >= ? AND date <= ? ORDER BY date'
    ).all(`${year}-01-01`, `${year}-12-31`).map((row) => ({
      id: row.id,
      date: row.date,
      name: row.name,
      isWorkingDay: Boolean(row.is_working_day)
    }));
    res.json({ year, holidays });
  });

  router.post('/holidays', (req, res) => {
    const body = bodyObject(req.body);
    const date = isoDate(body.date, 'Дата');
    const name = text(body.name, 'Название', { min: 2, max: 120 });
    const isWorkingDay = bool(body.isWorkingDay, false);
    const existing = db.prepare('SELECT id FROM holidays WHERE date = ?').get(date);
    if (existing) throw new HttpError(409, 'На эту дату уже настроен календарь', 'HOLIDAY_EXISTS');
    const result = db.prepare(
      'INSERT INTO holidays (date, name, is_working_day, created_at) VALUES (?, ?, ?, ?)'
    ).run(date, name, isWorkingDay ? 1 : 0, new Date().toISOString());
    const id = Number(result.lastInsertRowid);
    audit(db, req, {
      action: 'calendar.day_updated',
      entity: 'holiday',
      entityId: id,
      details: { date, name, isWorkingDay }
    });
    res.status(201).json({ holiday: { id, date, name, isWorkingDay } });
  });

  router.delete('/holidays/:id', (req, res) => {
    const id = Number(req.params.id);
    const holiday = db.prepare('SELECT * FROM holidays WHERE id = ?').get(id);
    if (!holiday) throw new HttpError(404, 'Дата не найдена', 'NOT_FOUND');
    db.prepare('DELETE FROM holidays WHERE id = ?').run(id);
    audit(db, req, {
      action: 'calendar.day_removed',
      entity: 'holiday',
      entityId: id,
      details: { date: holiday.date }
    });
    res.json({ ok: true });
  });

  router.get('/backup', (req, res) => {
    const backupsDir = path.join(config.dataDir, 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `panda-backup-${timestamp}.db`;
    const filePath = path.join(backupsDir, fileName);
    db.exec(`VACUUM INTO '${filePath.replace(/'/g, "''")}'`);
    const buffer = fs.readFileSync(filePath);
    fs.unlinkSync(filePath);
    audit(db, req, {
      action: 'settings.backup_downloaded',
      entity: 'system',
      details: { fileName, size: buffer.length }
    });
    res.setHeader('Content-Type', 'application/vnd.sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  });

  router.post('/restore', upload.single('backup'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Файл не передан', 'FILE_REQUIRED');
    const header = req.file.buffer.subarray(0, 16).toString('latin1');
    if (!header.startsWith('SQLite format 3')) {
      throw new HttpError(400, 'Некорректный файл резервной копии', 'BACKUP_INVALID');
    }
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `restore-${timestamp}.db`;
    const filePath = path.join(config.dataDir, 'backups', fileName);
    fs.writeFileSync(filePath, req.file.buffer);
    fs.copyFileSync(filePath, config.dbPath);
    audit(db, req, { action: 'settings.restored', entity: 'system', details: { fileName } });
    res.json({ restored: true, from: fileName });
  });

  return router;
}
