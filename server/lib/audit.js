export function audit(db, req, { action, entity, entityId = null, details = null, actorName = null }) {
  const actor = actorName || req.user?.email || 'system';
  db.prepare(
    `INSERT INTO audit_log (user_id, actor_name, action, entity, entity_id, details, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    req.user?.id || null,
    actor,
    action,
    entity,
    entityId === null || entityId === undefined ? null : String(entityId),
    details ? JSON.stringify(details) : null,
    req.ip || null,
    new Date().toISOString()
  );
}
