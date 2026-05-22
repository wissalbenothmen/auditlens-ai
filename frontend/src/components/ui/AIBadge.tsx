import React from 'react';
import { Sparkles } from 'lucide-react';
import clsx from 'clsx';

type Model = 'gpt-4.1' | 'whisper-v3' | 'azure-di' | 'benford' | 'mus-sampler';

const MODEL_META: Record<Model, { label: string; gradient: string; ring: string }> = {
  'gpt-4.1':    { label: 'GPT-4.1',          gradient: 'from-violet-500 via-fuchsia-500 to-indigo-500', ring: 'ring-violet-300/40' },
  'whisper-v3': { label: 'Whisper v3',       gradient: 'from-sky-500 via-cyan-500 to-teal-500',          ring: 'ring-sky-300/40' },
  'azure-di':   { label: 'Azure DI',         gradient: 'from-blue-600 via-indigo-600 to-violet-600',     ring: 'ring-blue-300/40' },
  'benford':    { label: "Benford's Law",    gradient: 'from-emerald-500 via-teal-500 to-cyan-500',      ring: 'ring-emerald-300/40' },
  'mus-sampler':{ label: 'MUS sampler',      gradient: 'from-amber-500 via-orange-500 to-rose-500',      ring: 'ring-amber-300/40' },
};

interface AIBadgeProps {
  model: Model;
  label?: string;
  size?: 'sm' | 'md';
  pulse?: boolean;
  className?: string;
}

export function AIBadge({ model, label, size = 'sm', pulse = false, className }: AIBadgeProps) {
  const meta = MODEL_META[model];
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r font-semibold text-white shadow-sm ring-1',
        meta.gradient,
        meta.ring,
        size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs',
        pulse && 'animate-pulse',
        className,
      )}
      title={`Powered by ${meta.label}`}
    >
      <Sparkles className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
      <span className="tracking-wide">{label ?? meta.label}</span>
    </span>
  );
}
