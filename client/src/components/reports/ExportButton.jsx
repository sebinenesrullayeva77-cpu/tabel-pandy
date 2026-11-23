import { Download } from 'lucide-react';
import { Spinner } from '../UI.jsx';

export function ExportButton({
  onClick,
  loading = false,
  label = 'Скачать',
  loadingLabel = 'Формируем файл…',
  icon: Icon = Download,
  variant = 'primary',
  size = '',
  disabled = false,
  type = 'button',
  className = ''
}) {
  const classes = ['btn', `btn-${variant}`, size ? `btn-${size}` : '', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} onClick={onClick} disabled={loading || disabled}>
      {loading ? <Spinner size={16} /> : <Icon size={16} />}
      {loading ? loadingLabel : label}
    </button>
  );
}
