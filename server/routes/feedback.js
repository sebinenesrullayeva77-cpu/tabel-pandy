import express from 'express';
import { requireAuth } from '../lib/auth.js';
import { requireAdmin } from '../lib/auth.js';
import { validateFeedbackInput, mapFeedbackRow } from '../lib/feedback.js';
import { HttpError } from '../lib/errors.js';
import { nowISO } from '../db/index.js';

// Основной роутер для пользовательских эндпоинтов (POST /feedback, GET /feedback, GET /feedback/:id)
export function createFeedbackRouter(db) {
  const router = express.Router();
  
  // Все маршруты требуют авторизации
  router.use(requireAuth(db));

  // POST /api/v1/feedback - создать отзыв (доступно всем авторизованным)
  router.post('/', (req, res) => {
    const input = validateFeedbackInput(req.body);
    const now = nowISO();
    
    const result = db.prepare(
      `INSERT INTO feedback (user_id, author_name, author_role, type, rating, title, description, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`
    ).run(
      req.user.id,
      req.user.displayName || req.user.email,
      req.user.role,
      input.type,
      input.rating,
      input.title,
      input.description,
      now,
      now
    );
    
    const feedback = db.prepare('SELECT * FROM feedback WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ feedback: mapFeedbackRow(feedback) });
  });

  // GET /api/v1/feedback - получить свои отзывы
  router.get('/', (req, res) => {
    const feedbacks = db.prepare(
      'SELECT * FROM feedback WHERE user_id = ? ORDER BY created_at DESC'
    ).all(req.user.id).map(mapFeedbackRow);
    
    res.json({ feedbacks });
  });

  // GET /api/v1/feedback/:id - получить конкретный отзыв (свой или админ)
  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Некорректный ID', 'INVALID_ID');
    
    const feedback = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id);
    if (!feedback) throw new HttpError(404, 'Отзыв не найден', 'NOT_FOUND');
    
    // Проверка доступа: свой отзыв или админ
    if (feedback.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new HttpError(403, 'Нет доступа к этому отзыву', 'FORBIDDEN');
    }
    
    res.json({ feedback: mapFeedbackRow(feedback) });
  });

  return router;
}

// Админский роутер для управления всеми отзывами (GET /admin/feedback, PATCH /admin/feedback/:id, DELETE /admin/feedback/:id)
export function createAdminFeedbackRouter(db) {
  const router = express.Router();
  router.use(requireAdmin);
  
  // GET /api/v1/admin/feedback - все отзывы с фильтрами
  router.get('/', (req, res) => {
    const { status, type, authorRole, limit = '50', offset = '0' } = req.query;
    
    const where = [];
    const params = [];
    
    if (status) { where.push('status = ?'); params.push(status); }
    if (type) { where.push('type = ?'); params.push(type); }
    if (authorRole) { where.push('author_role = ?'); params.push(authorRole); }
    
    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const lim = Math.min(Number(limit) || 50, 200);
    const off = Number(offset) || 0;
    
    const feedbacks = db.prepare(
      `SELECT * FROM feedback ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, lim, off).map(mapFeedbackRow);
    
    const total = db.prepare(
      `SELECT COUNT(*) as count FROM feedback ${whereClause}`
    ).get(...params).count;
    
    res.json({ feedbacks, total, limit: lim, offset: off });
  });
  
  // PATCH /api/v1/admin/feedback/:id - обновить статус (админ)
  router.patch('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Некорректный ID', 'INVALID_ID');
    
    const { status } = req.body;
    const allowedStatuses = ['new', 'in_progress', 'done', 'rejected'];
    if (!status || !allowedStatuses.includes(status)) {
      throw new HttpError(400, 'Некорректный статус', 'INVALID_STATUS');
    }
    
    const feedback = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id);
    if (!feedback) throw new HttpError(404, 'Отзыв не найден', 'NOT_FOUND');
    
    const now = nowISO();
    db.prepare(
      'UPDATE feedback SET status = ?, updated_at = ? WHERE id = ?'
    ).run(status, now, id);
    
    const updated = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id);
    res.json({ feedback: mapFeedbackRow(updated) });
  });
  
  // DELETE /api/v1/admin/feedback/:id - удалить отзыв (админ)
  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw new HttpError(400, 'Некорректный ID', 'INVALID_ID');
    
    const result = db.prepare('DELETE FROM feedback WHERE id = ?').run(id);
    if (result.changes === 0) throw new HttpError(404, 'Отзыв не найден', 'NOT_FOUND');
    
    res.json({ ok: true });
  });
  
  return router;
}