import React from 'react';

const KpiCard = ({ title, value, subtitle, icon: Icon, highlight = false, isLoading }) => {
  return (
    <div
      className={`bg-bg-charcoal border rounded-lg p-5 flex flex-col justify-between h-full transition-colors ${
        highlight ? 'border-brand/40' : 'border-border-dark hover:border-border-light'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <span className="text-[11px] font-semibold text-text-sec uppercase tracking-wider">{title}</span>
        {Icon && (
          <div className="w-7 h-7 rounded-md bg-brand-soft border border-brand/20 flex items-center justify-center shrink-0">
            <Icon className="w-3.5 h-3.5 text-brand" />
          </div>
        )}
      </div>
      <div>
        {isLoading ? (
          <div className="h-8 w-16 bg-bg-surface animate-pulse rounded mb-1.5"></div>
        ) : (
          <div className={`text-[28px] font-bold leading-none mb-1.5 tabular-nums ${highlight ? 'text-brand' : 'text-text-main'}`}>
            {value}
          </div>
        )}

        {isLoading ? (
          <div className="h-4 w-24 bg-bg-surface animate-pulse rounded"></div>
        ) : (
          <div className="text-[12px] text-text-muted">{subtitle}</div>
        )}
      </div>
    </div>
  );
};

export default KpiCard;
