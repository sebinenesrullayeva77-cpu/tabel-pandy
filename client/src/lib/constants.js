export const ENTRY_TYPES = {
  work: { label: 'Рабочий день', short: 'Я', tone: 'success' },
  vacation: { label: 'Отпуск', short: 'О', tone: 'info' },
  sick: { label: 'Больничный', short: 'Б', tone: 'warning' },
  business_trip: { label: 'Командировка', short: 'К', tone: 'purple' },
  dayoff: { label: 'Выходной', short: 'В', tone: 'neutral' },
  holiday: { label: 'Праздник', short: 'П', tone: 'neutral' },
  absent: { label: 'Прогул', short: 'Н', tone: 'danger' }
};

export const EMPLOYEE_STATUSES = {
  active: { label: 'Работает', tone: 'success' },
  on_leave: { label: 'В отпуске', tone: 'info' },
  terminated: { label: 'Уволен', tone: 'neutral' }
};

export const EMPLOYMENT_TYPES = {
  full: 'Полная занятость',
  part: 'Частичная занятость',
  contract: 'Договор'
};

export const PAYMENT_TYPES = {
  salary: 'Оклад',
  hourly: 'Почасовая ставка'
};

export const PAYROLL_STATUSES = {
  draft: { label: 'Черновик', tone: 'warning', description: 'Расчёт можно изменить. Табель открыт.' },
  approved: { label: 'Утверждён', tone: 'info', description: 'Расчёт зафиксирован. Табель закрыт для изменений.' },
  paid: { label: 'Выплачен', tone: 'success', description: 'Зарплата выплачена сотрудникам.' },
  preview: { label: 'Предварительный', tone: 'neutral', description: 'Данные рассчитаны по текущему табелю, но ещё не зафиксированы.' },
  processing: { label: 'На согласовании', tone: 'warning', description: 'Расчёт формируется администратором.' }
};

export const ACTION_LABELS = {
  'auth.login': 'Вход в систему',
  'auth.logout': 'Выход из системы',
  'auth.login_failed': 'Неудачная попытка входа',
  'auth.login_locked': 'Блокировка входа',
  'auth.password_changed': 'Смена пароля',
  'auth.session_revoked': 'Завершён сеанс',
  'employee.created': 'Добавлен сотрудник',
  'employee.updated': 'Изменён сотрудник',
  'employee.terminated': 'Сотрудник уволен',
  'employee.restored': 'Сотрудник восстановлен',
  'employee.deleted': 'Сотрудник удалён',
  'employees.imported': 'Импорт сотрудников',
  'employees.google_imported': 'Импорт из Google Sheets',
  'department.created': 'Создан отдел',
  'department.updated': 'Изменён отдел',
  'department.deleted': 'Удалён отдел',
  'timesheet.created': 'Добавлена запись табеля',
  'timesheet.updated': 'Изменена запись табеля',
  'timesheet.deleted': 'Удалена запись табеля',
  'timesheet.bulk_filled': 'Заполнение табеля',
  'timesheet.imported': 'Импорт табеля',
  'payroll.generated': 'Рассчитана зарплата',
  'payroll.draft': 'Период возвращён в черновик',
  'payroll.approved': 'Зарплата утверждена',
  'payroll.paid': 'Зарплата выплачена',
  'payroll.item_updated': 'Изменена строка расчёта',
  'payroll.accruals_imported': 'Импорт начислений',
  'account.created': 'Создан доступ',
  'account.updated': 'Изменён доступ',
  'account.password_reset': 'Сброшен пароль',
  'account.deleted': 'Удалён доступ',
  'settings.updated': 'Изменены настройки',
  'settings.backup_downloaded': 'Скачана резервная копия',
  'calendar.day_updated': 'Изменён календарь',
  'calendar.day_removed': 'Удалена дата календаря',
  'report.exported': 'Экспорт отчёта',
  'report.google_exported': 'Экспорт в Google Sheets'
};

export const ACTION_TONES = {
  'auth.login_failed': 'danger',
  'auth.login_locked': 'danger',
  'employee.terminated': 'warning',
  'employee.deleted': 'danger',
  'account.deleted': 'danger',
  'payroll.paid': 'success',
  'payroll.approved': 'info',
  'timesheet.bulk_filled': 'info'
};

export const REPORT_TYPES = [
  { id: 'timesheet', label: 'Табель рабочего времени', description: 'Дни, часы, переработки и отсутствия сотрудников' },
  { id: 'payroll', label: 'Расчёт заработной платы', description: 'Начисления, НДФЛ и суммы к выплате' },
  { id: 'employees', label: 'Сотрудники и оклады', description: 'Штат, контакты, оклады и доступы' }
];

export const DEPARTMENTS_FALLBACK_COLORS = [
  '#2F7D5B', '#4A7C9B', '#B7793C', '#8A6DA8', '#C05A4B', '#5B8C5A', '#3F7E77'
];
