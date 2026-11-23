import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine, ArrowUpRight, Building2, Download, Filter, Mail,
  PencilLine, Plus, Search, ShieldCheck, UploadCloud, UserRoundSearch, Users,
  Wallet, X
} from 'lucide-react';
import {
  PageHeader, StatCard, Badge, LoadingBlock, ErrorState, EmptyState, Spinner
} from '../../components/UI.jsx';
import { Avatar } from '../../components/Avatar.jsx';
import { EmployeeModal } from '../../components/EmployeeModal.jsx';
import { ImportModal } from '../../components/ImportModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api, downloadFile } from '../../lib/api.js';
import { formatDate, formatMoney, plural } from '../../lib/format.js';
import { EMPLOYEE_STATUSES } from '../../lib/constants.js';

const STATUS_FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'active', label: 'Работают' },
  { id: 'on_leave', label: 'В отпуске' },
  { id: 'terminated', label: 'Уволены' }
];

export function EmployeesPage() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [employees, setEmployees] = useState([]);
  const [summary, setSummary] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [currency, setCurrency] = useState('RUB');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [departmentId, setDepartmentId] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    api.get('/departments')
      .then((payload) => setDepartments(payload.departments))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (status !== 'all') params.set('status', status);
    if (departmentId) params.set('departmentId', departmentId);
    api.get(`/employees?${params.toString()}`)
      .then((payload) => {
        if (!alive) return;
        setEmployees(payload.employees);
        setSummary(payload.summary);
        setCurrency(payload.currency);
        setError(null);
      })
      .catch((requestError) => {
        if (alive) setError(requestError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [search, status, departmentId, refreshKey]);

  const refresh = (message) => {
    if (message) toast.success(message);
    setRefreshKey((value) => value + 1);
  };

  const openCreate = () => {
    setEditing(null);
    setCreateOpen(true);
  };

  const closeCreate = () => {
    setCreateOpen(false);
    setEditing(null);
  };

  const exportEmployees = async () => {
    setExporting(true);
    try {
      await downloadFile('/reports/export?type=employees&format=xlsx', 'panda-employees.xlsx');
      toast.success('Список сотрудников выгружен в Excel');
    } catch (requestError) {
      toast.error(requestError.message || 'Не удалось выгрузить список');
    } finally {
      setExporting(false);
    }
  };

  const hasFilters = Boolean(search || status !== 'all' || departmentId);
  const resetFilters = () => {
    setQuery('');
    setSearch('');
    setStatus('all');
    setDepartmentId('');
  };

  const filterSummary = useMemo(() => {
    if (!summary) return null;
    return [
      { label: 'Всего в штате', value: summary.total - summary.terminated, sub: 'активные и в отпуске' },
      { label: 'Работают', value: summary.active, sub: 'полная или частичная занятость' },
      { label: 'Без доступа', value: summary.withoutAccount, sub: 'нет личного кабинета' },
      { label: 'Фонд окладов', value: formatMoney(summary.payrollFund, currency, { compact: true }), sub: 'в месяц' }
    ];
  }, [summary, currency]);

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Команда"
        title="Сотрудники"
        description="Штат PANDA, оклады и доступы в одном месте. История сохраняется даже после увольнения."
        actions={(
          <>
            <button type="button" className="btn btn-secondary" onClick={exportEmployees} disabled={exporting}>
              {exporting ? <Spinner size={16} /> : <Download size={16} />}
              Excel
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setImportOpen(true)}>
              <UploadCloud size={16} /> Импорт
            </button>
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <Plus size={17} /> Добавить
            </button>
          </>
        )}
      />

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}

      {summary && (
        <div className="kpi-grid kpi-grid-compact">
          {filterSummary.map((item) => (
            <article key={item.label} className="mini-stat">
              <span className="mini-stat-label">{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.sub}</small>
            </article>
          ))}
        </div>
      )}

      <section className="card">
        <div className="toolbar">
          <div className="toolbar-search">
            <Search size={17} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по имени, должности, email…"
              aria-label="Поиск сотрудников"
            />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Очистить поиск"><X size={15} /></button>}
          </div>
          <div className="toolbar-filters">
            <div className="segmented segmented-scroll">
              {STATUS_FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={status === item.id ? 'active' : ''}
                  onClick={() => setStatus(item.id)}
                >
                  {item.label}
                  {item.id !== 'all' && summary && (
                    <span>{item.id === 'active' ? summary.active : item.id === 'on_leave' ? summary.onLeave : summary.terminated}</span>
                  )}
                </button>
              ))}
            </div>
            <label className="select-inline">
              <Building2 size={16} />
              <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                <option value="">Все отделы</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {loading && !employees.length ? (
          <LoadingBlock label="Загружаем сотрудников…" rows={7} />
        ) : employees.length === 0 ? (
          <EmptyState
            icon={hasFilters ? Filter : UserRoundSearch}
            title={hasFilters ? 'Никого не нашли' : 'Пока никого нет'}
            description={hasFilters ? 'Попробуйте изменить запрос или сбросить фильтры.' : 'Добавьте первого сотрудника или импортируйте команду из Excel.'}
            action={hasFilters ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>Сбросить фильтры</button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Plus size={15} /> Добавить сотрудника</button>
            )}
          />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table employees-table">
                <thead>
                  <tr>
                    <th>Сотрудник</th>
                    <th>Отдел и должность</th>
                    <th>Занятость</th>
                    <th>Доступ</th>
                    <th className="numeric">Оклад</th>
                    <th aria-label="Действия" />
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => {
                    const statusMeta = EMPLOYEE_STATUSES[employee.status] || EMPLOYEE_STATUSES.active;
                    return (
                      <tr key={employee.id} className={employee.status === 'terminated' ? 'row-muted' : ''}>
                        <td>
                          <Link to={`/admin/employees/${employee.id}`} className="person-cell">
                            <Avatar name={employee.fullName} size={38} color={employee.departmentColor} />
                            <span>
                              <strong>{employee.fullName}</strong>
                              <small>{employee.employeeNumber}{employee.email ? ` · ${employee.email}` : ''}</small>
                            </span>
                          </Link>
                        </td>
                        <td>
                          <span className="cell-stack">
                            <strong>{employee.position}</strong>
                            <small>
                              {employee.departmentColor && <i className="dot" style={{ background: employee.departmentColor }} />}
                              {employee.departmentName || 'Без отдела'}
                            </small>
                          </span>
                        </td>
                        <td>
                          <span className="cell-stack">
                            <Badge tone={statusMeta.tone} dot>{statusMeta.label}</Badge>
                            <small>с {formatDate(employee.hireDate)}</small>
                          </span>
                        </td>
                        <td>
                          {employee.account ? (
                            <span className="cell-stack">
                              <span className={`access-state ${employee.account.isActive ? 'on' : 'off'}`}>
                                <ShieldCheck size={14} />
                                {employee.account.isActive ? 'Кабинет активен' : 'Отключён'}
                              </span>
                              {employee.account.mustChangePassword && <small>временный пароль</small>}
                            </span>
                          ) : (
                            <span className="access-state none">Нет доступа</span>
                          )}
                        </td>
                        <td className="numeric">
                          <span className="cell-stack align-end">
                            <strong>{formatMoney(employee.baseSalary, employee.currency || currency)}</strong>
                            <small>НДФЛ {employee.taxRate}%</small>
                          </span>
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="icon-button"
                              title="Редактировать"
                              onClick={() => { setEditing(employee); setCreateOpen(true); }}
                            >
                              <PencilLine size={16} />
                            </button>
                            <Link to={`/admin/employees/${employee.id}`} className="icon-button" title="Открыть карточку">
                              <ArrowUpRight size={16} />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="table-foot">
              <span>Показано {employees.length} {plural(employees.length, 'сотрудник', 'сотрудника', 'сотрудников')}</span>
              {(search || departmentId) && (
                <span className="table-foot-note">Фильтры применены</span>
              )}
            </div>
          </>
        )}
      </section>

      <div className="info-strip">
        <span><Users size={17} /> Доступ в кабинет можно выдать отдельно — в разделе «Доступы».</span>
        <span><Wallet size={17} /> Изменение оклада сохраняется в истории сотрудника.</span>
        <Link to="/admin/accounts">Настроить доступы <ArrowUpRight size={14} /></Link>
      </div>

      <EmployeeModal
        open={createOpen}
        onClose={closeCreate}
        employee={editing}
        departments={departments}
        currency={currency}
        onSaved={(result, message) => {
          refresh(message);
          if (result?.temporaryPassword) {
            // Credentials stay visible inside the modal until it is closed.
          }
        }}
      />
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={(result) => {
          refresh(`Импорт завершён: добавлено ${result.created}, пропущено ${result.skipped}`);
        }}
      />
    </div>
  );
}
