'use client';

import React from 'react';
import { cn } from './ui';

export interface UptimeBarItem {
  index: number;
  start: string;
  end: string;
  status: 'UP' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE' | 'NO_DATA';
  uptimePercentage: number | null;
  avgResponseTimeMs: number | null;
  totalChecks: number;
  failedChecks: number;
}

export function UptimeBars({ bars, height = 'h-8' }: { bars: UptimeBarItem[]; height?: string }) {
  return (
    <div className="flex w-full items-center gap-[3px]" role="img" aria-label="Uptime history bars">
      {bars.map((bar) => {
        const colorClass =
          bar.status === 'UP'
            ? 'bg-emerald-500 hover:bg-emerald-400'
            : bar.status === 'DEGRADED'
              ? 'bg-amber-500 hover:bg-amber-400'
              : bar.status === 'DOWN'
                ? 'bg-rose-500 hover:bg-rose-400'
                : bar.status === 'MAINTENANCE'
                  ? 'bg-indigo-500 hover:bg-indigo-400'
                  : 'bg-muted hover:bg-muted-foreground/30';

        const title = `${new Date(bar.start).toLocaleString()} — ${bar.status}${
          bar.uptimePercentage !== null ? ` (${bar.uptimePercentage}% uptime)` : ''
        }${bar.avgResponseTimeMs !== null ? ` • ${bar.avgResponseTimeMs}ms` : ''}`;

        return (
          <div
            key={bar.index}
            title={title}
            className={cn(
              'flex-1 rounded-[2px] transition-all duration-150 cursor-pointer',
              height,
              colorClass
            )}
          />
        );
      })}
    </div>
  );
}
