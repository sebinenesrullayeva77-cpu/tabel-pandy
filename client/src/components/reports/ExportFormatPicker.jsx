import { FileSpreadsheet, Sheet } from 'lucide-react';

export function ExportFormatPicker({ value, onChange }) {
  return (
    <div className="format-options">
      <button type="button" className={value === 'xlsx' ? 'active' : ''} onClick={() => onChange('xlsx')}>
        <FileSpreadsheet size={18} />
        <span><strong>Excel</strong><small>.xlsx с форматированием</small></span>
      </button>
      <button type="button" className={value === 'csv' ? 'active' : ''} onClick={() => onChange('csv')}>
        <Sheet size={18} />
        <span><strong>CSV</strong><small>UTF-8 для импорта</small></span>
      </button>
    </div>
  );
}
