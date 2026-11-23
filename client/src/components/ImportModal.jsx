import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle, CalendarDays, CheckCircle2, Download, FileSpreadsheet, FileUp,
  Link2, ReceiptText, Sheet, UploadCloud, UsersRound
} from 'lucide-react';
import { Modal } from './Modal.jsx';
import { Spinner } from './UI.jsx';
import { api, downloadFile } from '../lib/api.js';
import { monthLabel } from '../lib/format.js';

const IMPORT_TYPES = {
  employees: {
    title: 'Импорт сотрудников',
    description: 'Загрузите команду из Excel, CSV или Google Sheets — дубли будут пропущены.',
    endpoint: '/reports/import/employees',
    templateEndpoint: '/reports/template/employees',
    templateName: 'panda-import-employees-template.xlsx',
    icon: UsersRound,
    helpTitle: 'Как подготовить файл',
    helpText: 'Первая строка — заголовки. Обязательны: ФИО, Должность, Дата приёма. Остальные колонки необязательны.',
    infoText: 'Сотрудники с совпадающим табельным номером или email не будут созданы повторно. Проверьте данные после импорта.',
    allowGoogle: true
  },
  timesheet: {
    title: 'Импорт табеля',
    description: 'Загрузите записи табеля из Excel или CSV — даты и часы обновят существующие записи.',
    endpoint: '/reports/import/timesheet',
    templateEndpoint: '/reports/template/timesheet',
    templateName: 'panda-import-timesheet-template.xlsx',
    icon: CalendarDays,
    helpTitle: 'Как подготовить табель',
    helpText: 'Обязательны: табельный номер или ФИО, дата и тип записи. Для отпуска и больничного часы можно оставить пустыми.',
    infoText: 'Записи с той же датой и сотрудником будут обновлены. Закрытые периоды изменить нельзя.',
    allowGoogle: false,
    needsMonth: true
  },
  accruals: {
    title: 'Импорт начислений',
    description: 'Загрузите премии и удержания по сотрудникам за выбранный месяц.',
    endpoint: '/reports/import/accruals',
    templateEndpoint: '/reports/template/accruals',
    templateName: 'panda-import-accruals-template.xlsx',
    icon: ReceiptText,
    helpTitle: 'Как подготовить начисления',
    helpText: 'Обязательны: табельный номер или ФИО и хотя бы одно значение — премия или удержание.',
    infoText: 'Если период ещё не рассчитан, PANDA создаст черновик расчёта. Утверждённые периоды изменить нельзя.',
    allowGoogle: false,
    needsMonth: true
  }
};

export function ImportModal({
  open,
  onClose,
  onImported,
  type = 'employees',
  month,
  defaultTab = 'file'
}) {
  const config = IMPORT_TYPES[type] || IMPORT_TYPES.employees;
  const [tab, setTab] = useState('file');
  const [file, setFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [googleStatus, setGoogleStatus] = useState(null);
  const [googleForm, setGoogleForm] = useState({ spreadsheetId: '', range: 'A1:Z1000' });
  const [downloading, setDownloading] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab === 'google' && config.allowGoogle ? 'google' : 'file');
    setFile(null);
    setDragging(false);
    setSubmitting(false);
    setError('');
    setResult(null);
    setGoogleForm({ spreadsheetId: '', range: 'A1:Z1000' });
    if (config.allowGoogle) {
      api.get('/reports/google/status')
        .then(setGoogleStatus)
        .catch(() => setGoogleStatus({ configured: false }));
    } else {
      setGoogleStatus(null);
    }
  }, [open, type, defaultTab, config.allowGoogle]);

  const pickFile = (selected) => {
    if (!selected) return;
    const name = selected.name.toLowerCase();
    if (!name.endsWith('.xlsx') && !name.endsWith('.csv') && !name.endsWith('.xlsm')) {
      setError('Поддерживаются файлы Excel (.xlsx) и CSV (.csv)');
      return;
    }
    setFile(selected);
    setError('');
    setResult(null);
  };

  const submitFile = async (event) => {
    event.preventDefault();
    if (!file) {
      setError('Выберите файл для импорта');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (config.needsMonth && month) formData.append('month', month);
      const payload = await api.upload(config.endpoint, formData);
      setResult(payload);
      onImported?.(payload);
    } catch (requestError) {
      setError(requestError.message || 'Не удалось выполнить импорт');
    } finally {
      setSubmitting(false);
    }
  };

  const submitGoogle = async (event) => {
    event.preventDefault();
    if (!googleForm.spreadsheetId.trim()) {
      setError('Укажите ID или ссылку на Google-таблицу');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const payload = await api.post('/reports/google/import-employees', {
        spreadsheetId: googleForm.spreadsheetId,
        range: googleForm.range || 'A1:Z1000'
      });
      setResult(payload);
      onImported?.(payload);
    } catch (requestError) {
      setError(requestError.message || 'Не удалось выполнить импорт из Google Sheets');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadTemplate = async () => {
    setDownloading(true);
    setError('');
    try {
      await downloadFile(config.templateEndpoint, config.templateName);
    } catch (requestError) {
      setError(requestError.message || 'Не удалось скачать шаблон');
    } finally {
      setDownloading(false);
    }
  };

  const Icon = config.icon || UploadCloud;

  return (
    <Modal
      open={open}
      onClose={submitting ? undefined : onClose}
      title={config.title}
      description={config.description}
      icon={Icon}
      size="lg"
      dismissible={!submitting}
      footer={result ? (
        <button type="button" className="btn btn-primary" onClick={onClose}>Готово</button>
      ) : (
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={submitting}>Отмена</button>
          <button
            type="submit"
            form={tab === 'file' ? 'import-file-form' : 'import-google-form'}
            className="btn btn-primary"
            disabled={submitting || (tab === 'google' && googleStatus && !googleStatus.configured)}
          >
            {submitting ? <Spinner size={17} /> : <UploadCloud size={17} />}
            {submitting ? 'Импортируем…' : 'Импортировать'}
          </button>
        </>
      )}
    >
      {result ? (
        <div className="import-result">
          <span className="import-result-icon"><CheckCircle2 size={28} /></span>
          <h3>Импорт завершён</h3>
          <p>
            Обработано {result.total} строк. Добавлено: {result.created ?? 0},
            {result.updated !== undefined ? ` обновлено: ${result.updated},` : ''} пропущено: {result.skipped}.
          </p>
          <div className="import-result-stats">
            <span><strong>{result.created ?? 0}</strong><small>добавлено</small></span>
            {result.updated !== undefined && (
              <span><strong>{result.updated}</strong><small>обновлено</small></span>
            )}
            <span><strong>{result.skipped ?? 0}</strong><small>пропущено</small></span>
            <span className={result.errors?.length ? 'text-danger' : ''}><strong>{result.errors?.length || 0}</strong><small>ошибок</small></span>
          </div>
          {result.errors?.length > 0 && (
            <div className="import-errors">
              <h4><AlertCircle size={16} /> Строки с ошибками</h4>
              <ul>
                {result.errors.slice(0, 20).map((item, index) => (
                  <li key={index}>
                    <span>Строка {item.row || index + 2}</span>
                    {item.message || item.error || String(item)}
                  </li>
                ))}
              </ul>
              {result.errors.length > 20 && <p>…и ещё {result.errors.length - 20}.</p>}
            </div>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setResult(null); setFile(null); }}>
            Загрузить ещё файл
          </button>
        </div>
      ) : (
        <>
          {config.allowGoogle && (
            <div className="modal-tabs">
              <button type="button" className={tab === 'file' ? 'active' : ''} onClick={() => { setTab('file'); setError(''); }}>
                <FileUp size={16} /> Excel или CSV
              </button>
              <button type="button" className={tab === 'google' ? 'active' : ''} onClick={() => { setTab('google'); setError(''); }}>
                <Link2 size={16} /> Google Sheets
              </button>
            </div>
          )}

          {error && <div className="alert alert-error" role="alert">{error}</div>}

          {tab === 'file' ? (
            <form id="import-file-form" className="form-stack" onSubmit={submitFile}>
              {config.needsMonth && month && (
                <div className="alert alert-info">
                  <CalendarDays size={17} />
                  <span>Период импорта: {monthLabel(month)}. Даты вне этого периода будут пропущены.</span>
                </div>
              )}
              <div
                className={`file-drop ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`}
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  pickFile(event.dataTransfer.files?.[0]);
                }}
                onClick={() => inputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click(); }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".xlsx,.csv,.xlsm"
                  hidden
                  onChange={(event) => pickFile(event.target.files?.[0])}
                />
                {file ? (
                  <>
                    <span className="file-drop-icon file-ready"><FileSpreadsheet size={28} /></span>
                    <strong>{file.name}</strong>
                    <span>{Math.max(1, Math.round(file.size / 1024))} КБ · нажмите, чтобы заменить</span>
                  </>
                ) : (
                  <>
                    <span className="file-drop-icon"><UploadCloud size={28} /></span>
                    <strong>Перетащите файл сюда</strong>
                    <span>или нажмите для выбора · .xlsx или .csv до 10 МБ</span>
                  </>
                )}
              </div>
              <div className="import-help">
                <div>
                  <h4><Icon size={16} /> {config.helpTitle}</h4>
                  <p>{config.helpText}</p>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={downloadTemplate} disabled={downloading}>
                  {downloading ? <Spinner size={15} /> : <Download size={15} />}
                  Скачать шаблон
                </button>
              </div>
              <div className="alert alert-info">
                <Sheet size={17} />
                <span>{config.infoText}</span>
              </div>
            </form>
          ) : (
            <form id="import-google-form" className="form-stack" onSubmit={submitGoogle}>
              {googleStatus && !googleStatus.configured ? (
                <div className="state-box state-empty state-compact">
                  <span className="state-icon"><Link2 size={22} /></span>
                  <div>
                    <h3>Google Sheets не подключён</h3>
                    <p>Добавьте сервисный аккаунт Google в настройках сервера, чтобы импортировать данные из таблиц. Файловый импорт Excel и CSV работает всегда.</p>
                  </div>
                </div>
              ) : (
                <>
                  <label className="field">
                    <span className="field-label">ID или ссылка на Google-таблицу</span>
                    <input
                      value={googleForm.spreadsheetId}
                      onChange={(event) => setGoogleForm((previous) => ({ ...previous, spreadsheetId: event.target.value }))}
                      placeholder="https://docs.google.com/spreadsheets/d/…"
                    />
                    <span className="field-hint">Таблица должна быть доступна сервисному аккаунту PANDA на чтение.</span>
                  </label>
                  <label className="field">
                    <span className="field-label">Диапазон</span>
                    <input
                      value={googleForm.range}
                      onChange={(event) => setGoogleForm((previous) => ({ ...previous, range: event.target.value }))}
                      placeholder="A1:Z1000"
                    />
                  </label>
                  <div className="alert alert-info">
                    <Link2 size={17} />
                    <span>Структура листа должна совпадать с шаблоном импорта сотрудников.</span>
                  </div>
                </>
              )}
            </form>
          )}
        </>
      )}
    </Modal>
  );
}
