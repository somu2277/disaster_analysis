import React from 'react';

const StatusBadge = ({ status }) => {
  const getColorClasses = () => {
    switch (status?.toUpperCase()) {
      case 'NO DAMAGE':
      case 'NORMAL':
        return 'bg-bg-surface text-text-sec border-border-dark';
      case 'COMPLETED':
        return 'bg-bg-surface text-text-main border-border-dark';
      case 'LOW':
        return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A] dark:bg-[#451A03]/40 dark:text-[#FBBF24] dark:border-[#78350F]/60';
      case 'MEDIUM':
      case 'ATTENTION':
      case 'ELEVATED':
        return 'bg-brand-soft text-brand-hover border-brand/30 dark:text-brand';
      case 'HIGH':
        return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA] dark:bg-[#450A0A]/40 dark:text-[#F87171] dark:border-[#7F1D1D]/60';
      case 'UNCERTAIN':
      case 'UNKNOWN':
      default:
        return 'bg-bg-deep text-text-muted border-border-dark';
    }
  };

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border uppercase tracking-wider whitespace-nowrap ${getColorClasses()}`}>
      {status}
    </span>
  );
};

export default StatusBadge;
