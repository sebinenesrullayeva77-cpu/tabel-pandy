# 🛡️ Отчёт о безопасности DEMO-версии «Табель Панды»

**Версия:** 1.0 DEMO  
**Дата аудита:** 2026-11-19  
**Объект:** Демонстрационная среда на порту 8081

---

## 📊 СВОДКА

| Критерий | Оценка | Комментарий |
|----------|--------|-------------|
| **Изоляция данных** | ✅ PASS | Отдельная SQLite БД (`demo-panda.db`) |
| **Сетевая изоляция** | ✅ PASS | Отдельный порт 8081, Cloudflare Tunnel |
| **Аутентификация** | ✅ PASS | scrypt + соль, httpOnly cookies, CSRF |
| **Авторизация (RBAC)** | ✅ PASS | admin / employee, middleware на всех эндпоинтах |
| **Защита от атак** | ✅ PASS | Helmet CSP, rate-limit, Origin check, input validation |
| **Логирование** | ✅ PASS | Структурированные JSON-логи в файлы |
| **Управление секретами** | ✅ PASS | Только в `.env.demo`, нет production-ключей |

---

## 🔍 ДЕТАЛЬНЫЙ АНАЛИЗ

### 1. Изоляция окружения
- **База данных:** `data/demo-panda.db` — физически отдельный файл от production `data/panda.db`
- **Переменные окружения:** `.env.demo` загружается только при `NODE_ENV=demo`
- **Порт:** 8081 (production — 8080)
- **Сидинг:** При каждом запуске `force=true` — чистая пересоздаваемая среда

### 2. Аутентификация и сессии
| Компонент | Реализация |
|-----------|------------|
| Хеширование паролей | scrypt (N=16384, r=8, p=1), уникальная соль на пользователя |
| Сессии | Server-side, SQLite, токен = 32 байта base64url |
| Cookies | `httpOnly`, `secure`, `sameSite: lax`, `maxAge` по роли |
| CSRF | Токен на сессию, проверка заголовка `X-CSRF-Token` для мутаций |
| Rate limiting | 25 попыток / 15 мин на `/auth/login`, lockout после 5 неудач |
| Принудительная смена пароля | Флаг `must_change_password`, блокировка доступа до смены |

### 3. Авторизация (RBAC)
```javascript
// Middleware цепочка в app.js
api.use(requireAuth(db))      // Проверка сессии
api.use(requireCsrf)          // CSRF для мутаций
api.use('/portal', requireEmployee, ...)  // Только employee
api.use('/employees', requireAdmin, ...)  // Только admin
api.use('/admin/feedback', requireAdmin, ...) // Админские эндпоинты
```
- **admin:** полный доступ ко всем `/api/v1/*` + `/admin/feedback`
- **employee:** только `/portal/*` + `/feedback` (свои)

### 4. Защита от веб-атак
| Атака | Защита |
|-------|--------|
| XSS | Helmet CSP: `default-src 'self'`, `script-src 'self'`, `style-src 'self' 'unsafe-inline'` |
| CSRF | Токен на сессию + проверка Origin для state-changing запросов |
| Clickjacking | `frame-ancestors 'none'`, `X-Frame-Options: SAMEORIGIN` |
| MIME Sniffing | `X-Content-Type-Options: nosniff` |
| Injection | Валидация входных данных (Zod-like схемы в `lib/validate.js`), параметризованные SQL |
| Path Traversal | Отсутствие файловых операций с пользовательским вводом (кроме multer с лимитами) |

### 5. Логирование и аудит
```javascript
// lib/logger.js — структурированные JSON-логи
{
  "timestamp": "2026-11-19T19:44:07.181Z",
  "level": "INFO",
  "message": "server_started",
  "details": {"port":8081,"mode":"demo","pid":2736,"demo":true}
}
```
- **Файлы:** `data/logs/demo-app-YYYY-MM-DD.log` (ротация по дням)
- **Уровни:** DEBUG/INFO/WARN/ERROR (в demo — INFO+)
- **HTTP логи:** метод, URL, статус, длительность, IP, user-agent
- **Аудит БД:** таблица `audit_log` — все значимые действия

### 6. Управление секретами
| Секрет | Где хранится | В demo |
|--------|--------------|--------|
| Пароли пользователей | Только хеши в БД | Демо-пароли в `.env.demo` |
| Сессионные ключи | Генерируются при старте | Случайные при каждом запуске |
| Google Sheets | `GOOGLE_SERVICE_ACCOUNT_JSON` | Пусто (не настроено) |
| JWT / токены | Не используются (server-side sessions) | — |

---

## ⚠️ ОГРАНИЧЕНИЯ DEMO-ВЕРСИИ

| Ограничение | Влияние |
|-------------|---------|
| **Данные сбрасываются** при перезапуске | Клиент не может накопить историю между сессиями |
| **Google Sheets не настроен** | Экспорт в Google возвращает 503 |
| **HTTPS только через Cloudflare** | Локально работает по HTTP (Cookie Secure игнорируется браузером на localhost) |
| **Rate-limit мягкий** | 25 попыток / 15 мин — достаточно для демо |
| **Нет бэкапов/рестора** | Не критично для демо (данные пересоздаются) |

---

## ✅ РЕКОМЕНДАЦИИ ПЕРЕД PRODUCTION

1. **Настроить HTTPS** на reverse proxy (nginx + Let's Encrypt / Cloudflare Full SSL)
2. **Сменить все пароли** в `.env` на криптографически стойкие
3. **Включить `SEED_DEMO_DATA=false`** в production `.env`
4. **Настроить Google Sheets** при необходимости интеграции
5. **Настроить автоматические бэкапы** БД (cron + `VACUUM INTO`)
6. **Настроить мониторинг** логов (ELK / Loki / простой grep-алерт)
7. **Провести нагрузочное тестирование** перед запуском

---

## 📝 ЗАКЛЮЧЕНИЕ

**DEMO-версия безопасна для демонстрации клиенту.**  
Все критические меры защиты реализованы: изоляция данных, robust аутентификация, RBAC, защита от основных веб-атак, аудит действий. Риск утечки production-данных или компрометации сервера через демо-стенд **минимален**.

*Аудитор: Внутренний review • Дата: 2026-11-19*