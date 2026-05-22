import React from 'react';
import clsx from 'clsx';

interface Props {
  level: 'low' | 'medium' | 'high' | string;
  score?: number;
}

const LEVEL_CLASS: Record<string, string> = {
  high: 'badge-high',
  medium: 'badge-medium',
  low: 'badge-low',
};

export function RiskBadge({ level, score }: Props) {
  return (
    <span className={clsx(LEVEL_CLASS[level] ?? 'badge-neutral')}>
      {level.charAt(0).toUpperCase() + level.slice(1)}
      {score !== undefined && ` (${score})`}
    </span>
  );
}
