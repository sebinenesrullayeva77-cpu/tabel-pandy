import { useRef, useEffect, useState } from 'react';
import { formatHours, formatMoney } from '../lib/format.js';

function smoothLinePath(points) {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function EmptyChartPlaceholder({ height = 190, message = 'Нет данных для отображения' }) {
  return (
    <div className="salary-chart-container" style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', color: 'var(--color-text-muted)', padding: '20px' }}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" style={{ marginBottom: '12px', opacity: 0.5 }}>
          <path d="M18 20V10" />
          <path d="M12 20V4" />
          <path d="M6 20v-6" />
        </svg>
        <p>{message}</p>
      </div>
    </div>
  );
}

export function SalaryExpensesChart({
  trend = [],
  currentMonthName = '',
  currentGross = 0,
  currency = 'RUB',
  height = 190
}) {
  const [tooltipStyle, setTooltipStyle] = useState({});
  const plotAreaRef = useRef(null);
  const tooltipRef = useRef(null);

  // Если нет реальных данных — показываем placeholder
  const hasRealData = trend && trend.length > 0 && trend.some(t => Number(t.gross) > 0);

  // Берём только месяцы с реальными данными
  const realTrend = hasRealData ? trend.filter(t => Number(t.gross) > 0) : [];

  const maxValue = realTrend.length > 0 ? Math.max(...realTrend.map(t => Number(t.gross))) : 0;
  const maxY = Math.ceil(maxValue / 50000) * 50000 || 100000;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(ratio => ({
    label: formatMoney(Math.round(maxY * (1 - ratio)), currency),
    pct: ratio * 100
  }));

  const coords = realTrend.map((pt, idx) => ({
    ...pt,
    x: realTrend.length > 1 ? (idx / (realTrend.length - 1)) * 100 : 50,
    y: Math.max(14, Math.min(94, 100 - (Number(pt.gross) / maxY) * 100)),
    label: pt.label || pt.month
  }));

  const lastCoord = coords.length > 0 ? coords[coords.length - 1] : null;
  const lastX = lastCoord ? lastCoord.x : null;
  const lastY = lastCoord ? lastCoord.y : null;
  const lastGross = lastCoord ? Number(lastCoord.gross) : 0;
  const lastLabel = lastCoord ? lastCoord.label : '';

  // Smart tooltip positioning
  useEffect(() => {
    if (!hasRealData || lastX === null || lastY === null) return;
    if (!plotAreaRef.current || !tooltipRef.current) return;

    const plotRect = plotAreaRef.current.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();
    const containerRect = plotAreaRef.current.parentElement?.getBoundingClientRect();

    if (!containerRect) return;

    const tooltipLeft = (lastX / 100) * plotRect.width;
    const tooltipTop = (lastY / 100) * plotRect.height;

    // Check if tooltip would overflow right edge
    const tooltipWidth = tooltipRect.width || 180; // estimate
    const spaceRight = plotRect.right - (plotRect.left + tooltipLeft);
    const spaceLeft = tooltipLeft;

    let left = tooltipLeft;
    let transformX = 'translateX(-50%)';

    if (spaceRight < tooltipWidth + 10 && spaceLeft > tooltipWidth + 10) {
      // Not enough space on right, enough on left - align right
      left = tooltipLeft;
      transformX = 'translateX(-100%)';
    } else if (spaceRight < tooltipWidth + 10) {
      // Not enough space on either side - clamp to right edge
      left = plotRect.width - tooltipWidth - 10;
      transformX = 'translateX(0)';
    }

    // Check vertical overflow (bottom)
    const tooltipHeight = tooltipRect.height || 60;
    const spaceBottom = plotRect.bottom - (plotRect.top + tooltipTop);
    let top = tooltipTop;
    let transformY = 'translateY(-100%)';

    if (spaceBottom < tooltipHeight + 10) {
      // Show above the point instead
      top = tooltipTop;
      transformY = 'translateY(0)';
    }

    setTooltipStyle(prev => {
      const next = {
        left: `${left}px`,
        top: `${top}px`,
        transform: `${transformX} ${transformY}`,
      };
      if (prev.left === next.left && prev.top === next.top && prev.transform === next.transform) {
        return prev;
      }
      return next;
    });
  }, [hasRealData, lastX, lastY]);

  if (!hasRealData || coords.length === 0) {
    return <EmptyChartPlaceholder height={height} message="Нет данных о расходах на зарплаты" />;
  }

  const lineD = smoothLinePath(coords);

  return (
    <div className="salary-chart-container" style={{ height }}>
      <div className="salary-chart-grid">
        {yTicks.map((tick) => (
          <div key={tick.label} className="salary-grid-row" style={{ top: `${tick.pct}%` }}>
            <span className="salary-grid-label">{tick.label}</span>
            <span className="salary-grid-line" />
          </div>
        ))}
      </div>

      <div 
        className="salary-plot-area" 
        ref={plotAreaRef}
        style={{ position: 'relative', height: 'calc(100% - 40px)' }}
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="salary-svg" style={{ width: '100%', height: '100%' }}>
          <path
            d={lineD}
            fill="none"
            stroke="var(--primary)"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {coords.map((pt, idx) => (
          <span
            key={pt.label + idx}
            className={`salary-point-dot ${idx === coords.length - 1 ? 'is-active' : ''}`}
            style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
          />
        ))}

        {lastCoord && (
          <div
            ref={tooltipRef}
            className="salary-active-tooltip"
            style={{
              ...tooltipStyle,
              position: 'absolute',
              zIndex: 10,
              pointerEvents: 'none',
            }}
          >
            <strong>{formatMoney(currentGross || lastGross, currency)}</strong>
            <span>{currentMonthName || lastLabel}</span>
            <div className="salary-tooltip-arrow" />
          </div>
        )}
      </div>

      <div className="salary-chart-x">
        {coords.map((pt) => (
          <span key={pt.label} style={{ left: `${pt.x}%` }} className="salary-x-label">
            {pt.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function PositionsDonutChart({
  total = 0,
  items = [],
  size = 150
}) {
  // Если нет реальных данных — показываем placeholder
  const hasRealData = items && items.length > 0 && items.some(item => item.percent > 0);
  
  if (!hasRealData || total === 0) {
    return (
      <div className="positions-donut-wrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
        <div className="positions-donut" style={{ width: size, height: size, background: 'conic-gradient(var(--color-border) 0deg 360deg)' }}>
          <div className="positions-donut-hole">
            <strong className="positions-donut-num">0</strong>
            <span className="positions-donut-lbl">Всего</span>
          </div>
        </div>
        <div className="positions-legend" style={{ color: 'var(--color-text-muted)', textAlign: 'center' }}>
          <p>Нет данных по отделам</p>
        </div>
      </div>
    );
  }

  let cursor = 0;
  const stops = [];
  for (const item of items) {
    const start = (cursor / 100) * 360;
    cursor += item.percent;
    const end = (cursor / 100) * 360;
    stops.push(`${item.color} ${start}deg ${end}deg`);
  }
  const background = `conic-gradient(${stops.join(', ')})`;

  return (
    <div className="positions-donut-wrap">
      <div className="positions-donut" style={{ width: size, height: size, background }}>
        <div className="positions-donut-hole">
          <strong className="positions-donut-num">{total}</strong>
          <span className="positions-donut-lbl">Всего</span>
        </div>
      </div>
      <div className="positions-legend">
        {items.map((item) => (
          <div key={item.name} className="positions-legend-row">
            <span className="positions-dot" style={{ background: item.color }} />
            <span className="positions-name">{item.name}</span>
            <strong className="positions-pct">{item.percent}%</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FinancialWaveChart({ 
  height = 90, 
  gross = 0, 
  paid = 0,
  currency = 'RUB'
}) {
  // Если нет данных — показываем placeholder
  if (gross === 0 && paid === 0) {
    return (
      <div className="fin-wave-container" style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: 'var(--color-text-muted)' }}>
          <p>Нет финансовых данных</p>
        </div>
      </div>
    );
  }

  // Вычисляем пропорции для волн
  const maxVal = Math.max(gross, paid) || 1;
  const grossRatio = gross / maxVal;
  const paidRatio = paid / maxVal;

  // Генерируем SVG путь на основе реальных данных
  // Волна начислений (черная) - выше
  const grossY = 30 + (1 - grossRatio) * 50; // 30-80
  // Волна выплат (зеленая) - ниже
  const paidY = 30 + (1 - paidRatio) * 50; // 30-80

  const grossPath = `M 0 ${grossY} Q 100 ${Math.min(95, grossY + 20)} 200 ${grossY} T 400 ${Math.max(15, grossY - 10)}`;
  const paidPath = `M 0 ${paidY} Q 100 ${Math.min(95, paidY + 20)} 200 ${paidY} T 400 ${Math.max(15, paidY - 10)}`;

  // Область заполнения (между волнами или от 0 до paid)
  const fillPath = `M 0 ${Math.max(grossY, paidY)} Q 100 ${Math.min(95, Math.max(grossY, paidY) + 20)} 200 ${Math.max(grossY, paidY)} T 400 ${Math.max(15, Math.max(grossY, paidY) - 10)} L 400 100 L 0 100 Z`;

  return (
    <div className="fin-wave-container" style={{ height }}>
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" className="fin-wave-svg">
        <defs>
          <linearGradient id="finWaveGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {/* Область между начисленными и выплаченными */}
        <path
          d={fillPath}
          fill="url(#finWaveGradient)"
        />
        {/* Верхняя волна - начислено (черная) */}
        <path
          d={grossPath}
          fill="none"
          stroke="#161719"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        {/* Нижняя волна - выплачено (зеленая) */}
        <path
          d={paidPath}
          fill="none"
          stroke="#22c55e"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

// Kept for backward compatibility
export function CumulativeHoursChart({ data = [], height = 230 }) {
  const days = (data || []).filter((day) => !day.isFuture);
  const entries = [];
  let running = 0;
  for (const day of days) {
    const hours = Number(day.hours) || 0;
    running += hours;
    if (hours > 0) entries.push({ label: day.day, value: Math.round(running) });
  }
  if (entries.length === 0) {
    return <EmptyChartPlaceholder height={height} message="Нет данных об отработанных часах" />;
  }
  const maxValue = Math.max(...entries.map((item) => item.value));
  const coords = entries.map((entry, index) => ({
    ...entry,
    x: entries.length > 1 ? (index / (entries.length - 1)) * 100 : 50,
    y: 100 - (entry.value / maxValue) * 100
  }));
  const line = smoothLinePath(coords);
  const area = `${line} L 100 100 L 0 100 Z`;
  const last = coords[coords.length - 1];
  const ticks = coords.filter((_, index) => index === 0 || index === Math.floor((coords.length - 1) / 2) || index === coords.length - 1);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    top: ratio * 100,
    value: Math.round(maxValue * (1 - ratio))
  }));

  return (
    <div className="trend-chart" style={{ height }}>
      <div className="trend-y">
        {yTicks.map((tick) => (
          <span key={tick.top} style={{ top: `${tick.top}%` }}>{formatHours(tick.value)}</span>
        ))}
      </div>
      <div className="trend-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="trend-svg">
          <defs>
            <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.26" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <path d={area} fill="url(#trendFill)" stroke="none" />
          <path d={line} fill="none" stroke="#161719" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="trend-dot" style={{ left: `${last ? last.x : 50}%`, top: `${100 - (last ? last.y : 0)}%` }} />
        {last && (
          <span className="trend-tooltip" style={{ left: `${last.x}%`, top: `${100 - last.y}%` }}>
            <strong>{formatHours(last.value)}</strong>
            <span>с начала месяца</span>
          </span>
        )}
      </div>
      <div className="trend-x">
        {ticks.map((tick) => (
          <span key={tick.label} style={{ left: `${tick.x}%` }}>{tick.label}</span>
        ))}
      </div>
    </div>
  );
}

export function DepartmentDonut({ data = [], total = 0, size = 170 }) {
  return <PositionsDonutChart total={total} size={size} items={data} />;
}

export function DailyHoursChart() {
  return null;
}