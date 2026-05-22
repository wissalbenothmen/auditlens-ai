import React, { useEffect, useState } from 'react';
import { Check, Loader2, Sparkles } from 'lucide-react';
import clsx from 'clsx';

export interface AIStep {
  label: string;
  detail?: string;
  /** Approximate duration in ms — used for the simulated progress timing */
  durationMs?: number;
}

interface AIProgressStepsProps {
  steps: AIStep[];
  /** Set to true to start animation; reset to false to clear */
  active: boolean;
  onComplete?: () => void;
  title?: string;
  model?: string;
}

/**
 * Animated AI-step progress widget shown during workpaper generation,
 * Benford analysis, transcription, etc. Pure UI — the real work is on the
 * backend; this shows the user *why* they're waiting.
 */
export function AIProgressSteps({
  steps,
  active,
  onComplete,
  title = 'AI is working',
  model = 'GPT-4.1-nano',
}: AIProgressStepsProps) {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!active) {
      setCurrent(0);
      return;
    }
    if (current >= steps.length) {
      onComplete?.();
      return;
    }
    const dur = steps[current]?.durationMs ?? 900;
    const t = setTimeout(() => setCurrent((c) => c + 1), dur);
    return () => clearTimeout(t);
  }, [active, current, steps, onComplete]);

  if (!active) return null;

  return (
    <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-indigo-50 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-3">
        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-500 flex items-center justify-center shadow-sm">
          <Sparkles className="w-4 h-4 text-white" />
        </div>
        <div>
          <p className="font-semibold text-sm text-slate-900">{title}</p>
          <p className="text-[11px] text-slate-500">Powered by {model}</p>
        </div>
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={s.label} className="flex items-start gap-2.5">
              <span
                className={clsx(
                  'mt-0.5 inline-flex w-5 h-5 items-center justify-center rounded-full flex-shrink-0',
                  done && 'bg-emerald-500 text-white',
                  active && 'bg-violet-500 text-white',
                  !done && !active && 'bg-slate-200 text-slate-400',
                )}
              >
                {done ? <Check className="w-3 h-3" /> : active ? <Loader2 className="w-3 h-3 animate-spin" /> : <span className="text-[10px]">{i + 1}</span>}
              </span>
              <div className="flex-1 min-w-0">
                <p
                  className={clsx(
                    'text-sm font-medium',
                    done ? 'text-slate-600' : active ? 'text-slate-900' : 'text-slate-400',
                  )}
                >
                  {s.label}
                </p>
                {s.detail && (
                  <p className={clsx('text-xs mt-0.5', active ? 'text-slate-600' : 'text-slate-400')}>{s.detail}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
