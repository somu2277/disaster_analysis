import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const ModuleCard = ({ title, subtitle, description, capabilities, lastAnalysis, linkTo, icon: Icon }) => {
  return (
    <div className="bg-bg-charcoal border border-border-dark rounded-lg flex flex-col transition-colors hover:border-brand/40 h-full group overflow-hidden">
      <div className="p-5 sm:p-6 border-b border-border-dark flex-1">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-md bg-brand-soft border border-brand/20 text-brand shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[11px] font-semibold tracking-wider text-brand uppercase">{title}</h3>
              <p className="text-[16px] text-text-main font-semibold mt-0.5 leading-snug">{subtitle}</p>
            </div>
          </div>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-bg-surface text-text-sec border border-border-dark">
            AI Ready
          </span>
        </div>

        <p className="text-[13px] sm:text-[14px] text-text-sec mb-5 leading-relaxed">{description}</p>

        <div className="space-y-2">
          <h4 className="text-[11px] font-semibold text-text-muted uppercase tracking-wider">Capabilities</h4>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[13px] text-text-sec">
            {capabilities.map((cap, idx) => (
              <li key={idx} className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-sm bg-brand shrink-0"></span>
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="px-5 sm:px-6 py-3.5 bg-bg-surface/60 flex items-center justify-between gap-3">
        <div className="text-[12px] text-text-muted truncate">
          Last scan: <span className="text-text-sec font-medium">{lastAnalysis}</span>
        </div>
        <Link
          to={linkTo}
          className="text-[13px] font-semibold text-brand hover:text-brand-hover flex items-center gap-1.5 shrink-0 transition-colors"
        >
          Open Module <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>
    </div>
  );
};

export default ModuleCard;
