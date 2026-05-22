import React from 'react';
import { Sparkles, TrendingUp, TrendingDown, AlertTriangle } from 'lucide-react';
import clsx from 'clsx';

export interface AIInsight {
  icon?: 'sparkles' | 'trend-up' | 'trend-down' | 'alert';
  headline: string;
  detail: string;
  severity?: 'info' | 'success' | 'warning' | 'danger';
  cta?: { label: string; onClick: () => void };
}

const ICONS = {
  sparkles: Sparkles,
  'trend-up': TrendingUp,
  'trend-down': TrendingDown,
  alert: AlertTriangle,
};

const SEVERITY_STYLES = {
  info:    { ring: 'border-violet-200',  bg: 'from-violet-50 to-indigo-50',  pill: 'bg-violet-100 text-violet-700' },
  success: { ring: 'border-emerald-200', bg: 'from-emerald-50 to-teal-50',   pill: 'bg-emerald-100 text-emerald-700' },
  warning: { ring: 'border-amber-200',   bg: 'from-amber-50 to-orange-50',   pill: 'bg-amber-100 text-amber-800' },
  danger:  { ring: 'border-rose-200',    bg: 'from-rose-50 to-red-50',       pill: 'bg-rose-100 text-rose-700' },
};

interface AIInsightCardProps {
  insights: AIInsight[];
  title?: string;
  model?: string;
}

/**
 * "AI Insights" hero card for the dashboard — surfaces GPT-4.1-generated
 * narrative observations across the portfolio with severity-coded styling.
 */
export function AIInsightCard({
  insights,
  title = 'AI Insights',
  model = 'GPT-4.1 · refreshed 2 min ago',
}: AIInsightCardProps) {
  return (
    <div className="relative rounded-2xl border border-violet-200/70 bg-white shadow-sm overflow-hidden">
      {/* Decorative gradient corner */}
      <div className="absolute -top-12 -right-12 w-40 h-40 rounded-full bg-gradient-to-br from-violet-400/30 via-fuchsia-400/20 to-indigo-400/30 blur-2xl pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-40 h-40 rounded-full bg-gradient-to-br from-cyan-300/20 to-emerald-300/20 blur-2xl pointer-events-none" />

      <div className="relative p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 via-fuchsia-500 to-indigo-500 flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="font-semibold text-slate-900 text-sm leading-tight">{title}</p>
              <p className="text-[11px] text-slate-500">{model}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold text-violet-700 bg-violet-100 px-2 py-0.5 rounded-full uppercase tracking-wider">
            Live
          </span>
        </div>

        <ul className="space-y-2.5">
          {insights.map((ins, i) => {
            const sev = ins.severity ?? 'info';
            const style = SEVERITY_STYLES[sev];
            const Icon = ICONS[ins.icon ?? 'sparkles'];
            return (
              <li
                key={i}
                className={clsx(
                  'rounded-xl border bg-gradient-to-r p-3 flex items-start gap-3',
                  style.ring,
                  style.bg,
                )}
              >
                <span className={clsx('flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center', style.pill)}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 leading-snug">{ins.headline}</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{ins.detail}</p>
                  {ins.cta && (
                    <button
                      onClick={ins.cta.onClick}
                      className="text-xs font-semibold text-violet-700 hover:text-violet-900 mt-1.5"
                    >
                      {ins.cta.label} →
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
