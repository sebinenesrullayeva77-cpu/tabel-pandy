import ExcelJS from 'exceljs';
import { getEmployeesForMonth, getTimesheetData } from './timesheet-service.js';
import { getPayroll } from './payroll-service.js';
import { formatRuDate, monthBounds, monthLabel, todayISO } from './dates.js';

const CURRENCY_LABELS = { RUB: '₽', KZT: '₸', BYN: 'Br', USD: '$', EUR: '€', UZS: 'soʻm', KGS: 'сом' };

export function currencyLabel(code) {
  return CURRENCY_LABELS[code] || code || '';
}

function moneyHeader(base, currency) {
  return `${base}, ${currencyLabel(currency)}`;
}

export function buildTimesheetReport(db, month, { departmentId = null, settings }) {
  const data = getTimesheetData(db, month, {
    departmentId,
    workdayHours: settings.workdayHours,
    currency: settings.currency
  });
  const dayHeaders = data.days.map((day) => `${String(day.day).padStart(2, '0')} ${day.weekdayShort}`);
  const header = [
    'Табельный номер',
    'Сотрудник',
    'Должность',
    'Отдел',
    ...dayHeaders,
    'Часы',
    'Переработка',
    'Раб. дни',
    'Отпуск',
    'Больничный',
    'Прогул',
    'Пропущено'
  ];
  const rows = data.employees.map((employee) => {
    const dayValues = data.days.map((day) => {
      const entry = employee.entries[day.date];
      if (!entry) return '';
      if (entry.type === 'work') {
        if (!entry.hours && !entry.overtimeHours) return '';
        return entry.overtimeHours ? `${entry.hours} (+${entry.overtimeHours})` : entry.hours;
      }
      if (entry.type === 'vacation') return 'О';
      if (entry.type === 'sick') return 'Б';
      if (entry.type === 'absent') return 'Н';
      if (entry.type === 'business_trip') return 'К';
      if (entry.type === 'dayoff') return 'В';
      if (entry.type === 'holiday') return 'П';
      return '';
    });
    return [
      employee.employeeNumber,
      employee.fullName,
      employee.position || '—',
      employee.departmentName || '—',
      ...dayValues,
      employee.totals.hours,
      employee.totals.overtimeHours,
      employee.totals.workedDays,
      employee.totals.vacationDays,
      employee.totals.sickDays,
      employee.totals.absentDays,
      employee.totals.missingDays
    ];
  });
  const totals = data.employees.reduce(
    (acc, employee) => {
      acc.hours += employee.totals.hours;
      acc.overtime += employee.totals.overtimeHours;
      acc.missing += employee.totals.missingDays;
      return acc;
    },
    { hours: 0, overtime: 0, missing: 0 }
  );
  const totalRow = [
    'ИТОГО',
    `${data.employees.length} сотр.`,
    '',
    '',
    ...data.days.map(() => ''),
    Math.round(totals.hours * 100) / 100,
    Math.round(totals.overtime * 100) / 100,
    '',
    '',
    '',
    '',
    totals.missing
  ];
  const notes = [
    'Условные обозначения: О — отпуск, Б — больничный, Н — прогул, К — командировка, В — выходной, П — праздник.',
    `Рабочих дней в периоде: ${data.workdays}. Норма рабочего времени: ${settings.workdayHours} ч/день.`,
    'В скобках указаны часы переработки.'
  ];
  return {
    type: 'timesheet',
    title: 'Табель учёта рабочего времени',
    subtitle: `${settings.companyName} · ${monthLabel(month)}`,
    sheetName: 'Табель',
    fileBase: `panda-timesheet-${month}`,
    header,
    rows,
    totalRow,
    notes,
    generatedAt: new Date().toISOString(),
    columnWidths: [14, 30, 24, 20, ...data.days.map(() => 6), 9, 11, 10, 9, 11, 9, 10]
  };
}

export function buildPayrollReport(db, month, { settings }) {
  const data = getPayroll(db, month, settings);
  const currency = settings.currency;
  const header = [
    '№',
    'Табельный номер',
    'Сотрудник',
    'Должность',
    'Отдел',
    moneyHeader('Оклад', currency),
    'Дней план',
    'Дней отраб.',
    'Часы',
    'Переработка',
    'Отпуск',
    'Больничный',
    'Прогул',
    moneyHeader('Оплата по окладу', currency),
    moneyHeader('Переработка', currency),
    moneyHeader('Премия', currency),
    moneyHeader('Удержание', currency),
    moneyHeader('Начислено', currency),
    'НДФЛ, %',
    moneyHeader('НДФЛ', currency),
    moneyHeader('К выплате', currency),
    'Статус'
  ];
  const rows = data.items.map((item, index) => [
    index + 1,
    item.employeeNumber,
    item.fullName,
    item.position || '—',
    item.departmentName || '—',
    item.baseSalary,
    item.plannedDays,
    item.workedDays,
    item.hours,
    item.overtimeHours,
    item.vacationDays,
    item.sickDays,
    item.absentDays,
    item.basePay,
    item.overtimePay,
    item.bonus,
    item.deduction,
    item.gross,
    item.taxRate,
    item.tax,
    item.net,
    data.period ? statusLabel(data.period.status) : 'Предварительный расчёт'
  ]);
  const totals = data.totals;
  const totalRow = [
    'ИТОГО',
    '',
    `${totals.employees} сотр.`,
    '',
    '',
    '',
    '',
    '',
    totals.hours,
    totals.overtimeHours,
    '',
    '',
    '',
    totals.basePay,
    totals.overtimePay,
    totals.bonus,
    totals.deduction,
    totals.gross,
    '',
    totals.tax,
    totals.net,
    ''
  ];
  return {
    type: 'payroll',
    title: 'Расчёт заработной платы',
    subtitle: `${settings.companyName} · ${monthLabel(month)}${data.period ? ` · ${statusLabel(data.period.status)}` : ' · предварительный расчёт'}`,
    sheetName: 'Зарплата',
    fileBase: `panda-payroll-${month}`,
    header,
    rows,
    totalRow,
    notes: [
      data.period ? `Статус периода: ${statusLabel(data.period.status)}.` : 'Период ещё не утверждён — данные предварительные.',
      `Сотрудников в расчёте: ${totals.employees}. Пропущенных дней без отметки: ${totals.missingDays}.`,
      settings.missingDaysPolicy === 'standard'
        ? 'Дни без отметки учтены как стандартные рабочие дни.'
        : 'Дни без отметки не оплачиваются.'
    ],
    generatedAt: new Date().toISOString(),
    columnWidths: [5, 14, 30, 22, 18, 13, 9, 9, 8, 11, 9, 11, 9, 16, 15, 13, 14, 15, 8, 12, 14, 15]
  };
}

export function buildEmployeesReport(db, { settings, includeArchived = true }) {
  const employees = db.prepare(
    `SELECT e.*, d.name AS department_name,
      u.id AS user_id, u.email AS account_email, u.is_active AS account_active
     FROM employees e
     LEFT JOIN departments d ON d.id = e.department_id
     LEFT JOIN users u ON u.employee_id = e.id AND u.role = 'employee'
     ${includeArchived ? '' : "WHERE e.status <> 'terminated'"}
     ORDER BY e.full_name COLLATE NOCASE`
  ).all();
  const header = [
    'Табельный номер', 'ФИО', 'Email', 'Телефон', 'Должность', 'Отдел',
    'Дата приёма', 'Дата увольнения', 'Статус', 'Тип занятости',
    moneyHeader('Оклад', settings.currency), 'НДФЛ, %', 'День выплаты', 'Доступ в кабинет', 'Email доступа'
  ];
  const rows = employees.map((employee) => [
    employee.employee_number,
    employee.full_name,
    employee.email || '',
    employee.phone || '',
    employee.position || '',
    employee.department_name || '',
    employee.hire_date,
    employee.termination_date || '',
    statusLabel(employee.status),
    employmentLabel(employee.employment_type),
    employee.base_salary,
    employee.tax_rate,
    employee.payout_day,
    employee.user_id ? (employee.account_active ? 'Активен' : 'Заблокирован') : 'Нет',
    employee.account_email || ''
  ]);
  const active = employees.filter((employee) => employee.status !== 'terminated').length;
  const fund = employees
    .filter((employee) => employee.status !== 'terminated')
    .reduce((sum, employee) => sum + Number(employee.base_salary), 0);
  const totalRow = ['ИТОГО', `${active} активных`, '', '', '', '', '', '', '', '', Math.round(fund * 100) / 100, '', '', '', ''];
  return {
    type: 'employees',
    title: 'Сотрудники и оклады',
    subtitle: `${settings.companyName} · ${formatRuDate(todayISO())}`,
    sheetName: 'Сотрудники',
    fileBase: 'panda-employees',
    header,
    rows,
    totalRow,
    notes: [`Активных сотрудников: ${active}. Всего записей: ${employees.length}.`],
    generatedAt: new Date().toISOString(),
    columnWidths: [14, 28, 28, 16, 22, 18, 12, 12, 12, 14, 13, 9, 10, 14, 26]
  };
}

export function buildReport(db, type, month, settings, options = {}) {
  if (type === 'timesheet') {
    if (!month) throw new Error('month required');
    return buildTimesheetReport(db, month, { departmentId: options.departmentId, settings });
  }
  if (type === 'payroll') {
    if (!month) throw new Error('month required');
    return buildPayrollReport(db, month, { settings });
  }
  if (type === 'employees') {
    return buildEmployeesReport(db, { settings });
  }
  throw new Error('Unknown report type');
}

export function statusLabel(status) {
  return { draft: 'Черновик', approved: 'Утверждён', paid: 'Выплачен', active: 'Работает', on_leave: 'В отпуске', terminated: 'Уволен' }[status] || status;
}

export function employmentLabel(type) {
  return { full: 'Полная', part: 'Частичная', contract: 'Договор' }[type] || type;
}

export function reportToCsv(report) {
  const escape = (value) => {
    if (value === null || value === undefined) return '';
    const text = typeof value === 'number' ? String(value).replace('.', ',') : String(value);
    if (/[";\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  };
  const lines = [
    [report.title],
    [report.subtitle],
    [],
    report.header,
    ...report.rows,
    report.totalRow,
    [],
    ...report.notes.map((note) => [note])
  ];
  return `\uFEFF${lines.map((line) => line.map(escape).join(';')).join('\r\n')}\r\n`;
}

export async function reportToExcel(report) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Табель Панды 1.0';
  workbook.lastModifiedBy = 'Табель Панды';
  workbook.created = new Date();
  workbook.modified = new Date();
  const safeSheetName = String(report.sheetName).replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Отчёт';
  const sheet = workbook.addWorksheet(safeSheetName, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 5, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } }
  });

  const lastColumn = report.header.length;
  sheet.mergeCells(1, 1, 1, lastColumn);
  sheet.mergeCells(2, 1, 2, lastColumn);
  sheet.mergeCells(3, 1, 3, lastColumn);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = report.title;
  titleCell.font = { name: 'Arial', size: 18, bold: true, color: { argb: 'FF14201A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(1).height = 32;

  const subtitleCell = sheet.getCell(2, 1);
  subtitleCell.value = report.subtitle;
  subtitleCell.font = { name: 'Arial', size: 11, color: { argb: 'FF4A5A50' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheet.getRow(2).height = 20;

  const metaCell = sheet.getCell(3, 1);
  metaCell.value = `Сформировано: ${new Date(report.generatedAt).toLocaleString('ru-RU')} · Табель Панды 1.0`;
  metaCell.font = { name: 'Arial', size: 9, color: { argb: 'FF7A887F' } };
  metaCell.alignment = { vertical: 'middle', horizontal: 'left' };

  const headerRow = sheet.getRow(5);
  headerRow.values = report.header;
  headerRow.height = 34;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F5C43' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF14201A' } }
    };
  });

  report.rows.forEach((row, rowIndex) => {
    const excelRow = sheet.addRow(row);
    excelRow.height = 22;
    excelRow.eachCell((cell, columnIndex) => {
      const header = report.header[columnIndex - 1] || '';
      cell.font = { name: 'Arial', size: 9, color: { argb: 'FF25342B' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: /час|дн|ставк|оклад|сумм|ндфл|выплат|преми|удерж|начисл|переработ/i.test(header) && typeof cell.value === 'number' ? 'right' : 'left',
        wrapText: columnIndex <= 4
      };
      if (rowIndex % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F7F4' } };
      }
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE1E7E2' } } };
      if (typeof cell.value === 'number' && !Number.isInteger(cell.value)) {
        cell.numFmt = '#,##0.00';
      }
    });
  });

  const totalRow = sheet.addRow(report.totalRow);
  totalRow.height = 24;
  totalRow.eachCell((cell) => {
    cell.font = { name: 'Arial', size: 9, bold: true, color: { argb: 'FF14201A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCEEE3' } };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF2F7D5B' } },
      bottom: { style: 'double', color: { argb: 'FF2F7D5B' } }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    if (typeof cell.value === 'number' && !Number.isInteger(cell.value)) cell.numFmt = '#,##0.00';
  });

  let noteRowIndex = sheet.rowCount + 2;
  for (const note of report.notes) {
    const row = sheet.getRow(noteRowIndex);
    row.getCell(1).value = note;
    row.getCell(1).font = { name: 'Arial', size: 8, italic: true, color: { argb: 'FF6A776E' } };
    noteRowIndex += 1;
  }

  sheet.columns.forEach((column, index) => {
    column.width = report.columnWidths?.[index] || (index < 4 ? 20 : 12);
  });
  sheet.autoFilter = {
    from: { row: 5, column: 1 },
    to: { row: 5 + report.rows.length, column: lastColumn }
  };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function employeeTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Табель Панды 1.0';
  const sheet = workbook.addWorksheet('Сотрудники', { views: [{ state: 'frozen', ySplit: 3 }] });
  sheet.mergeCells('A1:J1');
  sheet.getCell('A1').value = 'Импорт сотрудников в «Табель Панды»';
  sheet.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF14201A' } };
  sheet.mergeCells('A2:J2');
  sheet.getCell('A2').value = 'Заполните строки начиная с 4-й. Обязательны: ФИО, дата приёма. Отделы создаются автоматически.';
  sheet.getCell('A2').font = { size: 10, color: { argb: 'FF5B6B61' } };
  const header = ['Табельный номер', 'ФИО', 'Email', 'Телефон', 'Должность', 'Отдел', 'Дата приёма', 'Оклад', 'НДФЛ, %', 'Тип занятости'];
  const headerRow = sheet.getRow(3);
  headerRow.values = header;
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F5C43' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  const example = ['PAN-100', 'Иванова Мария Сергеевна', 'm.ivanova@example.ru', '+7 900 000-00-00', 'Менеджер', 'Продажи', '01.12.2026', 95000, 13, 'full'];
  const row = sheet.addRow(example);
  row.eachCell((cell) => {
    cell.font = { italic: true, color: { argb: 'FF6A776E' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF8E6' } };
  });
  sheet.addRow([]);
  sheet.getCell('A6').value = 'Строка-пример выделена жёлтым. Удалите её или замените своими данными.';
  sheet.getCell('A6').font = { italic: true, size: 9, color: { argb: 'FF6A776E' } };
  header.forEach((_, index) => {
    sheet.getColumn(index + 1).width = [16, 32, 28, 18, 24, 20, 14, 14, 10, 16][index];
  });
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

function fillTemplateHeader(sheet, header, example, widths, subtitle, note) {
  const lastColumn = header.length;
  const lastLetter = String.fromCharCode(64 + lastColumn);
  sheet.mergeCells(`A1:${lastLetter}1`);
  sheet.getCell('A1').font = { bold: true, size: 16, color: { argb: 'FF14201A' } };
  sheet.mergeCells(`A2:${lastLetter}2`);
  sheet.getCell('A2').value = subtitle;
  sheet.getCell('A2').font = { size: 10, color: { argb: 'FF5B6B61' } };
  const headerRow = sheet.getRow(3);
  headerRow.values = header;
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F5C43' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });
  const exampleRow = sheet.addRow(example);
  exampleRow.eachCell((cell) => {
    cell.font = { italic: true, color: { argb: 'FF6A776E' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF8E6' } };
  });
  sheet.addRow([]);
  sheet.getCell('A6').value = note;
  sheet.getCell('A6').font = { italic: true, size: 9, color: { argb: 'FF6A776E' } };
  header.forEach((_, index) => {
    sheet.getColumn(index + 1).width = widths[index];
  });
}

export async function timesheetTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Табель Панды 1.0';
  const sheet = workbook.addWorksheet('Табель', { views: [{ state: 'frozen', ySplit: 3 }] });
  sheet.getCell('A1').value = 'Импорт табеля в «Табель Панды»';
  fillTemplateHeader(
    sheet,
    ['Табельный номер', 'ФИО', 'Дата', 'Тип записи', 'Часы', 'Переработка, ч', 'Комментарий'],
    ['PAN-100', 'Иванова Мария Сергеевна', '01.12.2026', 'work', 8, 0, 'Пример строки'],
    [16, 32, 14, 18, 10, 16, 32],
    'Заполните строки начиная с 4-й. Обязательны: табельный номер или ФИО и дата. Тип записи: work, vacation, sick, business_trip, dayoff, holiday, absent.',
    'Строка-пример выделена жёлтым. Удалите её или замените своими данными. Для отпуска и больничного часы можно оставить пустыми.'
  );
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function accrualsTemplate() {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Табель Панды 1.0';
  const sheet = workbook.addWorksheet('Начисления', { views: [{ state: 'frozen', ySplit: 3 }] });
  sheet.getCell('A1').value = 'Импорт начислений в «Табель Панды»';
  fillTemplateHeader(
    sheet,
    ['Табельный номер', 'ФИО', 'Премия', 'Удержание', 'Комментарий'],
    ['PAN-100', 'Иванова Мария Сергеевна', 5000, 1000, 'Пример строки'],
    [16, 32, 14, 14, 36],
    'Заполните строки начиная с 4-й. Обязательны: табельный номер или ФИО и хотя бы одно значение — премия или удержание.',
    'Строка-пример выделена жёлтым. Удалите её или замените своими данными. Пустое поле сохраняет текущее значение.'
  );
  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export function getMonthGuard(month) {
  monthBounds(month);
  return month;
}
