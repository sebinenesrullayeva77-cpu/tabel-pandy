import { useEffect, useState } from 'react';
import { 
  Filter, Loader2, ChevronDown, ChevronUp, 
  MessageSquare, CheckCircle2, Clock, XCircle, 
  ArrowUpDown, Search 
} from 'lucide-react';
import { PageHeader, Badge, LoadingBlock, EmptyState, Spinner } from '../../components/UI.jsx';
import { api } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';

const STATUS_OPTIONS = [
  { value: '', label: 'Все статусы' },
  { value: 'new', label: 'Новые' },
  { value: 'in_progress', label: 'В работе' },
  { value: 'done', label: 'Реализовано' },
  { value: 'rejected', label: 'Отклонено' }
];

const TYPE_OPTIONS = [
  { value: '', label: 'Все типы' },
  { value: 'keep', label: 'Оставить' },
  { value: 'change', label: 'Изменить' },
  { value: 'remove', label: 'Удалить' },
  { value: 'new', label: 'Новая функция' },
  { value: 'comment', label: 'Комментарий' }
];

const ROLE_OPTIONS = [
  { value: '', label: 'Все роли' },
  { value: 'admin', label: 'Администраторы' },
  { value: 'employee', label: 'Сотрудники' }
];

const STATUS_BADGE_TONE = {
  new: 'info',
  in_progress: 'warning',
  done: 'success',
  rejected: 'neutral'
};

const TYPE_LABELS = {
  keep: 'Оставить',
  change: 'Изменить',
  remove: 'Удалить',
  new: 'Новая функция',
  comment: 'Комментарий'
};

const ROLE_LABELS = {
  admin: 'Админ',
  employee: 'Сотрудник'
};

export function FeedbackPage() {
  const toast = useToast();
  const [feedbacks, setFeedbacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [filters, setFilters] = useState({ status: '', type: '', authorRole: '' });
  const [sort, setSort] = useState({ field: 'createdAt', direction: 'desc' });
  const [updating, setUpdating] = useState(null);

  const fetchFeedbacks = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(pageSize),
        offset: String(page * pageSize),
        ...(filters.status && { status: filters.status }),
        ...(filters.type && { type: filters.type }),
        ...(filters.authorRole && { authorRole: filters.authorRole })
      });
      const data = await api.get(`/admin/feedback?${params.toString()}`);
      setFeedbacks(data.feedbacks);
      setTotal(data.total);
    } catch (err) {
      toast.error(err.message || 'Не удалось загрузить отзывы');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeedbacks();
  }, [page, pageSize, filters]);

  const handleSort = (field) => {
    setSort(prev => ({
      field,
      direction: prev.field === field && prev.direction === 'desc' ? 'asc' : 'desc'
    }));
  };

  const handleStatusChange = async (feedback, newStatus) => {
    setUpdating(feedback.id);
    try {
      await api.patch(`/admin/feedback/${feedback.id}`, { status: newStatus });
      toast.success(`Статус изменён на «${STATUS_OPTIONS.find(s => s.value === newStatus)?.label || newStatus}»`);
      fetchFeedbacks();
    } catch (err) {
      toast.error(err.message || 'Не удалось обновить статус');
    } finally {
      setUpdating(null);
    }
  };

  const handleDelete = async (feedback) => {
    if (!window.confirm(`Удалить отзыв «${feedback.title}»?`)) return;
    try {
      await api.delete(`/admin/feedback/${feedback.id}`);
      toast.success('Отзыв удалён');
      fetchFeedbacks();
    } catch (err) {
      toast.error(err.message || 'Не удалось удалить');
    }
  };

  const sortedFeedbacks = [...feedbacks].sort((a, b) => {
    const dir = sort.direction === 'asc' ? 1 : -1;
    if (sort.field === 'createdAt') return dir * (new Date(a.createdAt) - new Date(b.createdAt));
    if (sort.field === 'title') return dir * a.title.localeCompare(b.title);
    if (sort.field === 'authorName') return dir * a.authorName.localeCompare(b.authorName);
    if (sort.field === 'type') return dir * a.type.localeCompare(b.type);
    if (sort.field === 'status') return dir * a.status.localeCompare(b.status);
    return 0;
  });

  const SortableHeader = ({ field, label, sortable = true }) => (
    <th>
      {sortable ? (
        <button 
          className="sortable-header" 
          onClick={() => handleSort(field)}
          style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'none', border: 'none', cursor: 'pointer', padding: '0', font: 'inherit', color: 'inherit' }}
        >
          {label}
          {sort.field === field && (sort.direction === 'desc' ? <ChevronDown size={14} /> : <ChevronUp size={14} />)}
        </button>
      ) : label}
    </th>
  );

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Обратная связь"
        title="Отзывы клиентов"
        description="Просмотр и управление отзывами от демонстрационного доступа"
        icon={MessageSquare}
      />

      <section className="card feedback-filters-card">
        <div className="filters-grid">
          <div className="field">
            <span className="field-label">Статус</span>
            <select value={filters.status} onChange={e => setFilters({...filters, status: e.target.value})}>
              {STATUS_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Тип</span>
            <select value={filters.type} onChange={e => setFilters({...filters, type: e.target.value})}>
              {TYPE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="field-label">Роль автора</span>
            <select value={filters.authorRole} onChange={e => setFilters({...filters, authorRole: e.target.value})}>
              {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <div className="field">
            <span className="field-label">На странице</span>
            <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(0); }}>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>
        </div>
        <div className="filters-summary">
          Найдено: <strong>{total}</strong> | Страница <strong>{page + 1}</strong> из <strong>{Math.ceil(total / pageSize) || 1}</strong>
        </div>
      </section>

      {loading && <LoadingBlock label="Загружаем отзывы…" rows={5} />}

      {!loading && feedbacks.length === 0 && (
        <EmptyState
          icon={MessageSquare}
          title="Отзывов пока нет"
          description="Когда клиенты оставят отзывы, они появятся здесь."
        />
      )}

      {!loading && feedbacks.length > 0 && (
        <section className="card feedback-table-card">
          <div className="table-wrap">
            <table className="data-table feedback-table">
              <thead>
                <tr>
                  <SortableHeader field="createdAt" label="Дата" />
                  <SortableHeader field="authorName" label="Автор" />
                  <SortableHeader field="authorRole" label="Роль" sortable={false} />
                  <SortableHeader field="type" label="Тип" />
                  <th>Оценка</th>
                  <SortableHeader field="title" label="Тема" />
                  <SortableHeader field="status" label="Статус" />
                  <th style={{ width: '120px' }}>Действия</th>
                </tr>
              </thead>
              <tbody>
                {sortedFeedbacks.map((fb) => (
                  <tr key={fb.id}>
                    <td className="nowrap">{formatDateTime(fb.createdAt)}</td>
                    <td>
                      <div className="feedback-author">
                        <strong>{fb.authorName}</strong>
                        <small>{fb.authorRole === 'admin' ? 'Администратор' : 'Сотрудник'}</small>
                      </div>
                    </td>
                    <td>
                      <Badge tone={fb.authorRole === 'admin' ? 'info' : 'success'}>{ROLE_LABELS[fb.authorRole]}</Badge>
                    </td>
                    <td>
                      <Badge tone="neutral">{TYPE_LABELS[fb.type]}</Badge>
                    </td>
                    <td className="rating-display">
                      {[1,2,3,4,5].map(s => (
                        <span key={s} className={`star ${fb.rating && fb.rating >= s ? 'filled' : ''}`}>★</span>
                      ))}
                    </td>
                    <td>
                      <div className="feedback-title-cell">
                        <strong>{fb.title}</strong>
                        {fb.description && <small className="feedback-preview">{fb.description.slice(0, 100)}{fb.description.length > 100 ? '…' : ''}</small>}
                      </div>
                    </td>
                    <td>
                      <Badge tone={STATUS_BADGE_TONE[fb.status] || 'neutral'}>
                        {STATUS_OPTIONS.find(s => s.value === fb.status)?.label || fb.status}
                      </Badge>
                    </td>
                    <td>
                      <div className="action-buttons">
                        <select
                          value={fb.status}
                          onChange={e => handleStatusChange(fb, e.target.value)}
                          disabled={updating === fb.id}
                          className="status-select"
                          aria-label="Изменить статус"
                        >
                          {STATUS_OPTIONS.filter(s => s.value).map(s => (
                            <option key={s.value} value={s.value}>{s.label}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="icon-button danger"
                          onClick={() => handleDelete(fb)}
                          disabled={updating === fb.id}
                          aria-label="Удалить отзыв"
                        >
                          <XCircle size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {total > pageSize && (
            <div className="pagination">
              <button 
                className="btn btn-secondary" 
                onClick={() => setPage(p => p - 1)} 
                disabled={page === 0}
              >
                Назад
              </button>
              <span className="pagination-info">
                Страница {page + 1} из {Math.ceil(total / pageSize)}
              </span>
              <button 
                className="btn btn-secondary" 
                onClick={() => setPage(p => p + 1)} 
                disabled={(page + 1) * pageSize >= total}
              >
                Вперёд
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}