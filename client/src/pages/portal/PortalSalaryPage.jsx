import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight, BadgeRussianRuble, CalendarDays, CheckCircle2, Coins,
  Download, Info, ReceiptText, ShieldCheck, TrendingUp, Wallet
} from 'lucide-react';
import {
  Badge, ErrorState, LoadingBlock, SectionTitle, StatCard
} from '../../components/UI.jsx';
import { PayslipDrawer } from '../../components/PayslipDrawer.jsx';
import { api } from '../../lib/api.js';
import {
  formatDate, formatMoney, monthLabel, plural
} from '../../lib/format.js';
import { PAYROLL_STATUSES } from '../../lib/constants.js';

export function PortalSalaryPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [selected, setSelected] = useState(null);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get('/portal/payroll')
      .then((payload) => {
        if (!alive) return;
        setData(payload);
        setError(null);
      })
      .catch((requestError) => {
        if (alive) setError(requestError);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [refreshKey]);

  const history = data?.payrollHistory || [];
  const filtered = useMemo(
    () => (filter === 'all' ? history : history.filter((item) => item.status === filter)),
    [history, filter]
  );
  const maxNet = Math.max(...history.slice(0, 12).map((item) => Number(item.net) || 0), 1);
  const lastPayment = history[0];

  return (
    <div className="portal-page">
      <header className="portal-page-head">
        <div>
          <span className="eyebrow">Доходы</span>
          <h1>Мои выплаты</h1>
          <p>Только утверждённые расчёты. Суммы и состав выплат прозрачны.</p>
        </div>
        <div className="portal-page-actions">
          <div className="portal-next-payday">
            <CalendarDays size={18} />
            <span>
              <small>Следующая выплата</small>
              <strong>{data ? formatDate(data.nextPayday, { weekday: true }) : '—'}</strong>
            </span>
          </div>
        </div>
      </header>

      {error && <ErrorState error={error} onRetry={() => setRefreshKey((value) => value + 1)} />}
      {loading && !data && <LoadingBlock label="Загружаем историю выплат…" rows={7} />}

      {data && (
        <>
          <section className="portal-salary-hero">
            <div className="portal-salary-total">
              <span className="eyebrow">Получено по документам</span>
              <strong>{formatMoney(data.totalNet, data.currency)}</strong>
              <p>Сумма утверждённых и выплаченных расчётов за всё время.</p>
              <div className="portal-salary-badges">
                <Badge tone="success" dot>{history.filter((item) => item.status === 'paid').length} выплат</Badge>
                <Badge tone="info">{history.filter((item) => item.status === 'approved').length} к выплате</Badge>
              </div>
            </div>
            <div className="portal-salary-last">
              <span className="portal-salary-last-icon"><Wallet size={22} /></span>
              <div>
                <span>Последний расчёт</span>
                {lastPayment ? (
                  <>
                    <strong>{formatMoney(lastPayment.net, data.currency)}</strong>
                    <small>{monthLabel(lastPayment.period)} · {lastPayment.status === 'paid' ? 'выплачено' : 'утверждено'}</small>
                  </>
                ) : (
                  <>
                    <strong>Пока нет</strong>
                    <small>Расчёты появятся после утверждения</small>
                  </>
                )}
              </div>
            </div>
            <div className="portal-salary-day">
              <span className="portal-salary-day-icon"><BadgeRussianRuble size={21} /></span>
              <div>
                <strong>{data.payoutDay} число</strong>
                <span>день выплаты</span>
              </div>
            </div>
          </section>

          <div className="portal-salary-grid">
            <section className="portal-card">
              <SectionTitle title="Динамика выплат" hint="последние 12 месяцев" icon={TrendingUp} />
              {history.length === 0 ? (
                <p className="muted-text portal-empty-text">Данных для графика пока нет.</p>
              ) : (
                <div className="portal-salary-chart">
                  {history.slice(0, 12).reverse().map((item) => {
                    const pct = Math.max(4, Math.round((Number(item.net) / maxNet) * 100));
                    return (
                      <div key={item.id} className="portal-salary-bar" title={`${monthLabel(item.period)}: ${formatMoney(item.net, data.currency)}`}>
                        <span className="portal-salary-bar-track">
                          <span className={`portal-salary-bar-fill ${item.status === 'paid' ? 'is-paid' : ''}`} style={{ height: `${pct}%` }} />
                        </span>
                        <small>{monthLabel(item.period, { short: true }).split(' ')[0]}</small>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="portal-chart-legend">
                <span><i className="legend-dot legend-green" /> Выплачено</span>
                <span><i className="legend-dot legend-blue" /> Утверждено</span>
              </div>
            </section>

            <section className="portal-card">
              <SectionTitle title="Как формируется выплата" icon={ShieldCheck} />
              <ol className="portal-process">
                <li>
                  <span className="portal-process-num">01</span>
                  <div><strong>Табель</strong><p>Администратор фиксирует рабочие дни, отпуска и переработки.</p></div>
                </li>
                <li>
                  <span className="portal-process-num">02</span>
                  <div><strong>Расчёт</strong><p>Оклад, доплаты и НДФЛ рассчитываются автоматически.</p></div>
                </li>
                <li>
                  <span className="portal-process-num">03</span>
                  <div><strong>Утверждение</strong><p>После утверждения сумма появляется в вашем кабинете.</p></div>
                </li>
              </ol>
            </section>
          </div>

          <section className="portal-card">
            <div className="portal-history-head">
              <SectionTitle title="История выплат" hint={`${history.length} ${plural(history.length, 'расчёт', 'расчёта', 'расчётов')}`} icon={ReceiptText} />
              <div className="segmented">
                <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>Все</button>
                <button type="button" className={filter === 'paid' ? 'active' : ''} onClick={() => setFilter('paid')}>Выплачено</button>
                <button type="button" className={filter === 'approved' ? 'active' : ''} onClick={() => setFilter('approved')}>Утверждено</button>
              </div>
            </div>
            {filtered.length === 0 ? (
              <p className="muted-text portal-empty-text">За этот фильтр расчётов нет.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table portal-table">
                  <thead>
                    <tr>
                      <th>Период</th>
                      <th>Статус</th>
                      <th className="numeric">Начислено</th>
                      <th className="numeric">НДФЛ</th>
                      <th className="numeric">К выплате</th>
                      <th>Дата выплаты</th>
                      <th aria-label="Расчётный лист" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((item) => {
                      const meta = PAYROLL_STATUSES[item.status] || PAYROLL_STATUSES.approved;
                      return (
                        <tr key={item.id} className="clickable-row" onClick={() => setSelected(item)}>
                          <td><strong>{monthLabel(item.period)}</strong></td>
                          <td><Badge tone={meta.tone} dot>{meta.label}</Badge></td>
                          <td className="numeric">{formatMoney(item.gross, data.currency)}</td>
                          <td className="numeric">{formatMoney(item.tax, data.currency)}</td>
                          <td className="numeric"><strong className="money-net">{formatMoney(item.net, data.currency)}</strong></td>
                          <td className="muted-cell">{item.paidAt ? formatDate(item.paidAt.slice(0, 10)) : 'Ожидается'}</td>
                          <td>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={(event) => { event.stopPropagation(); setSelected(item); }}>
                              Лист <ArrowUpRight size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="portal-inline-note">
            <span><Info size={14} /> Черновые и предварительные расчёты сотрудникам не показываются.</span>
            <span><Download size={14} /> Расчётный лист можно распечатать или сохранить в PDF из окна печати.</span>
          </div>
        </>
      )}

      <PayslipDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        item={selected}
        month={selected?.period}
        currency={data?.currency || 'RUB'}
        editable={false}
      />
    </div>
  );
}
