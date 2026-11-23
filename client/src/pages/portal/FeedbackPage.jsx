import { useState } from 'react';
import { MessageSquare, Loader2, Send, CheckCircle2, Star, ArrowLeft } from 'lucide-react';
import { PageHeader, LoadingBlock, EmptyState } from '../../components/UI.jsx';
import { api } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { FeedbackForm } from '../../components/FeedbackForm.jsx';

const FEEDBACK_TYPES = [
  { value: 'keep', label: 'Оставить без изменений', desc: 'Функция работает хорошо, ничего менять не нужно' },
  { value: 'change', label: 'Предложить изменить', desc: 'Функция есть, но требует доработки' },
  { value: 'remove', label: 'Предложить удалить', desc: 'Функция не нужна или мешает работе' },
  { value: 'new', label: 'Предложить новую функцию', desc: 'Хочу увидеть новый функционал' },
  { value: 'comment', label: 'Комментарий / другое', desc: 'Общее впечатление, баг или идея' }
];

export function FeedbackPage() {
  const toast = useToast();
  const [myFeedbacks, setMyFeedbacks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const fetchFeedbacks = async () => {
    try {
      const data = await api.get('/feedback');
      setMyFeedbacks(data.feedbacks || []);
    } catch (err) {
      toast.error(err.message || 'Не удалось загрузить ваши отзывы');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFeedbacks();
  }, []);

  const handleSubmit = async (formData) => {
    setSubmitting(true);
    try {
      const response = await api.post('/feedback', formData);
      toast.success('Спасибо! Ваш отзыв отправлен администратору.');
      setShowForm(false);
      fetchFeedbacks();
    } catch (err) {
      toast.error(err.message || 'Не удалось отправить отзыв');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseForm = () => setShowForm(false);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Обратная связь"
        title="Ваши отзывы"
        description="Поделитесь впечатлениями о системе — это поможет сделать продукт лучше."
        icon={MessageSquare}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(true)}>
            <Send size={16} /> Оставить отзыв
          </button>
        }
      />

      {showForm && (
        <section className="card feedback-form-card">
          <div className="form-header">
            <h3>Новый отзыв</h3>
            <button type="button" className="icon-button" onClick={handleCloseForm} aria-label="Закрыть">
              <ArrowLeft size={20} />
            </button>
          </div>
          <FeedbackForm
            onSuccess={() => {}}
            onClose={handleCloseForm}
            initialType="comment"
          />
        </section>
      )}

      {loading && <LoadingBlock label="Загружаем ваши отзывы…" rows={4} />}

      {!loading && myFeedbacks.length === 0 && !showForm && (
        <EmptyState
          icon={MessageSquare}
          title="У вас пока нет отзывов"
          description="Нажмите «Оставить отзыв», чтобы поделиться мнением."
          action={{
            label: 'Оставить отзыв',
            onClick: () => setShowForm(true)
          }}
        />
      )}

      {!loading && myFeedbacks.length > 0 && (
        <section className="card my-feedbacks-card">
          <h3 className="section-title">История ваших отзывов</h3>
          <div className="feedbacks-list">
            {myFeedbacks.map((fb) => (
              <article key={fb.id} className="feedback-item">
                <div className="feedback-header">
                  <div className="feedback-meta">
                    <Badge tone={fb.type === 'keep' ? 'success' : fb.type === 'change' ? 'warning' : fb.type === 'remove' ? 'danger' : fb.type === 'new' ? 'info' : 'neutral'}>
                      {FEEDBACK_TYPES.find(t => t.value === fb.type)?.label || fb.type}
                    </Badge>
                    <Badge tone={fb.status === 'new' ? 'info' : fb.status === 'in_progress' ? 'warning' : fb.status === 'done' ? 'success' : 'neutral'}>
                      {fb.status === 'new' ? 'Новый' : fb.status === 'in_progress' ? 'В работе' : fb.status === 'done' ? 'Реализовано' : 'Отклонено'}
                    </Badge>
                  </div>
                  <span className="feedback-date">{formatDateTime(fb.createdAt)}</span>
                </div>
                <h4 className="feedback-title">{fb.title}</h4>
                {fb.description && <p className="feedback-description">{fb.description}</p>}
                {fb.rating && (
                  <div className="feedback-rating">
                    <span className="rating-label">Оценка:</span>
                    <div className="stars">
                      {[1,2,3,4,5].map(s => (
                        <span key={s} className={`star ${fb.rating >= s ? 'filled' : ''}`}>★</span>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}