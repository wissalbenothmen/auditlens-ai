import React from 'react';
import clsx from 'clsx';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return <div className={clsx('skeleton', className)} />;
}

/** A skeleton shaped like a KPI stat card */
export function KpiCardSkeleton() {
  return (
    <div className="card p-5 flex items-center gap-4">
      <Skeleton className="w-12 h-12 rounded-xl flex-shrink-0" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-7 w-16" />
        <Skeleton className="h-4 w-28" />
      </div>
    </div>
  );
}

/** A skeleton shaped like a table row */
export function TableRowSkeleton({ cols = 6 }: { cols?: number }) {
  return (
    <tr>
      {Array.from({ length: cols }).map((_, i) => (
        <td key={i} className="px-4 py-3">
          <Skeleton className={clsx('h-4', i === 0 ? 'w-20' : i === cols - 1 ? 'w-12' : 'w-28')} />
        </td>
      ))}
    </tr>
  );
}

/** A skeleton shaped like a card list item (workpapers / interviews) */
export function ListItemSkeleton() {
  return (
    <div className="card p-4 space-y-2">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-14" />
      </div>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-3 w-20" />
    </div>
  );
}
