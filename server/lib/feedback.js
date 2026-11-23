import { HttpError } from './errors.js';

const FEEDBACK_TYPES = {
  keep: 'Оставить без изменений',
  change: 'Предложить изменить',
  remove: 'Предложить удалить',
  new: 'Предложить новую функцию',
  comment: 'Комментарий / другое'
};

const FEEDBACK_STATUSES = {
  new: 'Новый',
  in_progress: 'В работе',
  done: 'Реализовано',
  rejected: 'Отклонено'
};

export function validateFeedbackInput(body) {
  const { type, rating, title, description } = body;
  
  if (!type || !FEEDBACK_TYPES[type]) {
    throw new HttpError(400, 'Некорректный тип отзыва', 'INVALID_FEEDBACK_TYPE');
  }
  
  if (rating !== undefined && rating !== null) {
    const r = Number(rating);
    if (!Number.isInteger(r) || r < 1 || r > 5) {
      throw new HttpError(400, 'Оценка должна быть целым числом от 1 до 5', 'INVALID_RATING');
    }
  }
  
  if (!title || String(title).trim().length === 0) {
    throw new HttpError(400, 'Заголовок обязателен', 'TITLE_REQUIRED');
  }
  
  if (title.length > 200) {
    throw new HttpError(400, 'Заголовок не должен превышать 200 символов', 'TITLE_TOO_LONG');
  }
  
  if (description && description.length > 5000) {
    throw new HttpError(400, 'Описание не должно превышать 5000 символов', 'DESCRIPTION_TOO_LONG');
  }
  
  return {
    type,
    rating: rating ? Number(rating) : null,
    title: String(title).trim(),
    description: description ? String(description).trim() : null
  };
}

export function mapFeedbackRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    type: row.type,
    typeLabel: FEEDBACK_TYPES[row.type] || row.type,
    rating: row.rating,
    title: row.title,
    description: row.description,
    status: row.status,
    statusLabel: FEEDBACK_STATUSES[row.status] || row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export { FEEDBACK_TYPES, FEEDBACK_STATUSES };