import { useState } from 'react';
import { Star, Send, Loader2, AlertCircle, CheckCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useToast } from '../context/ToastContext.jsx';

const FEEDBACK_TYPES = [
  { value: 'keep', label: 'Оставить без изменений', desc: 'Функция работает хорошо, ничего менять не нужно' },
  { value: 'change', label: 'Предложить изменить', desc: 'Функция есть, но требует доработки' },
  { value: 'remove', label: 'Предложить удалить', desc: 'Функция не нужна или мешает работе' },
  { value: 'new', label: 'Предложить новую функцию', desc: 'Хочу увидеть новый функционал' },
  { value: 'comment', label: 'Комментарий / другое', desc: 'Общее впечатление, баг или идея' }
];

export function FeedbackForm({ onSuccess, onClose, initialType = 'comment' }) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    type: initialType,
    rating: 4,
    title: '',
    description: ''
  });
  const [errors, setErrors] = useState({});

  const handleChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors(prev => ({ ...prev, [field]: null }));
  };

  const validate = () => {
    const newErrors = {};
    if (!form.title.trim()) newErrors.title = 'Заголовок обязателен';
    if (form.title.length > 200) newErrors.title = 'Максимум 200 символов';
    if (form.description && form.description.length > 5000) newErrors.description = 'Максимум 5000 символов';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    
    setLoading(true);
    try {
      const response = await api.post('/feedback', form);
      toast.success('Спасибо! Ваш отзыв отправлен.');
      onSuccess?.(response.feedback);
      onClose?.();
    } catch (err) {
      toast.error(err.message || 'Не удалось отправить отзыв');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="feedback-form" noValidate>
      <div className="form-section">
        <label className="field-label">Тип отзыва</label>
        <div className="feedback-type-grid" role="radiogroup" aria-label="Тип отзыва">
          {FEEDBACK_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`feedback-type-card ${form.type === t.value ? 'active' : ''}`}
              onClick={() => handleChange('type', t.value)}
              role="radio"
              aria-checked={form.type === t.value}
            >
              <div className="feedback-type-icon">
                {t.value === 'keep' && <CheckCircle size={24} />}
                {t.value === 'change' && <Star size={24} />}
                {t.value === 'remove' && <AlertCircle size={24} />}
                {t.value === 'new' && <Star size={24} />}
                {t.value === 'comment' && <Send size={24} />}
              </div>
              <div className="feedback-type-content">
                <strong>{t.label}</strong>
                <small>{t.desc}</small>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="form-section">
        <label className="field-label">Оценка удобства <span className="required">*</span></label>
        <div className="rating-stars" role="radiogroup" aria-label="Оценка от 1 до 5">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              className={`rating-star ${form.rating >= star ? 'filled' : ''}`}
              onClick={() => handleChange('rating', star)}
              aria-label={`${star} из 5`}
              role="radio"
              aria-checked={form.rating === star}
            >
              <Star size={28} />
            </button>
          ))}
        </div>
      </div>

      <div className="form-section">
        <label className="field-label">Заголовок <span className="required">*</span></label>
        <input
          type="text"
          value={form.title}
          onChange={(e) => handleChange('title', e.target.value)}
          placeholder="Кратко о чём отзыв"
          maxLength={200}
          className={errors.title ? 'error' : ''}
          aria-invalid={!!errors.title}
          aria-describedby={errors.title ? 'title-error' : undefined}
        />
        {errors.title && <span id="title-error" className="field-error">{errors.title}</span>}
        <small className="field-hint">{form.title.length}/200</small>
      </div>

      <div className="form-section">
        <label className="field-label">Подробности</label>
        <textarea
          value={form.description}
          onChange={(e) => handleChange('description', e.target.value)}
          placeholder="Опишите подробнее: что работает, что нет, что хочется изменить..."
          maxLength={5000}
          rows={5}
          className={errors.description ? 'error' : ''}
          aria-invalid={!!errors.description}
          aria-describedby={errors.description ? 'desc-error' : undefined}
        />
        {errors.description && <span id="desc-error" className="field-error">{errors.description}</span>}
        <small className="field-hint">{form.description.length}/5000</small>
      </div>

      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Отмена
        </button>
        <button type="submit" className="btn btn-primary" disabled={loading}>
          {loading ? <Loader2 size={18} className="spin" /> : <Send size={18} />}
          {loading ? 'Отправка...' : 'Отправить отзыв'}
        </button>
      </div>
    </form>
  );
}