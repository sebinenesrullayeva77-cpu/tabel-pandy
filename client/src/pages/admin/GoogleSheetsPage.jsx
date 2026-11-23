import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, CheckCircle2, Cloud, ExternalLink, FileSpreadsheet,
  Link2, RefreshCw, Settings, Sparkles, UploadCloud
} from 'lucide-react';
import {
  PageHeader, Badge, LoadingBlock, ErrorState, SectionTitle, Spinner
} from '../../components/UI.jsx';
import { MonthPicker } from '../../components/MonthPicker.jsx';
import { ReportTypePicker } from '../../components/reports/ReportTypePicker.jsx';
import { ExportButton } from '../../components/reports/ExportButton.jsx';
import { DataTable } from '../../components/DataTable.jsx';
import { ImportModal } from '../../components/ImportModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';
import { currentMonth, formatDateTime, monthLabel } from '../../lib/format.js';
import { ACTION_LABELS, REPORT_TYPES } from '../../lib/constants.js';

const REPORT_ICONS = {
  timesheet: FileSpreadsheet,
  payroll: Sparkles,
  employees: UploadCloud
};

function historyDetails(log) {
  const details = log.details || {};
  if (details.type) {
    const type = REPORT_TYPES.find((item) => item.id === details.type);
    const parts = [type?.label || details.type];
    if (details.month) parts.push(monthLabel(details.month));
    if (details.sheetName) parts.push(`лист «${details.sheetName}»`);
    return parts.join(' · ');
  }
  if (details.total !== undefined) {
    return `Строк: ${details.total} · создано: ${details.created ?? 0} · пропущено: ${details.skipped ?? 0}`;
  }
  return log.entityId || '—';
}

export function GoogleSheetsPage() {
  const toast = useToast();
  const { month: globalMonth, setMonth: setGlobalMonth } = useOutletContext() || {};
  const month = globalMonth || currentMonth();
  const setMonth = setGlobalMonth || (() => {});
  const [status, setStatus] = useState(null);
  const [history, setHistory] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [testing, setTesting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [result, setResult] = useState(null);
  const [form, setForm] = useState({
    type: 'timesheet',
    spreadsheetId: '',
    sheetName: '',
    shareWith: '',
    departmentId: ''
  });

  const load = async (showLoading = true) => {
    if (showLoading) setLoading(true);
    setRefreshing(true);
    try {
      const [statusData, auditData, departmentData] = await Promise.all([
        api.get('/reports/google/status'),
        api.get('/audit?action=google&limit=20'),
        api.get('/departments')
      ]);
      setStatus(statusData);
      setHistory(auditData.logs || []);
      setDepartments(departmentData.departments || []);
      setError(null);
    } catch (requestError) {
      setError(requestError);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
    try {
      const saved = JSON.parse(localStorage.getItem('panda.google.target') || 'null');
      if (saved) {
        setForm((previous) => ({
          ...previous,
          spreadsheetId: saved.spreadsheetId || '',
          sheetName: saved.sheetName || ''
        }));
      }
    } catch {
      // Ignore malformed local settings.
    }
  }, []);

  const selectedType = REPORT_TYPES.find((type) => type.id === form.type) || REPORT_TYPES[0];
  const isEmployees = form.type === 'employees';

  const changeType = (nextType) => {
    const next = REPORT_TYPES.find((type) => type.id === nextType);
    setForm((previous) => ({
      ...previous,
      type: nextType,
      sheetName: (!previous.sheetName || REPORT_TYPES.some((type) => type.label === previous.sheetName))
        ? next?.label || ''
        : previous.sheetName
    }));
    setResult(null);
  };

  const submitExport = async (event) => {
    event.preventDefault();
    if (!status?.configured) {
      toast.error('Google Sheets не подключён. Настройте сервисный ключ в разделе «Настройки».');
      return;
    }
    setExporting(true);
    setResult(null);
    try {
      const payload = await api.post('/reports/google/export', {
        type: form.type,
        month: isEmployees ? null : month,
        spreadsheetId: form.spreadsheetId || null,
        sheetName: form.sheetName || null,
        shareWith: form.shareWith || null,
        departmentId: form.departmentId || null
      });
      setResult(payload);
      try {
        localStorage.setItem('panda.google.target', JSON.stringify({
          spreadsheetId: payload.spreadsheetId || form.spreadsheetId,
          sheetName: payload.sheetName || form.sheetName
        }));
      } catch {
        // Ignore storage errors.
      }
      toast.success(payload.message || 'Данные выгружены в Google Sheets');
      load(false);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось выгрузить данные в Google Sheets');
    } finally {
      setExporting(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    try {
      const payload = await api.post('/reports/google/test', {});
      toast.success(`Подключение работает: ${payload.serviceAccountEmail}`);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось проверить подключение');
    } finally {
      setTesting(false);
    }
  };

  const historyRows = useMemo(
    () => history.filter((log) => log.action === 'report.google_exported' || log.action === 'employees.google_imported'),
    [history]
  );

  const historyColumns = [
    {
      key: 'createdAt',
      label: 'Когда',
      render: (row) => <span className="cell-muted">{formatDateTime(row.createdAt)}</span>
    },
    {
      key: 'action',
      label: 'Операция',
      render: (row) => (
        <Badge tone={row.action === 'employees.google_imported' ? 'info' : 'success'}>
          {ACTION_LABELS[row.action] || row.action}
        </Badge>
      )
    },
    {
      key: 'details',
      label: 'Детали',
      render: (row) => <span className="cell-stack"><strong>{historyDetails(row)}</strong></span>
    },
    {
      key: 'actorName',
      label: 'Автор',
      render: (row) => row.actorName || 'Система'
    }
  ];

  return (
    <div className="page-stack google-sheets-page">
      <PageHeader
        eyebrow="Интеграция"
        title="Google Sheets"
        description="Подключение таблицы и листа, ручная выгрузка отчётов и импорт сотрудников из Google Таблиц."
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={() => load(false)} disabled={refreshing}>
              {refreshing ? <Spinner size={16} /> : <RefreshCw size={16} />}
              Обновить
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setImportOpen(true)}>
              <UploadCloud size={16} /> Импорт сотрудников
            </button>
          </>
        )}
      />

      {error && <ErrorState error={error} />}
      {loading && !status && <LoadingBlock label="Проверяем Google Sheets…" rows={4} />}

      <div className="google-layout">
        <section className="card google-form-card">
          <SectionTitle title="Настройка выгрузки" hint="таблица и лист" icon={Cloud} />
          <ReportTypePicker
            types={REPORT_TYPES}
            value={form.type}
            onChange={changeType}
            icons={REPORT_ICONS}
          />

          <form className="form-stack" onSubmit={submitExport}>
            <div className="form-grid form-grid-2">
              {!isEmployees && (
                <div className="field">
                  <span className="field-label">Период</span>
                  <MonthPicker month={month} onChange={setMonth} className="month-picker-block" />
                </div>
              )}
              {!isEmployees && (
                <label className="field">
                  <span className="field-label">Отдел</span>
                  <select
                    value={form.departmentId}
                    onChange={(event) => setForm((previous) => ({ ...previous, departmentId: event.target.value }))}
                  >
                    <option value="">Все отделы</option>
                    {departments.map((department) => (
                      <option key={department.id} value={department.id}>{department.name}</option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="field">
              <span className="field-label">ID или ссылка на существующую таблицу</span>
              <input
                value={form.spreadsheetId}
                onChange={(event) => setForm((previous) => ({ ...previous, spreadsheetId: event.target.value }))}
                placeholder="Необязательно — PANDA создаст новую таблицу"
              />
              <span className="field-hint">Ссылка вида https://docs.google.com/spreadsheets/d/… тоже подойдёт.</span>
            </label>

            <div className="form-grid form-grid-2">
              <label className="field">
                <span className="field-label">Имя листа</span>
                <input
                  value={form.sheetName}
                  onChange={(event) => setForm((previous) => ({ ...previous, sheetName: event.target.value }))}
                  placeholder={selectedType?.label || 'Лист отчёта'}
                />
              </label>
              <label className="field">
                <span className="field-label">Выдать доступ, email</span>
                <input
                  type="email"
                  value={form.shareWith}
                  onChange={(event) => setForm((previous) => ({ ...previous, shareWith: event.target.value }))}
                  placeholder="Бухгалтер или руководитель"
                />
                <span className="field-hint">Только при создании новой таблицы</span>
              </label>
            </div>

            {!status?.configured && (
              <div className="alert alert-warning">
                <AlertTriangle size={17} />
                <span>
                  Google Sheets не подключён. Сервисный ключ задаётся в <code>.env</code> и управляется через раздел «Настройки».
                </span>
              </div>
            )}

            <div className="report-actions">
              <ExportButton
                type="submit"
                loading={exporting}
                loadingLabel="Выгружаем…"
                label="Выгрузить в Google Sheets"
                icon={Cloud}
                size="lg"
                disabled={!status?.configured}
              />
              <Link to="/admin/settings" className="btn btn-secondary btn-lg">
                <Settings size={17} /> Настройки
              </Link>
            </div>
          </form>

          {result && (
            <div className="google-success google-result">
              <span className="google-success-icon"><CheckCircle2 size={28} /></span>
              <h3>{result.created ? 'Таблица создана' : 'Данные выгружены'}</h3>
              <p>{result.message}</p>
              <div className="google-success-meta">
                <span>Лист</span><strong>{result.sheetName}</strong>
                <span>Строк</span><strong>{result.rows}</strong>
                <span>Таблица</span><code>{result.spreadsheetId}</code>
              </div>
              <a className="google-link" href={result.spreadsheetUrl} target="_blank" rel="noreferrer">
                Открыть таблицу <ExternalLink size={14} />
              </a>
            </div>
          )}
        </section>

        <aside className="google-side">
          <section className={`card google-card ${status?.configured ? 'is-ready' : ''}`}>
            <div className="google-card-head">
              <span className="google-icon">
                <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M6 2h8l5 5v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z" />
                  <path fill="#34A853" d="M14 2v5h5Z" />
                  <path fill="#fff" d="M8 11h8v1.5H8zm0 3h8v1.5H8zm0 3h5v1.5H8z" />
                </svg>
              </span>
              <div className="google-card-copy">
                <h3>Подключение</h3>
                {status?.configured ? (
                  <span className="google-status google-status-online">
                    <span className="google-status-dot" />
                    Сервисный аккаунт подключён
                  </span>
                ) : (
                  <span className="google-status google-status-offline">
                    <span className="google-status-dot" />
                    Не настроено
                  </span>
                )}
              </div>
              {status && (
                <Badge tone={status.configured ? 'success' : 'warning'} dot>
                  {status.configured ? 'Онлайн' : 'Офлайн'}
                </Badge>
              )}
            </div>
            {status ? (
              <>
                <p className="google-message">{status.message}</p>
                {status.serviceAccountEmail && (
                  <div className="service-account">
                    <span>Сервисный email</span>
                    <code>{status.serviceAccountEmail}</code>
                  </div>
                )}
                {status.projectId && (
                  <div className="service-account">
                    <span>Проект</span>
                    <code>{status.projectId}</code>
                  </div>
                )}
                <div className="google-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={testConnection}
                    disabled={testing || !status.configured}
                  >
                    {testing ? <Spinner size={14} /> : <RefreshCw size={14} />}
                    Проверить связь
                  </button>
                  <Link to="/admin/settings" className="btn btn-ghost btn-sm">
                    <Settings size={14} /> Настройки
                  </Link>
                </div>
              </>
            ) : <span className="muted-text">Проверяем…</span>}
          </section>

          <section className="card">
            <SectionTitle title="Импорт сотрудников" icon={UploadCloud} />
            <p className="muted-text card-copy">
              Загрузите команду из Google Таблицы. Структура листа должна совпадать с шаблоном импорта сотрудников.
            </p>
            <div className="side-action-stack">
              <button type="button" className="btn btn-primary" onClick={() => setImportOpen(true)}>
                <UploadCloud size={16} /> Импортировать из Google
              </button>
              <Link to="/admin/excel" className="btn btn-secondary">
                <FileSpreadsheet size={15} /> Шаблоны в Excel
              </Link>
            </div>
          </section>

          <section className="card card-tint">
            <span className="card-tint-icon"><Link2 size={20} /></span>
            <h3>Как работает синхронизация</h3>
            <p>PANDA пишет данные напрямую в Google Sheets через официальный API. Таблица создаётся на Диске сервисного аккаунта.</p>
            <a
              href="https://developers.google.com/sheets/api/guides/concepts"
              target="_blank"
              rel="noreferrer"
              className="card-link"
            >
              Документация Google <ExternalLink size={14} />
            </a>
          </section>
        </aside>
      </div>

      <section className="card">
        <SectionTitle
          title="История синхронизации"
          hint={`${historyRows.length} операций`}
          icon={RefreshCw}
          action={(
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => load(false)} disabled={refreshing}>
              {refreshing ? <Spinner size={14} /> : <RefreshCw size={14} />}
              Обновить
            </button>
          )}
        />
        <DataTable
          columns={historyColumns}
          rows={historyRows}
          rowKey="id"
          emptyTitle="История пока пуста"
          emptyDescription="Выгрузите отчёт или импортируйте сотрудников — операции появятся здесь."
          emptyIcon={RefreshCw}
        />
      </section>

      <section className="card card-tint">
        <span className="card-tint-icon"><ArrowUpRight size={20} /></span>
        <h3>Нужен файл, а не Google Таблица?</h3>
        <p>На странице «Excel» можно скачать шаблоны импорта и выгрузить табель, расчёт зарплаты или список сотрудников в .xlsx и .csv.</p>
        <Link to="/admin/excel" className="btn btn-secondary btn-sm">
          Перейти в Excel <ArrowUpRight size={15} />
        </Link>
      </section>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="employees"
        defaultTab="google"
        onImported={(payload) => {
          toast.success(`Импорт: добавлено ${payload.created ?? 0}, пропущено ${payload.skipped ?? 0}`);
          load(false);
        }}
      />
    </div>
  );
}
