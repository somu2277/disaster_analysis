import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';

const SEVERITY_CONFIG = [
  { key: 'noDamage', label: 'No Damage', fill: '#6B7280' },
  { key: 'low', label: 'Low', fill: '#D97706' },
  { key: 'medium', label: 'Medium', fill: '#F97316' },
  { key: 'high', label: 'High', fill: '#DC2626' },
  { key: 'uncertain', label: 'Uncertain', fill: '#4B5563' }
];

const LEVEL_COLORS = {
  'NO DAMAGE': '#6B7280',
  LOW: '#D97706',
  MEDIUM: '#F97316',
  HIGH: '#DC2626',
  UNCERTAIN: '#4B5563'
};

/**
 * Shared Recharts tooltip styled with centralized Light/Dark theme CSS variables.
 */
export const ChartTooltip = ({ active, payload, label, unit = '' }) => {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="bg-bg-charcoal border border-border-dark rounded-md px-3 py-2 shadow-lg text-[12px]">
      {label && <div className="font-semibold text-text-main mb-1">{label}</div>}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-text-sec">
              <span
                className="w-2 h-2 rounded-[2px] shrink-0"
                style={{ backgroundColor: entry.color || entry.payload?.fill || '#F97316' }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-text-main tabular-nums">
              {entry.value}
              {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Donut chart showing distribution across structural damage severity levels.
 */
export const SeverityDistributionChart = ({
  counts = {},
  emptyMessage = 'No damage assessments recorded yet.',
  height = 200
}) => {
  const total = SEVERITY_CONFIG.reduce((sum, item) => sum + (Number(counts[item.key]) || 0), 0);

  const chartData = SEVERITY_CONFIG
    .filter((item) => (Number(counts[item.key]) || 0) > 0)
    .map((item) => ({
      name: item.label,
      value: Number(counts[item.key]) || 0,
      fill: item.fill
    }));

  if (total === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center border border-dashed border-border-dark rounded-md text-[13px] text-text-muted text-center px-4"
      >
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="w-full sm:w-1/2 min-w-0" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={48}
              outerRadius={74}
              paddingAngle={2}
              stroke="none"
            />
            <Tooltip content={<ChartTooltip />} />
          </PieChart>
        </ResponsiveContainer>
      </div>

      <div className="w-full sm:w-1/2 space-y-2">
        {SEVERITY_CONFIG.filter((item) => item.key !== 'uncertain' || (counts.uncertain || 0) > 0).map((item) => {
          const count = Number(counts[item.key]) || 0;
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return (
            <div key={item.key} className="flex items-center justify-between text-[12px] py-1 border-b border-border-dark/60 last:border-0">
              <span className="flex items-center gap-2 text-text-sec">
                <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: item.fill }} />
                {item.label}
              </span>
              <span className="font-semibold text-text-main tabular-nums">
                {count} <span className="text-text-muted font-normal">({pct}%)</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Bar chart summarizing recent thermal people detections and damaged building counts.
 */
export const ScanActivityChart = ({ records = [], height = 220 }) => {
  if (!records || records.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center border border-dashed border-border-dark rounded-md text-[13px] text-text-muted text-center px-4"
      >
        Run a Thermal or Building Damage scan to populate telemetry trends.
      </div>
    );
  }

  const ordered = [...records].slice(0, 8).reverse();
  const data = ordered.map((item, idx) => {
    const dateLabel = new Date(item.createdAt).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short'
    });
    const isThermal = item._type === 'thermal' || item.peopleDetected !== undefined;

    return {
      label: `${dateLabel} #${idx + 1}`,
      'People Detected': isThermal ? Number(item.peopleDetected) || 0 : 0,
      'Damaged Buildings': !isThermal ? Number(item.damagedBuildings) || 0 : 0
    };
  });

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: 'var(--theme-text-muted)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--theme-border)' }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            width="auto"
            tick={{ fill: 'var(--theme-text-muted)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--theme-bg-surface)', opacity: 0.5 }} />
          <Bar dataKey="People Detected" fill="#F97316" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="Damaged Buildings" fill="#6B7280" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

/**
 * Per-building visual damage percentage bar chart for Building Damage Assessment results.
 */
export const BuildingDamageRateChart = ({ buildings = [], height = 200 }) => {
  if (!buildings || buildings.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center border border-dashed border-border-dark rounded-md text-[13px] text-text-muted text-center px-4"
      >
        No building-level breakdown available.
      </div>
    );
  }

  const data = buildings.map((bldg) => {
    const idLabel = bldg.buildingId < 10 ? `B0${bldg.buildingId}` : `B${bldg.buildingId}`;
    const level = (bldg.damageLevel || 'UNCERTAIN').toUpperCase();
    return {
      name: idLabel,
      'Est. Damage': Math.round(Number(bldg.damageRate) || 0),
      fill: LEVEL_COLORS[level] || '#F97316'
    };
  });

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--theme-border)" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: 'var(--theme-text-muted)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--theme-border)' }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            width="auto"
            tick={{ fill: 'var(--theme-text-muted)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<ChartTooltip unit="%" />} cursor={{ fill: 'var(--theme-bg-surface)', opacity: 0.5 }} />
          <Bar dataKey="Est. Damage" radius={[4, 4, 0, 0]} maxBarSize={32} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
