import express from 'express';
import multer from 'multer';
import { audit } from '../lib/audit.js';
import { readSettings } from '../db/index.js';
import { buildReport, employeeTemplate, accrualsTemplate, reportToCsv, reportToExcel, timesheetTemplate } from '../lib/exporter.js';
import {
  importAccrualsFromFile,
  importEmployeesFromFile,
  importTimesheetFromFile
} from '../lib/importer.js';
import {
  exportReportToGoogle,
  googleStatus,
  importEmployeesFromGoogle,
  testGoogleConnection
} from '../lib/google-sheets.js';
import { bodyObject, month as monthField, optionalText, oneOf } from '../lib/validate.js';
import { HttpError } from '../lib/errors.js';
import { monthLabel, currentMonth } from '../lib/dates.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const name = String(file.originalname || '').toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.csv') && !name.endsWith('.xlsm')) {
      callback(new HttpError(400, 'Поддерживаются файлы Excel (.xlsx) и CSV (.csv)', 'INVALID_FILE_TYPE'));
      return;
    }
    callback(null, true);
  }
});

function normalizeSpreadsheetId(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match ? match[1] : raw;
}

function sendFile(res, buffer, { fileBase, extension, contentType }) {
  const fileName = `${fileBase}.${extension}`;
  res.setHeader('Content-Type', contentType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${fileBase.replace(/[^a-zA-Z0-9-_]/g, '-')}.${extension}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
  );
  res.setHeader('Content-Length', buffer.length);
  res.send(buffer);
}

export function createReportsRouter(db) {
  const router = express.Router();

  router.get('/export', async (req, res) => {
    const settings = readSettings(db);
    const type = oneOf(req.query.type || 'timesheet', 'Тип отчёта', ['timesheet', 'payroll', 'employees']);
    const format = oneOf(req.query.format || 'xlsx', 'Формат', ['xlsx', 'csv']);
    const month = type === 'employees' ? null : monthField(req.query.month || new Date().toISOString().slice(0, 7));
    const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
    const report = buildReport(db, type, month, settings, { departmentId });
    const extension = format === 'xlsx' ? 'xlsx' : 'csv';
    const suffix = month ? `${month}` : 'all';
    const buffer = format === 'xlsx' ? await reportToExcel(report) : Buffer.from(reportToCsv(report), 'utf8');
    audit(db, req, {
      action: 'report.exported',
      entity: 'report',
      entityId: `${type}:${suffix}`,
      details: { type, format, month, departmentId }
    });
    sendFile(res, buffer, {
      fileBase: `${report.fileBase}-${suffix}`,
      extension,
      contentType: format === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8'
    });
  });

  router.get('/template/employees', async (req, res) => {
    const buffer = await employeeTemplate();
    sendFile(res, buffer, {
      fileBase: 'panda-import-employees-template',
      extension: 'xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  });

  router.get('/template/timesheet', async (req, res) => {
    const buffer = await timesheetTemplate();
    sendFile(res, buffer, {
      fileBase: 'panda-import-timesheet-template',
      extension: 'xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  });

  router.get('/template/accruals', async (req, res) => {
    const buffer = await accrualsTemplate();
    sendFile(res, buffer, {
      fileBase: 'panda-import-accruals-template',
      extension: 'xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
  });

  router.post('/import/employees', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Файл не передан', 'FILE_REQUIRED');
    const settings = readSettings(db);
    const result = await importEmployeesFromFile(db, req.file, settings, req.user.id);
    audit(db, req, {
      action: 'employees.imported',
      entity: 'employee',
      details: {
        fileName: req.file.originalname,
        total: result.total,
        created: result.created,
        skipped: result.skipped,
        errors: result.errors.length
      }
    });
    res.json(result);
  });

  router.post('/import/timesheet', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Файл не передан', 'FILE_REQUIRED');
    const settings = readSettings(db);
    const month = req.body?.month ? monthField(req.body.month) : null;
    const result = await importTimesheetFromFile(db, req.file, settings, req.user.id, { month });
    audit(db, req, {
      action: 'timesheet.imported',
      entity: 'timesheet_entry',
      details: {
        fileName: req.file.originalname,
        month,
        total: result.total,
        created: result.created,
        updated: result.updated,
        skipped: result.skipped,
        errors: result.errors.length
      }
    });
    res.json(result);
  });

  router.post('/import/accruals', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Файл не передан', 'FILE_REQUIRED');
    const settings = readSettings(db);
    const month = monthField(req.body?.month || currentMonth());
    const result = await importAccrualsFromFile(db, req.file, settings, req.user.id, { month });
    audit(db, req, {
      action: 'payroll.accruals_imported',
      entity: 'payroll_period',
      entityId: month,
      details: {
        fileName: req.file.originalname,
        month,
        total: result.total,
        updated: result.updated,
        skipped: result.skipped,
        errors: result.errors.length
      }
    });
    res.json(result);
  });

  router.get('/google/status', (req, res) => {
    res.json(googleStatus());
  });

  router.post('/google/test', async (req, res) => {
    const result = await testGoogleConnection();
    res.json(result);
  });

  router.post('/google/export', async (req, res) => {
    const body = bodyObject(req.body || {});
    const settings = readSettings(db);
    const type = oneOf(body.type || 'timesheet', 'Тип отчёта', ['timesheet', 'payroll', 'employees']);
    const month = type === 'employees'
      ? (body.month ? monthField(body.month) : null)
      : monthField(body.month || new Date().toISOString().slice(0, 7));
    const spreadsheetId = normalizeSpreadsheetId(body.spreadsheetId);
    const result = await exportReportToGoogle(db, {
      type,
      month,
      spreadsheetId,
      sheetName: optionalText(body.sheetName, 'Имя листа', 90),
      shareWith: optionalText(body.shareWith, 'Email для доступа', 200),
      settings,
      departmentId: body.departmentId ? Number(body.departmentId) : null
    });
    audit(db, req, {
      action: 'report.google_exported',
      entity: 'report',
      entityId: result.spreadsheetId,
      details: { type, month, sheetName: result.sheetName, created: result.created }
    });
    res.json({
      ...result,
      message: result.created
        ? `Создана Google-таблица «${month ? monthLabel(month) : 'Сотрудники'}». ${result.sharedWith ? `Доступ выдан: ${result.sharedWith}.` : 'Не забудьте выдать доступ к таблице.'}`
        : 'Данные выгружены в Google-таблицу.'
    });
  });

  router.post('/google/import-employees', async (req, res) => {
    const body = bodyObject(req.body || {});
    const settings = readSettings(db);
    const result = await importEmployeesFromGoogle(db, {
      spreadsheetId: normalizeSpreadsheetId(body.spreadsheetId),
      rangeName: optionalText(body.range, 'Диапазон', 100) || 'A1:Z1000',
      settings,
      userId: req.user.id
    });
    audit(db, req, {
      action: 'employees.google_imported',
      entity: 'employee',
      details: { total: result.total, created: result.created, skipped: result.skipped }
    });
    res.json(result);
  });

  return router;
}
