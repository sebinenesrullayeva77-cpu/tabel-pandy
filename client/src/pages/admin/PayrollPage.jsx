import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowUpRight, BadgeRussianRuble, CalendarClock, CheckCircle2,
  ChevronRight, Coins, Download, FileText, PencilLine, ReceiptText,
  RefreshCw, Search, ShieldCheck, Sparkles, Undo2, Wallet
} from 'lucide-react';
import {
  PageHeader, StatCard, Badge, LoadingBlock, ErrorState, EmptyState, SectionTitle, Spinner
} from '../../components/UI.jsx';
import { MonthPicker } from '../../components/MonthPicker.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { Modal, ConfirmDialog } from '../../components/Modal.jsx';
import { PayslipDrawer } from '../../components/PayslipDrawer.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, downloadFile } from '../../lib/api.js';
import {
  currentMonth, formatDateTime, formatHours, formatMoney, monthLabel, plural
} from '../../lib/format.js';
import { PAYROLL_STATUSES } from '../../lib/constants.js';

function statusMeta(data) {
  if (!data) return PAYROLL_STATUSES.preview;
  if (data.preview || !data.period) return PAYROLL_STATUSES.preview;
  return PAYROLL_STATUSES[data.period.status] || PAYROLL_STATUSES.draft;
}

export function PayrollPage() {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [data, setData] = useState(null);
  const [periods, setPeriods] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [query, setQuery] = useState('');
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generateForm, setGenerateForm] = useState({ notes: '', autoFillMissing: true });
  const [generating, setGenerating] = useState(false);
  const [statusTarget, setStatusTarget] = useState(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [selectedItemKey, setSelectedItemKey] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([
      api.get(`/payroll?month=${month}`),
      api.get('/payroll/periods')
    ])
      .then(([payroll, periodData]) => {
        if (!alive) return;
        setData(payroll);
        setPeriods(periodData.periods);
        setError(null);
      })
      .catch((requestError) => {
        if (alive) setError(requestError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [month, refreshKey]);

  const refresh = () => setRefreshKey((value) => value + 1);

  const currency = data?.settings?.currency || 'RUB';
  const meta = statusMeta(data);
  const items = data?.items || [];
  const periodStatus = data?.period?.status || null;
  const isPreview = !data?.period;
  const isDraft = periodStatus === 'draft';
  const isApproved = periodStatus === 'approved';
  const isPaid = periodStatus === 'paid';
  const selectedItem = items.find((item) => (item.id || `preview-${item.employeeId}`) === selectedItemKey) || null;

  const visibleItems = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) =>
      item.fullName.toLowerCase().includes(term) ||
      String(item.departmentName || '').toLowerCase().includes(term) ||
      String(item.position || '').toLowerCase().includes(term)
    );
  }, [items, query]);

  const openGenerate = () => {
    setGenerateForm({ notes: data?.period?.notes || '', autoFillMissing: true });
    setGenerateOpen(true);
  };

  const generate = async (event) => {
    event.preventDefault();
    setGenerating(true);
    try {
      const result = await api.post('/payroll/generate', { month, ...generateForm });
      setData(result);
      setGenerateOpen(false);
      toast.success(`Расчёт за ${monthLabel(month).toLowerCase()} сформирован`);
      refresh();
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось рассчитать зарплату');
    } finally {
      setGenerating(false);
    }
  };

  const changeStatus = async () => {
    if (!statusTarget) return;
    setStatusLoading(true);
    try {
      const result = await api.post('/payroll/status', { month, status: statusTarget });
      setData(result);
      setStatusTarget(null);
      const messages = {
        approved: 'Зарплата утверждена, табель закрыт',
        paid: 'Выплата отмечена как произведённая',
        draft: 'Период возвращён в черновик, табель открыт'
      };
      toast.success(messages[statusTarget] || 'Статус обновлён');
      refresh();
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось изменить статус');
    } finally {
      setStatusLoading(false);
    }
  };

  const exportPayroll = async () => {
    setExporting(true);
    try {
      await downloadFile(`/reports/export?type=payroll&format=xlsx&month=${month}`, `panda-payroll-${month}.xlsx`);
      toast.success('Расчёт выгружен в Excel');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось выгрузить расчёт');
    } finally {
      setExporting(false);
    }
  };

  const onItemSaved = (result, message) => {
    setData((previous) => previous ? ({
      ...previous,
      items: previous.items.map((item) => item.id === result.item.id ? result.item : item),
      totals: result.totals,
      period: result.period,
      settings: result.settings ? {
        ...previous.settings,
        workdayHours: result.settings.workdayHours,
        overtimeMultiplier: result.settings.overtimeMultiplier,
        taxRate: result.settings.taxRate,
        currency: result.settings.currency,
        missingDaysPolicy: result.settings.missingDaysPolicy
      } : previous.settings
    }) : previous);
    toast.success(message || 'Расчёт обновлён');
  };

  const statusActions = [];
  if (isDraft) {
    statusActions.push({ label: 'Утвердить', status: 'approved', icon: CheckCircle2, tone: 'primary' });
  }
  if (isApproved) {
    statusActions.push({ label: 'Выплатить', status: 'paid', icon: Wallet, tone: 'primary' });
  }
  if (isApproved || isPaid) {
    statusActions.push({ label: 'В черновик', status: 'draft', icon: Undo2, tone: 'ghost' });
  }

  const statusDialogCopy = {
    approved: {
      title: 'Утвердить зарплату?',
      message: `Расчёт за ${monthLabel(month).toLowerCase()} будет зафиксирован, а табель закрыт для изменений. Сотрудники увидят суммы в личном кабинете.`,
      confirmLabel: 'Утвердить расчёт',
      danger: false
    },
    paid: {
      title: 'Отметить выплату?',
      message: `Все ${items.length} ${plural(items.length, 'сотрудник', 'сотрудника', 'сотрудников')} получат статус «Выплачено» в личном кабинете. Убедитесь, что переводы отправлены.`,
      confirmLabel: 'Да, выплачено',
      danger: false
    },
    draft: {
      title: 'Вернуть в черновик?',
      message: 'Период снова станет редактируемым, табель откроется. Сотрудники перестанут видеть суммы за этот месяц, пока расчёт не будет утверждён снова.',
      confirmLabel: 'Вернуть в черновик',
      danger: true
    }
  };
  const dialog = statusTarget ? statusDialogCopy[statusTarget] : null;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Выплаты"
        title="Зарплата"
        description="Расчёт по табелю, надбавки, НДФЛ и контроль статусов выплат."
        actions={(
          <>
            <MonthPicker month={month} onChange={setMonth} />
            <button type="button" className="btn btn-secondary" onClick={exportPayroll} disabled={exporting || !data}>
              {exporting ? <Spinner size={16} /> : <Download size={16} />} Excel
            </button>
            {isDraft ? (
              <>
                <button type="button" className="btn btn-secondary" onClick={openGenerate}>
                  <RefreshCw size={16} /> Пересчитать
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setStatusTarget('approved')}>
                  <CheckCircle2 size={16} /> Утвердить
                </button>
              </>
            ) : isApproved ? (
              <button type="button" className="btn btn-primary" onClick={() => setStatusTarget('paid')}>
                <Wallet size={16} /> Отметить выплату
              </button>
            ) : isPaid ? (
              <button type="button" className="btn btn-secondary" onClick={() => setStatusTarget('draft')}>
                <Undo2 size={16} /> В черновик
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={openGenerate}>
                <Sparkles size={16} /> Рассчитать месяц
              </button>
            )}
          </>
        )}
      />

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}
      {loading && !data && <LoadingBlock label="Считаем выплаты…" rows={8} />}

      {data && (
        <>
          <section className={`payroll-status-card status-${meta.tone}`}>
            <div className="payroll-status-main">
              <span className="payroll-status-icon">
                {isPaid ? <Wallet size={23} /> : isApproved ? <ShieldCheck size={23} /> : isDraft ? <FileText size={23} /> : <Sparkles size={23} />}
              </span>
              <div>
                <div className="payroll-status-title">
                  <h2>{meta.label}</h2>
                  <Badge tone={meta.tone} dot>{monthLabel(month)}</Badge>
                </div>
                <p>{meta.description}</p>
                <div className="payroll-status-meta">
                  {data.period?.createdAt && <span>Создан {formatDateTime(data.period.createdAt)}</span>}
                  {data.period?.approvedAt && <span>Утверждён {formatDateTime(data.period.approvedAt)}</span>}
                  {data.period?.paidAt && <span>Выплачен {formatDateTime(data.period.paidAt)}</span>}
                  {isPreview && <span>Предварительный расчёт по текущему табелю</span>}
                </div>
              </div>
            </div>
            <div className="payroll-status-actions">
              {isPreview && (
                <button type="button" className="btn btn-primary" onClick={openGenerate}>
                  <Sparkles size={16} /> Зафиксировать расчёт
                </button>
              )}
              {isDraft && (
                <>
                  <button type="button" className="btn btn-ghost" onClick={openGenerate}>Пересчитать</button>
                  <button type="button" className="btn btn-primary" onClick={() => setStatusTarget('approved')}>Утвердить</button>
                </>
              )}
              {isApproved && <button type="button" className="btn btn-primary" onClick={() => setStatusTarget('paid')}>Выплатить</button>}
              {isPaid && <button type="button" className="btn btn-secondary" onClick={() => setStatusTarget('draft')}>Открыть период</button>}
            </div>
          </section>

          {data.totals.missingDays > 0 && (
            <div className="alert alert-warning alert-inline">
              <AlertTriangle size={18} />
              <span>
                {data.totals.missingDays} рабочих {plural(data.totals.missingDays, 'день', 'дня', 'дней')} без отметки.
                {data.settings?.missingDaysPolicy === 'standard'
                  ? ' Они учтены как стандартные и оплачены.'
                  : ' Они не оплачены — проверьте табель.'}
              </span>
              <a href="/admin/timesheet" className="alert-link">Открыть табель <ArrowUpRight size={14} /></a>
            </div>
          )}

          <div className="kpi-grid kpi-grid-compact">
            <StatCard
              label="К выплате"
              value={formatMoney(data.totals.net, currency, { compact: true })}
              icon={Wallet}
              tone="green"
              sub={<span>{data.totals.employees} {plural(data.totals.employees, 'сотрудник', 'сотрудника', 'сотрудников')}</span>}
            />
            <StatCard
              label="Начислено"
              value={formatMoney(data.totals.gross, currency, { compact: true })}
              icon={Coins}
              tone="blue"
              sub={<span>оклад + надбавки</span>}
            />
            <StatCard
              label="НДФЛ"
              value={formatMoney(data.totals.tax, currency, { compact: true })}
              icon={BadgeRussianRuble}
              tone="amber"
              sub={<span>к перечислению в бюджет</span>}
            />
            <StatCard
              label="Переработки"
              value={formatHours(data.totals.overtimeHours)}
              icon={CalendarClock}
              tone="rose"
              sub={<span>{formatMoney(data.totals.overtimePay, currency, { compact: true })} доплата</span>}
            />
          </div>

          <div className="payroll-layout">
            <section className="card payroll-main-card">
              <SectionTitle
                title="Расчёт по сотрудникам"
                hint={`${items.length} ${plural(items.length, 'строка', 'строки', 'строк')}`}
                icon={ReceiptText}
                action={(
                  <div className="toolbar-search toolbar-search-sm">
                    <Search size={15} />
                    <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти…" aria-label="Поиск в расчёте" />
                  </div>
                )}
              />
              {items.length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="Расчёт пока пуст"
                  description="В выбранном месяце нет сотрудников или ещё не заполнен табель."
                  compact
                />
              ) : visibleItems.length === 0 ? (
                <EmptyState icon={Search} title="Никого не нашли" description="Измените поисковый запрос." compact />
              ) : (
                <div className="table-wrap">
                  <table className="data-table payroll-table">
                    <thead>
                      <tr>
                        <th>Сотрудник</th>
                        <th className="numeric">Дни</th>
                        <th className="numeric">Часы</th>
                        <th className="numeric">Оклад</th>
                        <th className="numeric">Доплаты</th>
                        <th className="numeric">Удержания</th>
                        <th className="numeric">НДФЛ</th>
                        <th className="numeric">К выплате</th>
                        <th aria-label="Действия" />
                      </tr>
                    </thead>
                    <tbody>
                      {visibleItems.map((item) => (
                        <tr key={item.id || item.employeeId}>
                          <td>
                            <div className="person-cell">
                              <Avatar name={item.fullName} size={34} />
                              <span>
                                <strong>{item.fullName}</strong>
                                <small>{item.departmentName || 'Без отдела'} · {item.position}</small>
                              </span>
                            </div>
                          </td>
                          <td className="numeric">
                            <span className="cell-stack align-end">
                              <strong>{item.workedDays}/{item.plannedDays}</strong>
                              {item.missingDays > 0 && <small className="text-warning">{item.missingDays} б/о</small>}
                            </span>
                          </td>
                          <td className="numeric">
                            <span className="cell-stack align-end">
                              <strong>{item.hours}</strong>
                              {item.overtimeHours > 0 && <small className="positive">+{item.overtimeHours} перераб.</small>}
                            </span>
                          </td>
                          <td className="numeric">{formatMoney(item.basePay, currency)}</td>
                          <td className="numeric">
                            {formatMoney(Number(item.overtimePay) + Number(item.bonus), currency)}
                            {item.bonus > 0 && <small className="cell-note">премия {formatMoney(item.bonus, currency)}</small>}
                          </td>
                          <td className="numeric">{item.deduction > 0 ? `− ${formatMoney(item.deduction, currency)}` : '—'}</td>
                          <td className="numeric">{formatMoney(item.tax, currency)}</td>
                          <td className="numeric"><strong className="money-net">{formatMoney(item.net, currency)}</strong></td>
                          <td>
                            <button
                              type="button"
                              className="icon-button"
                              title={isDraft && item.id ? 'Изменить премию или удержание' : 'Открыть расчётный лист'}
                              onClick={() => setSelectedItemKey(item.id || `preview-${item.employeeId}`)}
                            >
                              {isDraft && item.id ? <PencilLine size={16} /> : <ChevronRight size={17} />}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {isPreview && (
                <div className="payroll-preview-note">
                  <Sparkles size={16} />
                  <span>Это предварительный расчёт. Он меняется вместе с табелем, пока вы не зафиксируете период.</span>
                </div>
              )}
            </section>

            <aside className="payroll-side">
              <section className="card">
                <SectionTitle title="Периоды" hint="последние расчёты" icon={CalendarClock} />
                <div className="period-list">
                  {periods.length === 0 && <p className="muted-text">Расчётов ещё не было.</p>}
                  {periods.slice(0, 8).map((period) => {
                    const metaPeriod = PAYROLL_STATUSES[period.status] || PAYROLL_STATUSES.draft;
                    return (
                      <button
                        key={period.id}
                        type="button"
                        className={`period-row ${period.period === month ? 'active' : ''}`}
                        onClick={() => setMonth(period.period)}
                      >
                        <span className="period-main">
                          <strong>{monthLabel(period.period)}</strong>
                          <small>{period.employees} {plural(period.employees, 'сотрудник', 'сотрудника', 'сотрудников')} · {formatMoney(period.net, currency, { compact: true })}</small>
                        </span>
                        <Badge tone={metaPeriod.tone}>{metaPeriod.label}</Badge>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="card payroll-summary-card">
                <SectionTitle title="Структура фонда" icon={Coins} />
                <div className="fund-breakdown">
                  <span><i className="fund-dot fund-green" /> Оклад <strong>{formatMoney(data.totals.basePay, currency, { compact: true })}</strong></span>
                  <span><i className="fund-dot fund-blue" /> Переработка <strong>{formatMoney(data.totals.overtimePay, currency, { compact: true })}</strong></span>
                  <span><i className="fund-dot fund-cyan" /> Почасовая оплата <strong>{formatMoney(data.totals.hourlyPay, currency, { compact: true })}</strong></span>
                  <span><i className="fund-dot fund-amber" /> Премии <strong>{formatMoney(data.totals.bonus, currency, { compact: true })}</strong></span>
                  <span><i className="fund-dot fund-rose" /> НДФЛ <strong>{formatMoney(data.totals.tax, currency, { compact: true })}</strong></span>
                  <div className="fund-total"><span>К выплате</span><strong>{formatMoney(data.totals.net, currency)}</strong></div>
                </div>
                <div className="payroll-settings-note">
                  <span>Норма дня: {formatHours(data.settings?.workdayHours || 8)}</span>
                  <span>Переработка ×{data.settings?.overtimeMultiplier || 1}</span>
                </div>
              </section>

              {statusActions.length > 0 && (
                <section className="card">
                  <SectionTitle title="Следующий шаг" icon={ShieldCheck} />
                  <div className="side-action-stack">
                    {statusActions.map((action) => {
                      const Icon = action.icon;
                      return (
                        <button
                          key={action.status}
                          type="button"
                          className={`btn ${action.tone === 'primary' ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setStatusTarget(action.status)}
                        >
                          <Icon size={16} /> {action.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </aside>
          </div>
        </>
      )}

      <Modal
        open={generateOpen}
        onClose={generating ? undefined : () => setGenerateOpen(false)}
        title={isDraft ? 'Пересчитать зарплату' : 'Рассчитать зарплату'}
        description={`Период: ${monthLabel(month)}. Расчёт сохранит премии и удержания, если период уже существует.`}
        icon={Sparkles}
        dismissible={!generating}
        footer={(
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setGenerateOpen(false)} disabled={generating}>Отмена</button>
            <button type="submit" form="payroll-generate-form" className="btn btn-primary" disabled={generating}>
              {generating ? <Spinner size={17} /> : <Sparkles size={17} />}
              {generating ? 'Считаем…' : (isDraft ? 'Пересчитать' : 'Сформировать расчёт')}
            </button>
          </>
        )}
      >
        <form id="payroll-generate-form" className="form-stack" onSubmit={generate}>
          <div className="alert alert-info">
            <Sparkles size={17} />
            <span>Расчёт учитывает оклад, отработанные дни, отпуска, больничные и переработки по текущему табелю.</span>
          </div>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={generateForm.autoFillMissing}
              onChange={(event) => setGenerateForm((previous) => ({ ...previous, autoFillMissing: event.target.checked }))}
            />
            <span className="switch-ui" />
            <span>
              <strong>Заполнить пропущенные рабочие дни</strong>
              <small>Перед расчётом пустые дни до сегодня будут отмечены как стандартные</small>
            </span>
          </label>
          <label className="field">
            <span className="field-label">Комментарий к периоду</span>
            <textarea
              rows={2}
              maxLength={1000}
              value={generateForm.notes}
              onChange={(event) => setGenerateForm((previous) => ({ ...previous, notes: event.target.value }))}
              placeholder="Например, закрытие месяца или комментарий для команды"
            />
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={dialog?.title}
        message={dialog?.message}
        confirmLabel={dialog?.confirmLabel}
        onCancel={() => setStatusTarget(null)}
        onConfirm={changeStatus}
        loading={statusLoading}
        danger={dialog?.danger}
      />

      <PayslipDrawer
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItemKey(null)}
        item={selectedItem}
        month={month}
        currency={currency}
        editable={isDraft}
        onSaved={onItemSaved}
      />
    </div>
  );
}
