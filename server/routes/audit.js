import express from 'express';
import { numberInRange } from '../lib/validate.js';

function parseDetails(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function createAuditRouter(db) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const page = req.query.page ? numberInRange(req.query.page, 'Страница', 1, 100000, { integer: true }) : 1;
    const limit = req.query.limit ? numberInRange(req.query.limit, 'Записей на странице', 1, 100, { integer: true }) : 25;
    const where = [];
    const params = [];
    if (req.query.action) {
      where.push('action LIKE ?');
      params.push(`%${req.query.action}%`);
    }
    if (req.query.actor) {
      where.push('actor_name LIKE ?');
      params.push(`%${req.query.actor}%`);
    }
    if (req.query.entity) {
      where.push('entity = ?');
      params.push(String(req.query.entity));
    }
    if (req.query.dateFrom) {
      where.push('created_at >= ?');
      params.push(`${req.query.dateFrom}T00:00:00.000Z`);
    }
    if (req.query.dateTo) {
      where.push('created_at <= ?');
      params.push(`${req.query.dateTo}T23:59:59.999Z`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = db.prepare(`SELECT COUNT(*) AS count FROM audit_log ${whereSql}`).get(...params).count;
    const rows = db.prepare(
      `SELECT * FROM audit_log ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`
    ).all(...params, limit, (page - 1) * limit);
    res.json({
      logs: rows.map((row) => ({
        id: row.id,
        userId: row.user_id,
        actorName: row.actor_name,
        action: row.action,
        entity: row.entity,
        entityId: row.entity_id,
        details: parseDetails(row.details),
        ip: row.ip,
        createdAt: row.created_at
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit))
      }
    });
  });

  router.get('/actions', (req, res) => {
    const actions = db.prepare('SELECT action, COUNT(*) AS count FROM audit_log GROUP BY action ORDER BY count DESC').all();
    res.json({ actions });
  });

  return router;
}
