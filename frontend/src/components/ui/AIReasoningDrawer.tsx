import React from 'react';
import { X, Sparkles, Cpu, Zap, Clock } from 'lucide-react';
import clsx from 'clsx';

export interface AIReasoningData {
  model: string;
  tokensUsed?: number;
  latencyMs?: number;
  prompt?: string;
  narrative?: string;
  citations?: Array<{ label: string; reference: string }>;
}

interface AIReasoningDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  data: AIReasoningData | null;
}

/**
 * Slide-out drawer that exposes the "AI's homework" for a generated artifact —
 * the load-bearing trust feature for Big-4 buyers who need to defend AI output
 * under SAS 145 / PCAOB documentation requirements.
 */
export function AIReasoningDrawer({ open, onClose, title = 'AI Reasoning', data }: AIReasoningDrawerProps) {
  return (
    <>
      {/* Backdrop */}
      <div
        className={clsx(
          'fixed inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity z-40',
          open ? 'opacity-100' : 'opacity-0 pointer-events-none',
        )}
        onClick={onClose}
      />
      {/* Drawer */}
      <aside
        className={clsx(
          'fixed top-0 right-0 h-full w-[480px] max-w-[90vw] bg-white shadow-2xl z-50 transition-transform',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
        role="dialog"
        aria-modal="true"
        aria-label="AI reasoning details"
      >
        <header className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-violet-50 to-indigo-50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center shadow-sm">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="font-semibold text-slate-900 text-sm">{title}</p>
              <p className="text-[11px] text-slate-500">Transparent AI · auditable trail</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-500 hover:text-slate-900 rounded-lg p-1 hover:bg-white/60"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="overflow-y-auto h-[calc(100%-64px)] px-5 py-5 space-y-5">
          {!data && (
            <div className="text-sm text-slate-500">No AI metadata available for this artifact yet.</div>
          )}

          {data && (
            <>
              {/* Telemetry */}
              <section>
                <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest mb-2">Telemetry</h3>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-1.5 text-slate-500 text-[10px] uppercase tracking-wider">
                      <Cpu className="w-3 h-3" />
                      Model
                    </div>
                    <p className="font-mono text-xs text-slate-900 mt-1 truncate" title={data.model}>{data.model}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-1.5 text-slate-500 text-[10px] uppercase tracking-wider">
                      <Zap className="w-3 h-3" />
                      Tokens
                    </div>
                    <p className="font-semibold text-sm text-slate-900 mt-1">{data.tokensUsed?.toLocaleString() ?? '—'}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 p-3">
                    <div className="flex items-center gap-1.5 text-slate-500 text-[10px] uppercase tracking-wider">
                      <Clock className="w-3 h-3" />
                      Latency
                    </div>
                    <p className="font-semibold text-sm text-slate-900 mt-1">{data.latencyMs ? `${(data.latencyMs / 1000).toFixed(1)}s` : '—'}</p>
                  </div>
                </div>
              </section>

              {/* Narrative */}
              {data.narrative && (
                <section>
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest mb-2">AI Narrative</h3>
                  <div className="rounded-xl border border-slate-200 p-3 bg-slate-50 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {data.narrative}
                  </div>
                </section>
              )}

              {/* Prompt */}
              {data.prompt && (
                <section>
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest mb-2">Prompt Summary</h3>
                  <pre className="rounded-xl border border-slate-200 p-3 bg-slate-900 text-emerald-300 text-[11px] overflow-x-auto font-mono leading-relaxed whitespace-pre-wrap">
{data.prompt}
                  </pre>
                </section>
              )}

              {/* Citations */}
              {data.citations && data.citations.length > 0 && (
                <section>
                  <h3 className="text-[11px] font-semibold text-slate-500 uppercase tracking-widest mb-2">Citations</h3>
                  <ul className="space-y-1.5">
                    {data.citations.map((c, i) => (
                      <li key={i} className="flex items-start gap-2 text-sm">
                        <span className="text-violet-600 font-semibold">[{i + 1}]</span>
                        <div>
                          <p className="text-slate-900">{c.label}</p>
                          <p className="text-xs text-slate-500 font-mono">{c.reference}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
