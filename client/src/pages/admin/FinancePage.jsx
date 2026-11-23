import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowUpRight, BadgeRussianRuble, CalendarClock, CreditCard, PieChart,
  ReceiptText, Users, Wallet
} from 'lucide-react';
import {
  PageHeader, StatCard, Badge, LoadingBlock, ErrorState, SectionTitle, ProgressBar
} from '../../components/UI.jsx';
import { MonthPicker } from '../../components/MonthPicker.jsx';
import { SalaryExpensesChart } from '../../components/Charts.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { ExportButton } from '../../components/reports/ExportButton.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, downloadFile } from '../../lib/api.js';
import { currentMonth, formatDate, formatHours, formatMoney, monthLabel } from '../../lib/format.js';
import { PAYROLL_STATUSES } from '../../lib/constants.js';

export function FinancePage() {
  const toast = useToast();
  const { month: globalMonth, setMonth: setGlobalMonth } = useOutletContext() || {};
  const month = globalMonth || currentMonth();
  const setMonth = setGlobalMonth || (() => {});
  const [dashboard, setDashboard] = useState(null);
  const [payroll, setPayroll] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get(`/dashboard?month=${month}`),
      api.get(`/payroll?month=${month}`)
    ])
      .then(([dashboardData, payrollData]) => {
        if (!alive) return;
        setDashboard(dashboardData);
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
  const totals = payroll?.totals || {};
  const finance = dashboard?.payroll || {};
  const gross = Number(totals.gross ?? finance.gross ?? 0);
  const tax = Number(totals.tax ?? finance.tax ?? 0);
  const net = Number(totals.net ?? finance.net ?? 0);
  const paid = Number(finance.paid || 0);
  const outstanding = Number(finance.outstanding || 0);
  const outstandingEmployees = Number(finance.outstandingEmployees || 0);
  const employees = Number(totals.employees ?? finance.employees ?? 0);
  const status = payroll?.period?.status || 'preview';
  const statusMeta = PAYROLL_STATUSES[status] || PAYROLL_STATUSES.preview;
  const prevGross = Number(dashboard?.prev?.gross || 0);
  const grossDelta = prevGross > 0 ? ((gross - prevGross) / prevGross) * 100 : null;
  const items = payroll?.items || [];

  const fotRows = useMemo(() => {
    const rows = [
      { id: 'base', label: 'Оклад за отработанные дни', value: Number(totals.basePay || 0) },
      { id: 'hourly', label: 'Почасовая оплата', value: Number(totals.hourlyPay || 0) },
      { id: 'overtime', label: 'Переработки', value: Number(totals.overtimePay || 0) },
      { id: 'bonus', label: 'Премии и надбавки', value: Number(totals.bonus || 0) },
      { id: 'deduction', label: 'Удержания', value: -Number(totals.deduction || 0) }
    ];
    return rows.map((row) => ({
      ...row,
      share: gross > 0 ? Math.min(100, (Math.abs(row.value) / gross) * 100) : 0
    }));
  }, [totals.basePay, totals.hourlyPay, totals.overtimePay, totals.bonus, totals.deduction, gross]);

  const exportFinance = async () => {
    setExporting(true);
    try {
      await downloadFile(
        `/reports/export?type=payroll&format=xlsx&month=${month}`,
        `panda-finance-${month}.xlsx`
      );
      toast.success('Финансовый отчёт сохранён');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось выгрузить финансовый отчёт');
    } finally {
      setExporting(false);
    }
  };

  const fotColumns = [
    { key: 'label', label: 'Статья' },
    {
      key: 'value',
      label: 'Сумма',
      align: 'right',
      render: (row) => (
        <span className={row.value < 0 ? 'cell-negative' : 'cell-strong'}>
          {formatMoney(row.value, currency)}
        </span>
      )
    },
    {
      key: 'share',
      label: 'Доля',
      align: 'right',
      render: (row) => (
        <span className="fot-share">
          <ProgressBar value={row.share} tone={row.value < 0 ? 'rose' : 'green'} />
          <span>{row.share.toFixed(1)}%</span>
        </span>
      )
    }
  ];

  const employeeColumns = [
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
    { key: 'hours', label: 'Часы', align: 'right', render: (row) => formatHours(row.hours) },
    { key: 'gross', label: 'Начислено', align: 'right', render: (row) => formatMoney(row.gross, currency) },
    { key: 'tax', label: 'НДФЛ', align: 'right', render: (row) => formatMoney(row.tax, currency) },
    {
      key: 'net',
      label: 'К выплате',
      align: 'right',
      render: (row) => <span className="cell-strong">{formatMoney(row.net, currency)}</span>
    }
  ];

  return (
    <div className="page-stack finance-page">
      <PageHeader
        eyebrow="Финансы"
        title="Финансовый учёт"
        description="Начисления, выплаты и задолженность по сотрудникам за выбранный период."
        actions={(
          <>
            <MonthPicker month={month} onChange={setMonth} />
            <ExportButton
              onClick={exportFinance}
              loading={exporting}
              label="Скачать отчёт"
              loadingLabel="Формируем файл…"
            />
          </>
        )}
      />

      {error && <ErrorState error={error} />}
      {loading && !dashboard && <LoadingBlock label="Считаем финансы…" rows={4} />}

      <div className="kpi-grid">
        <StatCard
          label="Начислено за период"
          value={formatMoney(gross, currency)}
          sub={grossDelta === null
            ? `${employees} сотрудников`
            : `${grossDelta >= 0 ? '+' : ''}${grossDelta.toFixed(1)}% к прошлому месяцу`}
          icon={Wallet}
          tone="green"
        />
        <StatCard
          label="Выплачено"
          value={formatMoney(paid, currency)}
          sub={statusMeta.label}
          icon={BadgeRussianRuble}
          tone="blue"
        />
        <StatCard
          label="Остаток к выплате"
          value={formatMoney(outstanding, currency)}
          sub={outstanding > 0
            ? `${outstandingEmployees} сотрудников ожидают выплаты`
            : 'Все выплаты произведены'}
          icon={CreditCard}
          tone={outstanding > 0 ? 'amber' : 'green'}
        />
        <StatCard
          label="НДФЛ"
          value={formatMoney(tax, currency)}
          sub={`${payroll?.settings?.taxRate ?? '—'}% от начислений`}
          icon={ReceiptText}
          tone="purple"
        />
      </div>

      <div className="finance-layout">
        <section className="card">
          <SectionTitle title="Динамика ФОТ" hint="последние 6 месяцев" icon={PieChart} />
          <SalaryExpensesChart
            trend={dashboard?.payrollTrend || []}
            currentMonthName={monthLabel(month, { short: true })}
            currentGross={gross}
            currency={currency}
            height={230}
          />
        </section>

        <aside className="finance-side">
          <section className="card">
            <SectionTitle title="Статус периода" hint={monthLabel(month)} icon={CalendarClock} />
            <div className="finance-status">
              <Badge tone={statusMeta.tone} dot>{statusMeta.label}</Badge>
              <p>{statusMeta.description}</p>
              <div className="finance-status-meta">
                <div className="finance-status-row"><span>Сотрудников в расчёте</span><strong>{employees}</strong></div>
                <div className="finance-status-row"><span>К выплате</span><strong>{formatMoney(net, currency)}</strong></div>
                <div className="finance-status-row"><span>День выплаты</span><strong>{dashboard?.settings?.payoutDay ?? '—'} число</strong></div>
                {payroll?.period?.approvedAt && (
                  <div className="finance-status-row"><span>Утверждено</span><strong>{formatDate(payroll.period.approvedAt)}</strong></div>
                )}
                {payroll?.period?.paidAt && (
                  <div className="finance-status-row"><span>Выплачено</span><strong>{formatDate(payroll.period.paidAt)}</strong></div>
                )}
              </div>
            </div>
          </section>

          <section className="card">
            <SectionTitle title="Быстрые переходы" icon={ArrowUpRight} />
            <div className="side-action-stack">
              <Link to="/admin/payroll" className="quick-action">
                <span className="quick-icon"><Wallet size={20} /></span>
                <span><strong>Зарплаты</strong><small>Расчёт и начисления</small></span>
                <ArrowUpRight size={16} />
              </Link>
              <Link to="/admin/payroll?tab=payouts" className="quick-action">
                <span className="quick-icon"><CreditCard size={20} /></span>
                <span><strong>Выплаты</strong><small>Статусы и даты выплат</small></span>
                <ArrowUpRight size={16} />
              </Link>
            </div>
          </section>
        </aside>
      </div>

      <section className="card">
        <SectionTitle title="Структура фонда оплаты труда" hint={monthLabel(month)} icon={ReceiptText} />
        <DataTable
          columns={fotColumns}
          rows={fotRows}
          rowKey="id"
          footer={[
            'Итого начислено',
            formatMoney(gross, currency),
            gross > 0 ? '100%' : '—'
          ]}
          emptyTitle="Нет данных о начислениях"
          emptyDescription="Сформируйте расчёт зарплаты, чтобы увидеть структуру ФОТ."
        />
      </section>

      <section className="card">
        <SectionTitle
          title="Начисления по сотрудникам"
          hint={`${items.length} сотрудников`}
          icon={Users}
        />
        <DataTable
          columns={employeeColumns}
          rows={items}
          rowKey="employeeId"
          footer={[
            'Итого',
            `${employees} чел.`,
            formatHours(totals.hours || 0),
            formatMoney(gross, currency),
            formatMoney(tax, currency),
            formatMoney(net, currency)
          ]}
          emptyTitle="Сотрудники не найдены"
          emptyDescription="В расчёте за выбранный период пока нет сотрудников."
        />
      </section>
    </div>
  );
}
