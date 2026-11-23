import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, BarChart3, Briefcase, Building2, Clock,
  Download, FileSpreadsheet, TrendingUp, Users
} from 'lucide-react';
import {
  PageHeader, StatCard, Badge, LoadingBlock, ErrorState, SectionTitle, ProgressBar
} from '../../components/UI.jsx';
import { MonthPicker } from '../../components/MonthPicker.jsx';
import { CumulativeHoursChart } from '../../components/Charts.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { ReportTypePicker } from '../../components/reports/ReportTypePicker.jsx';
import { ExportButton } from '../../components/reports/ExportButton.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import { downloadCsv } from '../../lib/csv.js';
import {
  currentMonth, formatHours, formatMoney, formatNumber, monthLabel
} from '../../lib/format.js';

const ANALYTICS_TYPES = [
  { id: 'hours', label: 'Рабочее время', description: 'Часы, переработки и отсутствия по сотрудникам' },
  { id: 'departments', label: 'По отделам', description: 'Сводка часов и фонда оплаты по подразделениям' },
  { id: 'positions', label: 'По должностям', description: 'Начисления и средние показатели по ролям' }
];

const ANALYTICS_ICONS = { hours: Clock, departments: Building2, positions: Briefcase };

function sumBy(rows, selector) {
  return rows.reduce((total, row) => total + Number(selector(row) || 0), 0);
}

export function ReportsPage() {
  const toast = useToast();
  const { month: globalMonth, setMonth: setGlobalMonth } = useOutletContext() || {};
  const month = globalMonth || currentMonth();
  const setMonth = setGlobalMonth || (() => {});
  const [view, setView] = useState('hours');
  const [departmentId, setDepartmentId] = useState('');
  const [dashboard, setDashboard] = useState(null);
  const [timesheet, setTimesheet] = useState(null);
  const [payroll, setPayroll] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get(`/dashboard?month=${month}`),
      api.get(`/timesheets?month=${month}`),
      api.get(`/payroll?month=${month}`)
    ])
      .then(([dashboardData, timesheetData, payrollData]) => {
        if (!alive) return;
        setDashboard(dashboardData);
        setTimesheet(timesheetData);
        setPayroll(payrollData);
        setError(null);
      })
      .catch((requestError) => {
        if (alive) setError(requestError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [month]);

  const currency = payroll?.settings?.currency || dashboard?.settings?.currency || 'RUB';
  const departments = dashboard?.departments || [];
  const employees = timesheet?.employees || [];
  const payrollItems = payroll?.items || [];

  const filteredEmployees = useMemo(() => (
    departmentId
      ? employees.filter((employee) => String(employee.departmentId) === String(departmentId))
      : employees
  ), [employees, departmentId]);

  const filteredPayrollItems = useMemo(() => {
    if (!departmentId) return payrollItems;
    const ids = new Set(filteredEmployees.map((employee) => employee.id));
    return payrollItems.filter((item) => ids.has(item.employeeId));
  }, [payrollItems, filteredEmployees, departmentId]);

  const sortedEmployees = useMemo(() => (
    [...filteredEmployees].sort((a, b) => b.totals.hours - a.totals.hours || a.fullName.localeCompare(b.fullName, 'ru'))
  ), [filteredEmployees]);

  const departmentRows = useMemo(() => {
    const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
    const map = new Map();
    const ensureRow = (name) => {
      const key = name || 'Без отдела';
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          name: key,
          employees: 0,
          hours: 0,
          overtimeHours: 0,
          vacationDays: 0,
          sickDays: 0,
          missingDays: 0,
          gross: 0
        });
      }
      return map.get(key);
    };

    for (const employee of filteredEmployees) {
      const row = ensureRow(employee.departmentName);
      row.employees += 1;
      row.hours += Number(employee.totals.hours || 0);
      row.overtimeHours += Number(employee.totals.overtimeHours || 0);
      row.vacationDays += Number(employee.totals.vacationDays || 0);
      row.sickDays += Number(employee.totals.sickDays || 0);
      row.missingDays += Number(employee.totals.missingDays || 0);
    }

    for (const item of filteredPayrollItems) {
      const employee = employeeById.get(item.employeeId);
      const row = ensureRow(employee?.departmentName || item.departmentName);
      row.gross += Number(item.gross || 0);
    }

    const totalGross = sumBy([...map.values()], (row) => row.gross);
    return [...map.values()]
      .map((row) => ({
        ...row,
        share: totalGross > 0 ? (row.gross / totalGross) * 100 : 0
      }))
      .sort((a, b) => b.hours - a.hours || b.gross - a.gross);
  }, [employees, filteredEmployees, filteredPayrollItems]);

  const positionRows = useMemo(() => {
    const source = filteredPayrollItems.length > 0
      ? filteredPayrollItems
      : filteredEmployees.map((employee) => ({
        employeeId: employee.id,
        position: employee.position,
        hours: employee.totals.hours,
        overtimeHours: employee.totals.overtimeHours,
        gross: 0,
        net: 0
      }));
    const map = new Map();
    for (const item of source) {
      const key = item.position || 'Без должности';
      if (!map.has(key)) {
        map.set(key, {
          id: key,
          name: key,
          employees: 0,
          hours: 0,
          overtimeHours: 0,
          gross: 0,
          net: 0
        });
      }
      const row = map.get(key);
      row.employees += 1;
      row.hours += Number(item.hours || 0);
      row.overtimeHours += Number(item.overtimeHours || 0);
      row.gross += Number(item.gross || 0);
      row.net += Number(item.net || 0);
    }
    return [...map.values()]
      .map((row) => ({
        ...row,
        avgNet: row.employees > 0 ? row.net / row.employees : 0
      }))
      .sort((a, b) => b.gross - a.gross || b.hours - a.hours);
  }, [filteredPayrollItems, filteredEmployees]);

  const totals = useMemo(() => ({
    hours: sumBy(filteredEmployees, (employee) => employee.totals.hours),
    overtimeHours: sumBy(filteredEmployees, (employee) => employee.totals.overtimeHours),
    missingDays: sumBy(filteredEmployees, (employee) => employee.totals.missingDays),
    absenceDays: sumBy(filteredEmployees, (employee) => (
      employee.totals.vacationDays
      + employee.totals.sickDays
      + employee.totals.businessTripDays
      + employee.totals.absentDays
    )),
    gross: sumBy(filteredPayrollItems, (item) => item.gross),
    net: sumBy(filteredPayrollItems, (item) => item.net)
  }), [filteredEmployees, filteredPayrollItems]);

  const viewMeta = ANALYTICS_TYPES.find((type) => type.id === view) || ANALYTICS_TYPES[0];
  const ViewIcon = ANALYTICS_ICONS[view] || BarChart3;

  const exportAnalytics = () => {
    const configs = {
      hours: {
        filename: `panda-hours-${month}.csv`,
        columns: [
          { label: 'Сотрудник', value: (row) => row.fullName },
          { label: 'Должность', value: (row) => row.position || '' },
          { label: 'Отдел', value: (row) => row.departmentName || '' },
          { label: 'Часы', value: (row) => row.totals.hours },
          { label: 'Переработка', value: (row) => row.totals.overtimeHours },
          { label: 'Рабочие дни', value: (row) => row.totals.workedDays },
          { label: 'Отпуск и больничный', value: (row) => row.totals.vacationDays + row.totals.sickDays },
          { label: 'Пропуски', value: (row) => row.totals.missingDays + row.totals.absentDays }
        ],
        rows: sortedEmployees
      },
      departments: {
        filename: `panda-departments-${month}.csv`,
        columns: [
          { label: 'Отдел', value: (row) => row.name },
          { label: 'Сотрудники', value: (row) => row.employees },
          { label: 'Часы', value: (row) => row.hours },
          { label: 'Переработка', value: (row) => row.overtimeHours },
          { label: 'Отпуска и больничные', value: (row) => row.vacationDays + row.sickDays },
          { label: 'ФОТ', value: (row) => row.gross },
          { label: 'Доля ФОТ, %', value: (row) => row.share.toFixed(1) }
        ],
        rows: departmentRows
      },
      positions: {
        filename: `panda-positions-${month}.csv`,
        columns: [
          { label: 'Должность', value: (row) => row.name },
          { label: 'Сотрудники', value: (row) => row.employees },
          { label: 'Часы', value: (row) => row.hours },
          { label: 'Переработка', value: (row) => row.overtimeHours },
          { label: 'Начислено', value: (row) => row.gross },
          { label: 'К выплате', value: (row) => row.net },
          { label: 'Средняя выплата', value: (row) => row.avgNet }
        ],
        rows: positionRows
      }
    };
    const config = configs[view];
    downloadCsv(config.filename, config.columns, config.rows);
    toast.success('Аналитика сохранена в CSV');
  };

  const hoursColumns = [
    {
      key: 'fullName',
      label: 'Сотрудник',
      render: (row) => (
        <div className="cell-stack">
          <strong>{row.fullName}</strong>
          <span>{row.position || 'Должность не указана'}</span>
        </div>
      )
    },
    { key: 'departmentName', label: 'Отдел', render: (row) => row.departmentName || '—' },
    { key: 'hours', label: 'Часы', align: 'right', render: (row) => formatHours(row.totals.hours) },
    { key: 'overtimeHours', label: 'Переработка', align: 'right', render: (row) => formatHours(row.totals.overtimeHours) },
    { key: 'workedDays', label: 'Рабочие дни', align: 'right', render: (row) => formatNumber(row.totals.workedDays) },
    {
      key: 'absence',
      label: 'Отпуск / больничный',
      align: 'right',
      render: (row) => formatNumber(row.totals.vacationDays + row.totals.sickDays)
    },
    {
      key: 'missing',
      label: 'Пропуски',
      align: 'right',
      render: (row) => {
        const value = row.totals.missingDays + row.totals.absentDays;
        return <span className={value > 0 ? 'cell-negative' : 'cell-muted'}>{formatNumber(value)}</span>;
      }
    }
  ];

  const departmentColumns = [
    { key: 'name', label: 'Отдел', render: (row) => <span className="cell-strong">{row.name}</span> },
    { key: 'employees', label: 'Сотрудники', align: 'right', render: (row) => formatNumber(row.employees) },
    { key: 'hours', label: 'Часы', align: 'right', render: (row) => formatHours(row.hours) },
    { key: 'overtimeHours', label: 'Переработка', align: 'right', render: (row) => formatHours(row.overtimeHours) },
    {
      key: 'absence',
      label: 'Отпуска / больничные',
      align: 'right',
      render: (row) => formatNumber(row.vacationDays + row.sickDays)
    },
    { key: 'gross', label: 'ФОТ', align: 'right', render: (row) => formatMoney(row.gross, currency) },
    {
      key: 'share',
      label: 'Доля ФОТ',
      align: 'right',
      render: (row) => (
        <span className="fot-share">
          <ProgressBar value={row.share} />
          <span>{row.share.toFixed(1)}%</span>
        </span>
      )
    }
  ];

  const positionColumns = [
    { key: 'name', label: 'Должность', render: (row) => <span className="cell-strong">{row.name}</span> },
    { key: 'employees', label: 'Сотрудники', align: 'right', render: (row) => formatNumber(row.employees) },
    { key: 'hours', label: 'Часы', align: 'right', render: (row) => formatHours(row.hours) },
    { key: 'overtimeHours', label: 'Переработка', align: 'right', render: (row) => formatHours(row.overtimeHours) },
    { key: 'gross', label: 'Начислено', align: 'right', render: (row) => formatMoney(row.gross, currency) },
    { key: 'net', label: 'К выплате', align: 'right', render: (row) => formatMoney(row.net, currency) },
    { key: 'avgNet', label: 'Средняя выплата', align: 'right', render: (row) => formatMoney(row.avgNet, currency) }
  ];

  return (
    <div className="page-stack reports-page">
      <PageHeader
        eyebrow="Аналитика"
        title="Отчёты"
        description="Рабочее время, отделы и должности — аналитика за выбранный период с выгрузкой в CSV."
        actions={(
          <>
            <MonthPicker month={month} onChange={setMonth} />
            <ExportButton
              onClick={exportAnalytics}
              label="Скачать CSV"
              icon={Download}
              variant="secondary"
            />
          </>
        )}
      />

      {error && <ErrorState error={error} />}
      {loading && !dashboard && <LoadingBlock label="Собираем аналитику…" rows={4} />}

      <ReportTypePicker
        types={ANALYTICS_TYPES}
        value={view}
        onChange={setView}
        icons={ANALYTICS_ICONS}
      />

      <section className="card">
        <div className="report-filter-bar">
          <label className="field">
            <span className="field-label">Отдел</span>
            <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">Все отделы</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>{department.name}</option>
              ))}
            </select>
          </label>
          <div className="report-filter-meta">
            <Badge tone="neutral">{monthLabel(month)}</Badge>
            <span className="muted-text">
              {filteredEmployees.length} сотрудников · {formatHours(totals.hours)}
            </span>
          </div>
        </div>
      </section>

      {view === 'hours' && (
        <>
          <div className="kpi-grid">
            <StatCard label="Отработано часов" value={formatHours(totals.hours)} sub={monthLabel(month)} icon={Clock} tone="green" />
            <StatCard label="Переработки" value={formatHours(totals.overtimeHours)} sub="сверхурочные часы" icon={TrendingUp} tone="amber" />
            <StatCard label="Сотрудников" value={formatNumber(filteredEmployees.length)} sub="в выбранном отделе" icon={Users} tone="blue" />
            <StatCard label="Пропуски" value={formatNumber(totals.missingDays)} sub="незаполненные рабочие дни" icon={AlertTriangle} tone={totals.missingDays > 0 ? 'rose' : 'green'} />
          </div>
          <section className="card">
            <SectionTitle title="Накопленные часы" hint="по дням месяца" icon={Clock} />
            <CumulativeHoursChart data={dashboard?.hoursByDay || []} height={240} />
          </section>
        </>
      )}

      {view === 'departments' && (
        <div className="kpi-grid">
          <StatCard label="Отделов" value={formatNumber(departmentRows.length)} sub="в расчёте" icon={Building2} tone="blue" />
          <StatCard label="Сотрудников" value={formatNumber(filteredEmployees.length)} sub={monthLabel(month)} icon={Users} tone="green" />
          <StatCard label="Отработано часов" value={formatHours(totals.hours)} sub={`переработки: ${formatHours(totals.overtimeHours)}`} icon={Clock} tone="amber" />
          <StatCard label="Фонд оплаты труда" value={formatMoney(totals.gross, currency)} sub="начисления за период" icon={BarChart3} tone="purple" />
        </div>
      )}

      {view === 'positions' && (
        <div className="kpi-grid">
          <StatCard label="Должностей" value={formatNumber(positionRows.length)} sub="в расчёте" icon={Briefcase} tone="purple" />
          <StatCard label="Сотрудников" value={formatNumber(filteredEmployees.length)} sub={monthLabel(month)} icon={Users} tone="green" />
          <StatCard label="Начислено" value={formatMoney(totals.gross, currency)} sub={`к выплате: ${formatMoney(totals.net, currency)}`} icon={BarChart3} tone="amber" />
          <StatCard
            label="Средняя выплата"
            value={formatMoney(positionRows.length ? totals.net / Math.max(1, filteredEmployees.length) : 0, currency)}
            sub="на одного сотрудника"
            icon={TrendingUp}
            tone="blue"
          />
        </div>
      )}

      <section className="card">
        <SectionTitle
          title={viewMeta.label}
          hint={departmentId ? 'с учётом выбранного отдела' : 'все сотрудники'}
          icon={ViewIcon}
        />
        {view === 'hours' && (
          <DataTable
            columns={hoursColumns}
            rows={sortedEmployees}
            rowKey="id"
            footer={[
              'Итого',
              `${filteredEmployees.length} чел.`,
              formatHours(totals.hours),
              formatHours(totals.overtimeHours),
              formatNumber(sumBy(filteredEmployees, (employee) => employee.totals.workedDays)),
              formatNumber(sumBy(filteredEmployees, (employee) => employee.totals.vacationDays + employee.totals.sickDays)),
              formatNumber(sumBy(filteredEmployees, (employee) => employee.totals.missingDays + employee.totals.absentDays))
            ]}
            emptyTitle="Нет данных о рабочем времени"
            emptyDescription="Заполните табель или измените фильтр по отделу."
          />
        )}
        {view === 'departments' && (
          <DataTable
            columns={departmentColumns}
            rows={departmentRows}
            rowKey="id"
            footer={[
              'Итого',
              formatNumber(filteredEmployees.length),
              formatHours(totals.hours),
              formatHours(totals.overtimeHours),
              formatNumber(sumBy(departmentRows, (row) => row.vacationDays + row.sickDays)),
              formatMoney(totals.gross, currency),
              totals.gross > 0 ? '100%' : '—'
            ]}
            emptyTitle="Нет данных по отделам"
            emptyDescription="В выбранном периоде нет сотрудников или начислений."
          />
        )}
        {view === 'positions' && (
          <DataTable
            columns={positionColumns}
            rows={positionRows}
            rowKey="id"
            footer={[
              'Итого',
              formatNumber(filteredEmployees.length),
              formatHours(totals.hours),
              formatHours(totals.overtimeHours),
              formatMoney(totals.gross, currency),
              formatMoney(totals.net, currency),
              formatMoney(positionRows.length ? totals.net / Math.max(1, filteredEmployees.length) : 0, currency)
            ]}
            emptyTitle="Нет данных по должностям"
            emptyDescription="В расчёте за выбранный период нет сотрудников."
          />
        )}
      </section>

      <section className="card card-tint">
        <span className="card-tint-icon"><FileSpreadsheet size={20} /></span>
        <h3>Нужны готовые файлы для бухгалтерии?</h3>
        <p>Скачайте табель, расчёт зарплаты или список сотрудников в Excel и CSV на странице «Excel». Там же доступны шаблоны импорта.</p>
        <div className="report-actions">
          <Link to="/admin/excel" className="btn btn-secondary btn-sm">
            Перейти в Excel <ArrowUpRight size={15} />
          </Link>
          <Link to="/admin/payroll" className="btn btn-ghost btn-sm">
            Открыть зарплаты <ArrowUpRight size={15} />
          </Link>
        </div>
      </section>
    </div>
  );
}
