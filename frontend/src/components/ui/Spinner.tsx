import React from 'react';
import clsx from 'clsx';

export function Spinner({ size = 'md', className }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <div
      className={clsx(
        'animate-spin rounded-full border-2 border-gray-200 border-t-blue-600',
        { 'w-4 h-4': size === 'sm', 'w-6 h-6': size === 'md', 'w-10 h-10': size === 'lg' },
        className
      )}
    />
  );
}
