import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import {
  ArrowUpRight, BarChart3, CalendarDays, Download, FileSpreadsheet, ReceiptText,
  Table2, UploadCloud, Users, Wallet
} from 'lucide-react';
import {
  PageHeader, Badge, SectionTitle, Spinner
} from '../../components/UI.jsx';
import { ReportExportPanel } from '../../components/reports/ReportExportPanel.jsx';
import { ImportModal } from '../../components/ImportModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, downloadFile } from '../../lib/api.js';
import { currentMonth, monthLabel } from '../../lib/format.js';
import { REPORT_TYPES } from '../../lib/constants.js';

const REPORT_ICONS = { timesheet: CalendarDays, payroll: Wallet, employees: Users };

const REPORT_HELP = {
  timesheet: ['Дни, часы и переработки', 'Отпуска, больничные и прогулы', 'Сводка по каждому сотруднику'],
  payroll: ['Начисления и удержания', 'НДФЛ и суммы к выплате', 'Итоги по всему фонду'],
  employees: ['Контакты и отделы', 'Оклады и ставка НДФЛ', 'Статусы доступов']
};

const TEMPLATES = [
  {
    id: 'employees',
    title: 'Сотрудники',
    description: 'ФИО, должность, отдел, оклад, дата приёма и тип занятости.',
    endpoint: '/reports/template/employees',
    filename: 'panda-import-employees-template.xlsx',
    icon: Users
  },
  {
    id: 'timesheet',
    title: 'Табель',
    description: 'Даты, типы записей, отработанные часы и переработки.',
    endpoint: '/reports/template/timesheet',
    filename: 'panda-import-timesheet-template.xlsx',
    icon: CalendarDays
  },
  {
    id: 'accruals',
    title: 'Начисления',
    description: 'Премии и удержания по сотрудникам за выбранный месяц.',
    endpoint: '/reports/template/accruals',
    filename: 'panda-import-accruals-template.xlsx',
    icon: ReceiptText
  }
];

const IMPORTS = [
  {
    type: 'employees',
    title: 'Сотрудники',
    description: 'Добавьте новых сотрудников или обновите кадровые данные. Дубли пропускаются.',
    icon: Users
  },
  {
    type: 'timesheet',
    title: 'Табель',
    description: 'Загрузите часы и отсутствия за месяц. Существующие записи обновляются по дате.',
    icon: CalendarDays
  },
  {
    type: 'accruals',
    title: 'Начисления',
    description: 'Импортируйте премии и удержания в расчёт зарплаты за выбранный период.',
    icon: ReceiptText
  }
];

export function ExcelPage() {
  const toast = useToast();
  const { month: globalMonth, setMonth: setGlobalMonth } = useOutletContext() || {};
  const month = globalMonth || currentMonth();
  const setMonth = setGlobalMonth || (() => {});
  const [departments, setDepartments] = useState([]);
  const [reportType, setReportType] = useState('timesheet');
  const [format, setFormat] = useState('xlsx');
  const [departmentId, setDepartmentId] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [templateLoading, setTemplateLoading] = useState('');
  const [importType, setImportType] = useState(null);

  useEffect(() => {
    let alive = true;
    api.get('/departments')
      .then((data) => { if (alive) setDepartments(data.departments || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const downloadTemplate = async (template) => {
    setTemplateLoading(template.id);
    try {
      await downloadFile(template.endpoint, template.filename);
      toast.success(`Шаблон «${template.title}» сохранён`);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось скачать шаблон');
    } finally {
      setTemplateLoading('');
    }
  };

  const downloadReport = async () => {
    setDownloading(true);
    try {
      const params = new URLSearchParams({ type: reportType, format });
      if (reportType !== 'employees') {
        params.set('month', month);
        if (departmentId) params.set('departmentId', departmentId);
      }
      const name = await downloadFile(
        `/reports/export?${params.toString()}`,
        `panda-${reportType}.${format}`
      );
      toast.success(`Файл «${name}» сохранён`);
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось выгрузить отчёт');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="page-stack excel-page">
      <PageHeader
        eyebrow="Файлы"
        title="Excel и CSV"
        description="Шаблоны для импорта, загрузка данных и выгрузка готовых отчётов в .xlsx и .csv."
        actions={(
          <>
            <Link to="/admin/reports" className="btn btn-secondary">
              <BarChart3 size={16} /> Аналитика
            </Link>
            <Link to="/admin/google-sheets" className="btn btn-ghost">
              <Table2 size={16} /> Google Sheets
            </Link>
          </>
        )}
      />

      <section className="card">
        <SectionTitle title="Шаблоны для импорта" hint="скачайте и заполните" icon={Download} />
        <div className="template-grid">
          {TEMPLATES.map((template) => {
            const Icon = template.icon;
            return (
              <article key={template.id} className="template-card">
                <div className="template-card-head">
                  <span className="template-icon"><Icon size={20} /></span>
                  <h3>{template.title}</h3>
                </div>
                <p>{template.description}</p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => downloadTemplate(template)}
                  disabled={templateLoading === template.id}
                >
                  {templateLoading === template.id ? <Spinner size={15} /> : <Download size={15} />}
                  Скачать шаблон
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="card">
        <SectionTitle title="Импорт данных" hint={monthLabel(month)} icon={UploadCloud} />
        <div className="import-grid">
          {IMPORTS.map((item) => {
            const Icon = item.icon;
            return (
              <article key={item.type} className="import-card">
                <div className="template-card-head">
                  <span className="template-icon"><Icon size={20} /></span>
                  <h3>{item.title}</h3>
                </div>
                <p>{item.description}</p>
                {item.type !== 'employees' && (
                  <Badge tone="neutral">{monthLabel(month)}</Badge>
                )}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setImportType(item.type)}>
                  <UploadCloud size={15} /> Импортировать
                </button>
              </article>
            );
          })}
        </div>
      </section>

      <SectionTitle title="Выгрузка отчётов" hint="Excel или CSV" icon={FileSpreadsheet} />
      <ReportExportPanel
        types={REPORT_TYPES}
        icons={REPORT_ICONS}
        type={reportType}
        onTypeChange={setReportType}
        month={month}
        onMonthChange={setMonth}
        departments={departments}
        departmentId={departmentId}
        onDepartmentChange={setDepartmentId}
        format={format}
        onFormatChange={setFormat}
        onDownload={downloadReport}
        downloading={downloading}
        includes={REPORT_HELP[reportType] || []}
        title="Параметры выгрузки"
        hint=".xlsx или .csv"
      />

      <section className="card card-tint">
        <span className="card-tint-icon"><FileSpreadsheet size={20} /></span>
        <h3>Поддерживаемые форматы</h3>
        <p>Импорт принимает .xlsx, .xlsm и .csv до 10 МБ. Первая строка файла должна содержать заголовки колонок. Для табеля и начислений обязательны табельный номер или ФИО.</p>
        <div className="report-actions">
          <Link to="/admin/google-sheets" className="btn btn-secondary btn-sm">
            Настроить Google Sheets <ArrowUpRight size={15} />
          </Link>
          <Link to="/admin/reports" className="btn btn-ghost btn-sm">
            Смотреть аналитику <ArrowUpRight size={15} />
          </Link>
        </div>
      </section>

      <ImportModal
        open={Boolean(importType)}
        onClose={() => setImportType(null)}
        type={importType || 'employees'}
        month={importType === 'employees' ? undefined : month}
        onImported={(payload) => {
          toast.success(`Импорт: добавлено ${payload.created ?? 0}, обновлено ${payload.updated ?? 0}, пропущено ${payload.skipped ?? 0}`);
        }}
      />
    </div>
  );
}
