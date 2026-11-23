import { CheckCircle2, FileDown } from 'lucide-react';
import { Badge, SectionTitle } from '../UI.jsx';
import { MonthPicker } from '../MonthPicker.jsx';
import { ReportTypePicker } from './ReportTypePicker.jsx';
import { ExportFormatPicker } from './ExportFormatPicker.jsx';
import { ExportButton } from './ExportButton.jsx';
import { monthLabel } from '../../lib/format.js';

export function ReportExportPanel({
  types = [],
  icons = {},
  type,
  onTypeChange,
  month,
  onMonthChange,
  showMonth = true,
  departments = [],
  departmentId = '',
  onDepartmentChange,
  showDepartment = true,
  format,
  onFormatChange,
  onDownload,
  downloading = false,
  includes = [],
  extraActions,
  title = 'Параметры выгрузки',
  hint = 'Excel или CSV'
}) {
  const selected = types.find((report) => report.id === type) || types[0];
  const isEmployees = type === 'employees';
  const Icon = icons[type] || FileDown;

  return (
    <div className="report-export-stack">
      <ReportTypePicker types={types} value={type} onChange={onTypeChange} icons={icons} />

      <section className="card report-export-card">
        <SectionTitle title={title} hint={hint} icon={FileDown} />
        <div className="report-export-body">
          <div className="report-selection-summary">
            <span className="report-selection-icon"><Icon size={22} /></span>
            <div>
              <span className="eyebrow">Выбранный отчёт</span>
              <h3>{selected?.label || 'Отчёт'}</h3>
              <p>{isEmployees ? 'Все сотрудники компании' : monthLabel(month)}</p>
            </div>
            <Badge tone="success">{String(format || '').toUpperCase()}</Badge>
          </div>

          <div className="form-grid form-grid-2">
            {showMonth && !isEmployees && (
              <div className="field">
                <span className="field-label">Период</span>
                <MonthPicker month={month} onChange={onMonthChange} className="month-picker-block" />
              </div>
            )}
            <div className="field">
              <span className="field-label">Формат файла</span>
              <ExportFormatPicker value={format} onChange={onFormatChange} />
            </div>
            {showDepartment && !isEmployees && departments.length > 0 && (
              <label className="field">
                <span className="field-label">Отдел</span>
                <select value={departmentId} onChange={(event) => onDepartmentChange?.(event.target.value)}>
                  <option value="">Все отделы</option>
                  {departments.map((department) => (
                    <option key={department.id} value={department.id}>{department.name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {includes.length > 0 && (
            <div className="report-includes">
              <h4>Что попадёт в файл</h4>
              <ul>
                {includes.map((item) => <li key={item}><CheckCircle2 size={15} /> {item}</li>)}
              </ul>
            </div>
          )}

          <div className="report-actions">
            <ExportButton
              onClick={onDownload}
              loading={downloading}
              label={`Скачать ${String(format || '').toUpperCase()}`}
              loadingLabel="Формируем файл…"
              size="lg"
            />
            {extraActions}
          </div>
        </div>
      </section>
    </div>
  );
}
