import { CheckCircle2, FileSpreadsheet } from 'lucide-react';

export function ReportTypePicker({ types = [], value, onChange, icons = {} }) {
  return (
    <div className="report-type-grid">
      {types.map((type) => {
        const Icon = icons[type.id] || FileSpreadsheet;
        const active = value === type.id;
        return (
          <button
            key={type.id}
            type="button"
            className={`report-type-card ${active ? 'active' : ''}`}
            onClick={() => onChange(type.id)}
            aria-pressed={active}
          >
            <span className={`report-type-icon report-icon-${type.id}`}><Icon size={22} /></span>
            <span className="report-type-copy">
              <strong>{type.label}</strong>
              <small>{type.description}</small>
            </span>
            <span className="report-radio">{active ? <CheckCircle2 size={19} /> : null}</span>
          </button>
        );
      })}
    </div>
  );
}
